const REDIS_OP_TIMEOUT_MS = 1_500
const REDIS_PIPELINE_TIMEOUT_MS = 5_000

// 内存缓存
interface MemoryCacheItem {
  value: unknown
  expiry: number
}

const memoryCache = new Map<string, MemoryCacheItem>()
const MEMORY_CACHE_MAX_SIZE = 1000 // 限制内存缓存大小

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

// 清理过期的内存缓存项
function cleanupMemoryCache(): void {
  const now = Date.now()
  for (const [key, item] of memoryCache.entries()) {
    if (item.expiry < now) {
      memoryCache.delete(key)
    }
  }

  // 如果缓存大小超过限制，删除最早的项
  if (memoryCache.size > MEMORY_CACHE_MAX_SIZE) {
    const keys = Array.from(memoryCache.keys())
    for (let i = 0; i < memoryCache.size - MEMORY_CACHE_MAX_SIZE; i++) {
      const key = keys[i]
      if (key) memoryCache.delete(key)
    }
  }
}

// 每5分钟清理一次内存缓存
setInterval(cleanupMemoryCache, 5 * 60 * 1000)

/**
 * Environment-based key prefix to avoid collisions when multiple deployments
 * share the same Upstash Redis instance (M-6 fix).
 */
function getKeyPrefix(): string {
  const env = process.env.VERCEL_ENV // 'production' | 'preview' | 'development'
  if (!env || env === 'production') return ''
  const sha = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 8) || 'dev'
  return `${env}:${sha}:`
}

let cachedPrefix: string | undefined
function prefixKey(key: string): string {
  if (cachedPrefix === undefined) cachedPrefix = getKeyPrefix()
  if (!cachedPrefix) return key
  return `${cachedPrefix}${key}`
}

export async function getCachedJson(key: string, raw = false): Promise<unknown | null> {
  const finalKey = raw ? key : prefixKey(key)

  // 1. 检查内存缓存
  const memoryItem = memoryCache.get(finalKey)
  if (memoryItem) {
    if (memoryItem.expiry > Date.now()) {
      return memoryItem.value
    } else {
      // 清理过期的内存缓存项
      memoryCache.delete(finalKey)
    }
  }

  // 2. 检查 Redis 缓存
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return null
  try {
    const pipeline = [
      ['GET', finalKey],
      ['TTL', finalKey],
    ]
    const resp = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(pipeline),
      signal: AbortSignal.timeout(REDIS_OP_TIMEOUT_MS),
    })
    if (!resp.ok) return null
    const data = (await resp.json()) as Array<{ result?: string | number }>

    const getResult = data[0]?.result
    const ttlResult = data[1]?.result

    if (typeof getResult === 'string') {
      const parsedData = JSON.parse(getResult)

      let memoryTtlMs: number
      if (typeof ttlResult === 'number') {
        if (ttlResult === -1) {
          memoryTtlMs = 60 * 60 * 1000
        } else if (ttlResult > 0) {
          memoryTtlMs = ttlResult * 1000
        } else {
          memoryTtlMs = 0
        }
      } else {
        memoryTtlMs = 60 * 60 * 1000
      }

      if (memoryTtlMs > 0) {
        memoryCache.set(finalKey, {
          value: parsedData,
          expiry: Date.now() + memoryTtlMs,
        })
      }
      return parsedData
    }
    return null
  } catch (err) {
    console.warn('[redis] getCachedJson failed:', errMsg(err))
    return null
  }
}

export async function setCachedJson(
  key: string,
  value: unknown,
  ttlSeconds: number,
): Promise<void> {
  const finalKey = prefixKey(key)

  // 1. 更新内存缓存
  memoryCache.set(finalKey, {
    value,
    expiry: Date.now() + ttlSeconds * 1000,
  })

  // 2. 更新 Redis 缓存
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return
  try {
    // 审查 S-6: 大值走 POST body, 避免拼入 URL 触发 HTTP 414 静默失败
    const json = JSON.stringify(value)
    const payloadSize = json.length
    if (payloadSize > 64 * 1024) {
      console.warn(
        `[redis] setCachedJson skipping Redis for large payload (${payloadSize} bytes, key=${finalKey})`,
      )
      return
    }
    // Atomic SET with EX - single command avoids race between SET and EXPIRE (C-3 fix)
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['SET', finalKey, json, 'EX', String(ttlSeconds)]),
      signal: AbortSignal.timeout(REDIS_OP_TIMEOUT_MS),
    })
    if (!response.ok) {
      const errBody = await response.text().catch(() => '')
      console.warn(
        `[redis] setCachedJson failed: HTTP ${response.status} ${errBody.slice(0, 200)} (key=${finalKey})`,
      )
    }
  } catch (err) {
    console.warn('[redis] setCachedJson failed:', errMsg(err))
  }
}

const NEG_SENTINEL = '__WM_NEG__'

/**
 * Batch GET using Upstash pipeline API — single HTTP round-trip for N keys.
 * Returns a Map of key → parsed JSON value (missing/failed/sentinel keys omitted).
 */
export async function getCachedJsonBatch(keys: string[]): Promise<Map<string, unknown>> {
  const result = new Map<string, unknown>()
  if (keys.length === 0) return result

  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return result

  try {
    const pipeline = keys.map((k) => ['GET', prefixKey(k)])
    const resp = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(pipeline),
      signal: AbortSignal.timeout(REDIS_PIPELINE_TIMEOUT_MS),
    })
    if (!resp.ok) return result

    const data = (await resp.json()) as Array<{ result?: string }>
    for (let i = 0; i < keys.length; i++) {
      const raw = data[i]?.result
      if (raw) {
        try {
          const parsed = JSON.parse(raw)
          if (parsed !== NEG_SENTINEL) result.set(keys[i]!, parsed)
        } catch {
          /* skip malformed */
        }
      }
    }
  } catch (err) {
    console.warn('[redis] getCachedJsonBatch failed:', errMsg(err))
  }
  return result
}

/**
 * In-flight request coalescing map.
 * When multiple concurrent requests hit the same cache key during a miss,
 * only the first triggers the upstream fetch — others await the same promise.
 * This eliminates duplicate upstream API calls within a single Edge Function invocation.
 */
const inflight = new Map<string, Promise<unknown>>()

/**
 * Check cache, then fetch with coalescing on miss.
 * Concurrent callers for the same key share a single upstream fetch + Redis write.
 * When fetcher returns null, a sentinel is cached for negativeTtlSeconds to prevent request storms.
 */
export async function cachedFetchJson<T extends object>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T | null>,
  negativeTtlSeconds = 120,
): Promise<T | null> {
  const cached = await getCachedJson(key)
  if (cached === NEG_SENTINEL) return null
  if (cached !== null) return cached as T

  const existing = inflight.get(key)
  if (existing) return existing as Promise<T | null>

  const promise = fetcher()
    .then(async (result) => {
      if (result !== null) {
        await setCachedJson(key, result, ttlSeconds)
      } else {
        await setCachedJson(key, NEG_SENTINEL, negativeTtlSeconds)
      }
      return result
    })
    .catch((err: unknown) => {
      console.warn(`[redis] cachedFetchJson fetcher failed for "${key}":`, errMsg(err))
      throw err
    })
    .finally(() => {
      inflight.delete(key)
    })

  inflight.set(key, promise)
  return promise
}

/**
 * Like cachedFetchJson but reports the data source.
 * Use when callers need to distinguish cache hits from fresh fetches
 * (e.g. to set provider/cached metadata on responses).
 *
 * Returns { data, source } where source is:
 *   'cache'  — served from Redis
 *   'fresh'  — fetcher ran (leader) or joined an in-flight fetch (follower)
 */
export async function cachedFetchJsonWithMeta<T extends object>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T | null>,
  negativeTtlSeconds = 120,
): Promise<{ data: T | null; source: 'cache' | 'fresh' }> {
  const cached = await getCachedJson(key)
  if (cached === NEG_SENTINEL) return { data: null, source: 'cache' }
  if (cached !== null) return { data: cached as T, source: 'cache' }

  const existing = inflight.get(key)
  if (existing) {
    const data = (await existing) as T | null
    return { data, source: 'fresh' }
  }

  const promise = fetcher()
    .then(async (result) => {
      if (result !== null) {
        await setCachedJson(key, result, ttlSeconds)
      } else {
        await setCachedJson(key, NEG_SENTINEL, negativeTtlSeconds)
      }
      return result
    })
    .catch((err: unknown) => {
      console.warn(`[redis] cachedFetchJsonWithMeta fetcher failed for "${key}":`, errMsg(err))
      throw err
    })
    .finally(() => {
      inflight.delete(key)
    })

  inflight.set(key, promise)
  const data = await promise
  return { data, source: 'fresh' }
}

export async function geoSearchByBox(
  key: string,
  lon: number,
  lat: number,
  widthKm: number,
  heightKm: number,
  count: number,
  raw = false,
): Promise<string[]> {
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return []
  try {
    const finalKey = raw ? key : prefixKey(key)
    const pipeline = [
      [
        'GEOSEARCH',
        finalKey,
        'FROMLONLAT',
        String(lon),
        String(lat),
        'BYBOX',
        String(widthKm),
        String(heightKm),
        'km',
        'ASC',
        'COUNT',
        String(count),
      ],
    ]
    const resp = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(pipeline),
      signal: AbortSignal.timeout(REDIS_PIPELINE_TIMEOUT_MS),
    })
    if (!resp.ok) return []
    const data = (await resp.json()) as Array<{ result?: string[] }>
    return data[0]?.result ?? []
  } catch (err) {
    console.warn('[redis] geoSearchByBox failed:', errMsg(err))
    return []
  }
}

export async function getHashFieldsBatch(
  key: string,
  fields: string[],
  raw = false,
): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  if (fields.length === 0) return result
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return result
  try {
    const finalKey = raw ? key : prefixKey(key)
    const pipeline = [['HMGET', finalKey, ...fields]]
    const resp = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(pipeline),
      signal: AbortSignal.timeout(REDIS_PIPELINE_TIMEOUT_MS),
    })
    if (!resp.ok) return result
    const data = (await resp.json()) as Array<{ result?: (string | null)[] }>
    const values = data[0]?.result
    if (values) {
      for (let i = 0; i < fields.length; i++) {
        if (values[i]) result.set(fields[i]!, values[i]!)
      }
    }
  } catch (err) {
    console.warn('[redis] getHashFieldsBatch failed:', errMsg(err))
  }
  return result
}
