import Hls from 'hls.js'
import { getStreamQuality } from '@/services/ai-flow-settings'
import { isDesktopRuntime, getLocalApiPort } from '@/services/runtime'
import type { LiveChannel } from './channel-data'

export function buildHlsProxyUrl(rawUrl: string): string {
  if (isDesktopRuntime()) {
    return 'http://127.0.0.1:' + getLocalApiPort() + '/api/hls-proxy?url=' + encodeURIComponent(rawUrl)
  }
  return '/api/hls-proxy?url=' + encodeURIComponent(rawUrl)
}

export interface PlayerContext {
  activeChannel: LiveChannel
  isPlaying: boolean
  isMuted: boolean
  playerContainer: HTMLDivElement | null
  nativeVideoElement: HTMLVideoElement | null
  hlsInstance: Hls | null
  currentVideoId: string | null
  isPlayerReady: boolean
  useDesktopEmbedProxy: boolean
  desktopEmbedIframe: HTMLIFrameElement | null
  desktopEmbedRenderToken: number
  hlsFailureCooldown: Map<string, number>
  readonly HLS_COOLDOWN_MS: number
  /** 备份源进度（按频道 id），实例级隔离——不写 channel 共享对象 */
  hlsBackupIndex: Map<string, number>
}

export interface PlayerCallbacks {
  setIsPlaying(v: boolean): void
  setIsMuted(v: boolean): void
  setNativeVideo(el: HTMLVideoElement | null): void
  setHlsInstance(hls: Hls | null): void
  setCurrentVideoId(id: string | null): void
  setIsPlayerReady(v: boolean): void
  setDesktopEmbedIframe(el: HTMLIFrameElement | null): void
  setDesktopEmbedRenderToken(v: number): void
  updateLiveIndicator(): void
  updateMuteIcon(): void
  showOfflineMessage(channel: LiveChannel): void
  ensurePlayerContainer(): void
  initializePlayer(): void
  startBotCheckTimeout(): void
}
export function createVideoElement(isPlaying: boolean, isMuted: boolean): HTMLVideoElement {
  const video = document.createElement("video")
  video.className = "live-news-native-video"
  video.autoplay = isPlaying
  video.muted = isMuted
  video.playsInline = true
  video.controls = true
  video.setAttribute("referrerpolicy", "no-referrer")
  video.style.cssText = "width:100%;height:100%;object-fit:contain;background:#000"
  return video
}

export function attachHlsJs(
  video: HTMLVideoElement, url: string, channel: LiveChannel, isChina: boolean,
  ctx: PlayerContext, cb: PlayerCallbacks,
): void {
  const hls = new Hls({ enableWorker: true, lowLatencyMode: true })
  cb.setHlsInstance(hls)
  hls.loadSource(url)
  hls.attachMedia(video)
  hls.on(Hls.Events.ERROR, (_event, data) => {
    if (!data.fatal) return
    if (isChina && tryNextBackupUrl(channel, ctx, cb)) return
    console.warn("[LiveNews] hls.js fatal error:", data.type, data.details, channel.id)
    hls.destroy()
    cb.setHlsInstance(null)
    cb.setNativeVideo(null)
    if (!isChina) { ctx.hlsFailureCooldown.set(channel.id, Date.now()) }
    if (ctx.activeChannel.id === channel.id) {
      if (isChina) cb.showOfflineMessage(channel)
      else { cb.ensurePlayerContainer(); cb.initializePlayer() }
    }
  })
}

export function attachNativeSrc(
  video: HTMLVideoElement, url: string, channel: LiveChannel, isChina: boolean,
  ctx: PlayerContext, cb: PlayerCallbacks,
): void {
  video.src = url
  video.addEventListener("error", () => {
    if (isChina && tryNextBackupUrl(channel, ctx, cb)) return
    console.warn("[LiveNews] HLS error:", video.error?.code, channel.id)
    video.pause(); video.removeAttribute("src"); cb.setNativeVideo(null)
    if (!isChina) { ctx.hlsFailureCooldown.set(channel.id, Date.now()) }
    if (ctx.activeChannel.id === channel.id) {
      if (isChina) cb.showOfflineMessage(channel)
      else { cb.ensurePlayerContainer(); cb.initializePlayer() }
    }
  })
}

export function attachVideoStateListeners(video: HTMLVideoElement, ctx: PlayerContext, cb: PlayerCallbacks): void {
  video.addEventListener("volumechange", () => {
    if (!ctx.nativeVideoElement) return
    const muted = ctx.nativeVideoElement.muted || ctx.nativeVideoElement.volume === 0
    if (muted !== ctx.isMuted) { cb.setIsMuted(muted); cb.updateMuteIcon() }
  })
  video.addEventListener("pause", () => {
    if (!ctx.nativeVideoElement) return
    if (ctx.isPlaying) { cb.setIsPlaying(false); cb.updateLiveIndicator() }
  })
  video.addEventListener("play", () => {
    if (!ctx.nativeVideoElement) return
    if (!ctx.isPlaying) { cb.setIsPlaying(true); cb.updateLiveIndicator() }
  })
}

export function mountVideo(
  video: HTMLVideoElement, container: HTMLDivElement | null, isPlaying: boolean, isMuted: boolean,
  channel: LiveChannel, cb: PlayerCallbacks,
): void {
  if (!container) return
  cb.setNativeVideo(video)
  container.appendChild(video)
  cb.setIsPlayerReady(true)
  cb.setCurrentVideoId(channel.videoId || null)
  if (isPlaying) {
    const wantUnmute = !isMuted
    video.muted = true
    video.play()?.then(() => { if (wantUnmute) video.muted = false }).catch(() => {})
  }
}
export function tryNextBackupUrl(channel: LiveChannel, ctx: PlayerContext, cb: PlayerCallbacks): boolean {
  const backups = channel.backupUrls
  if (!backups || backups.length === 0) return false
  const idx = ctx.hlsBackupIndex.get(channel.id) ?? 0
  if (idx >= backups.length) { ctx.hlsBackupIndex.set(channel.id, 0); return false }
  console.log("[LiveNews] Trying backup " + (idx + 1) + "/" + backups.length + " for " + channel.name)
  ctx.hlsBackupIndex.set(channel.id, idx + 1)
  const backupUrl = backups[idx]
  if (!backupUrl) return false
  if (ctx.hlsInstance) { ctx.hlsInstance.destroy(); cb.setHlsInstance(null) }
  if (ctx.nativeVideoElement) { ctx.nativeVideoElement.pause(); ctx.nativeVideoElement.removeAttribute("src"); cb.setNativeVideo(null) }
  const proxiedUrl = buildHlsProxyUrl(backupUrl)
  if (!ctx.playerContainer) return false
  ctx.playerContainer.innerHTML = ""
  const video = createVideoElement(ctx.isPlaying, ctx.isMuted)
  const useHlsJs = Hls.isSupported() && !video.canPlayType("application/vnd.apple.mpegurl")
  if (useHlsJs) attachHlsJs(video, proxiedUrl, channel, true, ctx, cb)
  else attachNativeSrc(video, proxiedUrl, channel, true, ctx, cb)
  video.addEventListener("playing", () => { cb.setIsPlaying(true); cb.updateLiveIndicator() })
  mountVideo(video, ctx.playerContainer, ctx.isPlaying, ctx.isMuted, channel, cb)
  return true
}

export function renderDesktopEmbedAsync(force: boolean, ctx: PlayerContext, cb: PlayerCallbacks): void {
  const videoId = ctx.activeChannel.videoId
  if (!videoId) { cb.showOfflineMessage(ctx.activeChannel); return }
  if (!force && ctx.currentVideoId === videoId && ctx.desktopEmbedIframe) {
    postToEmbed(ctx, { type: ctx.isPlaying ? "play" : "pause" })
    postToEmbed(ctx, { type: ctx.isMuted ? "mute" : "unmute" })
    return
  }
  const renderToken = ++ctx.desktopEmbedRenderToken
  cb.setDesktopEmbedRenderToken(renderToken)
  cb.setCurrentVideoId(videoId)
  cb.setIsPlayerReady(true)
  if (!ctx.playerContainer || !ctx.playerContainer.parentElement) cb.ensurePlayerContainer()
  if (!ctx.playerContainer) return
  ctx.playerContainer.innerHTML = ""
  const quality = getStreamQuality()
  const params = new URLSearchParams({ videoId, autoplay: ctx.isPlaying ? "1" : "0", mute: ctx.isMuted ? "1" : "0" })
  if (quality !== "auto") params.set("vq", quality)
  const embedUrl = "http://localhost:" + getLocalApiPort() + "/api/youtube/embed?" + params.toString()
  if (renderToken !== ctx.desktopEmbedRenderToken) return
  const iframe = document.createElement("iframe")
  iframe.className = "live-news-embed-frame"
  iframe.src = embedUrl
  iframe.title = ctx.activeChannel.name + " live feed"
  iframe.style.width = "100%"
  iframe.style.height = "100%"
  iframe.style.border = "0"
  iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"
  iframe.allowFullscreen = true
  iframe.sandbox = "allow-scripts allow-same-origin allow-popups"
  iframe.referrerPolicy = "strict-origin-when-cross-origin"
  iframe.setAttribute("loading", "eager")
  ctx.playerContainer.appendChild(iframe)
  cb.setDesktopEmbedIframe(iframe)
  cb.startBotCheckTimeout()
}

export function postToEmbed(ctx: PlayerContext, msg: Record<string, unknown>): void {
  if (!ctx.desktopEmbedIframe?.contentWindow) return
  ctx.desktopEmbedIframe.contentWindow.postMessage(msg, getEmbedOrigin())
}

function getEmbedOrigin(): string {
  if (isDesktopRuntime()) return "http://localhost:" + getLocalApiPort()
  return "https://worldmonitor.app"
}
