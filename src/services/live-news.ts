import { isDesktopRuntime, getRemoteApiBaseUrl } from '@/services/runtime'

interface LiveVideoInfo {
  videoId: string | null
  hlsUrl: string | null
}

interface CacheEntry {
  videoId: string | null
  hlsUrl: string | null
  timestamp: number
}

const liveVideoCache = new Map<string, CacheEntry>()
const CACHE_TTL = 5 * 60 * 1000 // 5 minutes
const STALE_TTL = 10 * 60 * 1000 // 10 minutes — serve stale while revalidating

const YOUTUBE_ID_RE = /^[\w-]{10,12}$/

async function fetchFromApi(channelHandle: string): Promise<LiveVideoInfo> {
  const baseUrl = isDesktopRuntime() ? getRemoteApiBaseUrl() : ''
  const res = await fetch(
    `${baseUrl}/api/youtube/live?channel=${encodeURIComponent(channelHandle)}`,
    {
      // 审查: 无超时无校验时网络半开会挂死 switchChannel, 按钮永久 loading
      signal: AbortSignal.timeout(8000),
    },
  )
  if (!res.ok) throw new Error('API error')
  const data: unknown = await res.json()
  if (typeof data !== 'object' || data === null) return { videoId: null, hlsUrl: null }
  const rawVideoId = (data as Record<string, unknown>).videoId
  // 校验 videoId 格式, 非法值视为无直播 (防脏数据流入播放器)
  const videoId =
    typeof rawVideoId === 'string' && YOUTUBE_ID_RE.test(rawVideoId) ? rawVideoId : null
  const rawHlsUrl = (data as Record<string, unknown>).hlsUrl
  const hlsUrl =
    typeof rawHlsUrl === 'string' &&
    (rawHlsUrl.startsWith('https://') || rawHlsUrl.startsWith('http://'))
      ? rawHlsUrl
      : null
  return { videoId, hlsUrl }
}

export async function fetchLiveVideoInfo(channelHandle: string): Promise<LiveVideoInfo> {
  const cached = liveVideoCache.get(channelHandle)
  const now = Date.now()

  if (cached) {
    const age = now - cached.timestamp
    if (age < CACHE_TTL) {
      return { videoId: cached.videoId, hlsUrl: cached.hlsUrl }
    }
    if (age < STALE_TTL) {
      fetchFromApi(channelHandle)
        .then((fresh) => liveVideoCache.set(channelHandle, { ...fresh, timestamp: Date.now() }))
        .catch(() => {})
      return { videoId: cached.videoId, hlsUrl: cached.hlsUrl }
    }
  }

  try {
    const info = await fetchFromApi(channelHandle)
    liveVideoCache.set(channelHandle, { ...info, timestamp: Date.now() })
    return info
  } catch (error) {
    console.warn(`[LiveNews] Failed to fetch live info for ${channelHandle}:`, error)
    return { videoId: null, hlsUrl: null }
  }
}

/** @deprecated Use fetchLiveVideoInfo instead */
export async function fetchLiveVideoId(channelHandle: string): Promise<string | null> {
  const info = await fetchLiveVideoInfo(channelHandle)
  return info.videoId
}
