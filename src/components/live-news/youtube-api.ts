

// YouTube IFrame Player API types
export interface YouTubePlayer {
  mute(): void
  unMute(): void
  playVideo(): void
  pauseVideo(): void
  loadVideoById(videoId: string): void
  cueVideoById(videoId: string): void
  setPlaybackQuality?(quality: string): void
  getIframe?(): HTMLIFrameElement
  getVolume?(): number
  destroy(): void
}

type YouTubePlayerConstructor = new (
  elementId: string | HTMLElement,
  options: {
    videoId: string
    host?: string
    playerVars: Record<string, number | string>
    events: {
      onReady: () => void
      onError?: (event: { data: number }) => void
    }
  },
) => YouTubePlayer

interface YouTubeNamespace {
  Player: YouTubePlayerConstructor
}

declare global {
  interface Window {
    YT?: YouTubeNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

let apiPromise: Promise<boolean> | null = null
let apiLoadFailed = false

export function loadYouTubeApi(): Promise<boolean> {
  if (apiPromise) return apiPromise
  if (apiLoadFailed) return Promise.resolve(false)

  apiPromise = new Promise((resolve) => {
    if (window.YT?.Player) {
      resolve(true)
      return
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[data-youtube-iframe-api="true"]',
    )

    if (existingScript) {
      if (window.YT?.Player) {
        resolve(true)
        return
      }
      const previousReady = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => {
        previousReady?.()
        resolve(true)
      }
      return
    }

    const previousReady = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previousReady?.()
      resolve(true)
    }

    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.async = true
    script.dataset.youtubeIframeApi = 'true'
    script.onerror = () => {
      console.warn('[LiveNews] YouTube IFrame API failed to load (ad blocker or network issue)')
      apiPromise = null
      apiLoadFailed = true
      script.remove()
      resolve(false)
    }
    document.head.appendChild(script)
  })

  return apiPromise
}

export function resolveYouTubeOrigin(): string | null {
  const fallbackOrigin = 'https://worldmonitor.app'
  try {
    const { protocol, origin, host } = window.location
    if (protocol === 'http:' || protocol === 'https:') {
      if (host === 'tauri.localhost' || host.endsWith('.tauri.localhost')) {
        return fallbackOrigin
      }
      return origin
    }
    if (protocol === 'tauri:' || protocol === 'asset:') {
      return fallbackOrigin
    }
  } catch {
    // Ignore invalid location values.
  }
  return fallbackOrigin
}
