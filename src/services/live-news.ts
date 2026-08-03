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

async function fetchFromApi(channelHandle: string): Promise<LiveVideoInfo> {
  const baseUrl = isDesktopRuntime() ? getRemoteApiBaseUrl() : ''
  const res = await fetch(
    `${baseUrl}/api/youtube/live?channel=${encodeURIComponent(channelHandle)}`,
  )
  if (!res.ok) throw new Error('API error')
  const data = await res.json()
  return { videoId: data.videoId || null, hlsUrl: data.hlsUrl || null }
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
