import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

let ratelimit: Ratelimit | null = null

function getRatelimit(): Ratelimit | null {
  if (ratelimit) return ratelimit
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return null

  ratelimit = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(300, '60 s'),
    prefix: 'rl',
    analytics: false,
  })
  return ratelimit
}

// 进程内令牌桶降级: Redis 不可用时使用 (审查 H-11: 不再 fail-open 放行)
const IN_MEMORY_WINDOW_MS = 60_000
const IN_MEMORY_MAX = 300
const inMemoryBuckets = new Map<string, { count: number; resetAt: number }>()

function inMemoryRateLimit(ip: string): boolean {
  const now = Date.now()
  const bucket = inMemoryBuckets.get(ip)
  if (!bucket || bucket.resetAt < now) {
    inMemoryBuckets.set(ip, { count: 1, resetAt: now + IN_MEMORY_WINDOW_MS })
    return true
  }
  if (bucket.count >= IN_MEMORY_MAX) return false
  bucket.count++
  return true
}

function getClientIp(request: Request): string {
  // 仅信任平台注入的不可伪造头 (审查 H-11: x-forwarded-for 可被客户端伪造, 已移除)
  return (
    request.headers.get('x-real-ip') ||
    request.headers.get('cf-connecting-ip') ||
    '0.0.0.0'
  )
}

function tooManyRequestsResponse(
  corsHeaders: Record<string, string>,
  resetSeconds = 60,
): Response {
  return new Response(JSON.stringify({ error: 'Too many requests' }), {
    status: 429,
    headers: {
      'Content-Type': 'application/json',
      'X-RateLimit-Remaining': '0',
      'Retry-After': String(resetSeconds),
      ...corsHeaders,
    },
  })
}

export async function checkRateLimit(
  request: Request,
  corsHeaders: Record<string, string>,
): Promise<Response | null> {
  const ip = getClientIp(request)
  const rl = getRatelimit()

  // Redis 未配置: 进程内令牌桶降级 (审查 H-11)
  if (!rl) {
    if (!inMemoryRateLimit(ip)) return tooManyRequestsResponse(corsHeaders)
    return null
  }

  try {
    const { success, limit, reset } = await rl.limit(ip)

    if (!success) {
      return new Response(JSON.stringify({ error: 'Too many requests' }), {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'X-RateLimit-Limit': String(limit),
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': String(reset),
          'Retry-After': String(Math.ceil((reset - Date.now()) / 1000)),
          ...corsHeaders,
        },
      })
    }

    return null
  } catch {
    // Redis 异常: 进程内令牌桶降级 (审查 H-11: 不再 fail-open 放行)
    if (!inMemoryRateLimit(ip)) return tooManyRequestsResponse(corsHeaders)
    return null
  }
}
