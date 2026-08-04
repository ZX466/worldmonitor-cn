import Hls from 'hls.js'
import { getStreamQuality } from '@/services/ai-flow-settings'
import { fetchLiveVideoInfo } from '@/services/live-news'
import { isDesktopRuntime, getRemoteApiBaseUrl, getApiBaseUrl, getLocalApiPort } from '@/services/runtime'
import { t } from '../../services/i18n'
import { Panel } from '../Panel'
import { type LiveChannel, DIRECT_HLS_MAP, PROXIED_HLS_MAP, loadChannelsFromStorage, saveChannelsToStorage, getDefaultLiveChannels } from './channel-data'
import { loadYouTubeApi, resolveYouTubeOrigin, type YouTubePlayer } from './youtube-api'
import { buildHlsProxyUrl, type PlayerContext, type PlayerCallbacks, createVideoElement, attachHlsJs, attachNativeSrc, attachVideoStateListeners, mountVideo, renderDesktopEmbedAsync, postToEmbed } from './player-renderer'

export type { LiveChannel, StoredLiveChannels } from './channel-data'
export { OPTIONAL_LIVE_CHANNELS, OPTIONAL_CHANNEL_REGIONS, CHINA_CHANNEL_REGIONS, BUILTIN_IDS, getDefaultLiveChannels, getFilteredOptionalChannels, getFilteredChannelRegions, saveChannelsToStorage, loadChannelsFromStorage } from './channel-data'

// YouTube videoId 校验 (审查 H-4: 原 /^[w-]/ 是字面字符类只匹配 w 和 -, 真实 videoId 全部失败)
const YOUTUBE_ID_RE = /^[\w-]{10,12}$/

export class LiveNewsPanel extends Panel {
  private channels: LiveChannel[] = []
  private activeChannel!: LiveChannel
  private channelSwitcher: HTMLElement | null = null
  private isMuted = true
  private isPlaying = true
  private wasPlayingBeforeIdle = true
  private muteBtn: HTMLButtonElement | null = null
  private fullscreenBtn: HTMLButtonElement | null = null
  private isFullscreen = false
  private liveBtn: HTMLButtonElement | null = null
  private idleTimeout: ReturnType<typeof setTimeout> | null = null
  private readonly IDLE_PAUSE_MS = 5 * 60 * 1000
  private boundVisibilityHandler!: () => void
  private boundDragMove: ((e: MouseEvent) => void) | null = null
  private boundDragEnd: (() => void) | null = null
  private boundIdleResetHandler!: () => void
  private player: YouTubePlayer | null = null
  private playerContainer: HTMLDivElement | null = null
  private playerElement: HTMLDivElement | null = null
  private playerElementId: string
  private isPlayerReady = false
  private currentVideoId: string | null = null
  private readonly youtubeOrigin: string | null
  private forceFallbackVideoForNextInit = false
  private useDesktopEmbedProxy = isDesktopRuntime()
  private desktopEmbedIframe: HTMLIFrameElement | null = null
  private desktopEmbedRenderToken = 0
  private suppressChannelClick = false
  private boundMessageHandler!: (e: MessageEvent) => void
  private boundChannelSwitcherMousedown: ((e: MouseEvent) => void) | null = null
  private modalKeyHandler: ((e: KeyboardEvent) => void) | null = null
  private muteSyncInterval: ReturnType<typeof setInterval> | null = null
  private static readonly MUTE_SYNC_POLL_MS = 500
  private botCheckTimeout: ReturnType<typeof setTimeout> | null = null
  private static readonly BOT_CHECK_TIMEOUT_MS = 15_000
  private nativeVideoElement: HTMLVideoElement | null = null
  private hlsInstance: Hls | null = null
  private hlsFailureCooldown = new Map<string, number>()
  private hlsBackupIndex = new Map<string, number>()
  private switchSeq = 0
  private readonly HLS_COOLDOWN_MS = 5 * 60 * 1000
  private deferredInit = false
  private lazyObserver: IntersectionObserver | null = null
  private idleCallbackId: number | ReturnType<typeof setTimeout> | null = null
  private originalParent: HTMLElement | null = null
  private originalNextSibling: Node | null = null
  // PlayerContext interface implementation
  private get playerCtx(): PlayerContext {
    return {
      activeChannel: this.activeChannel,
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
      playerContainer: this.playerContainer,
      nativeVideoElement: this.nativeVideoElement,
      hlsInstance: this.hlsInstance,
      currentVideoId: this.currentVideoId,
      isPlayerReady: this.isPlayerReady,
      useDesktopEmbedProxy: this.useDesktopEmbedProxy,
      desktopEmbedIframe: this.desktopEmbedIframe,
      desktopEmbedRenderToken: this.desktopEmbedRenderToken,
      hlsFailureCooldown: this.hlsFailureCooldown,
      HLS_COOLDOWN_MS: this.HLS_COOLDOWN_MS,
      hlsBackupIndex: this.hlsBackupIndex,
    }
  }

  private get playerCb(): PlayerCallbacks {
    return {
      setIsPlaying: (v) => { this.isPlaying = v },
      setIsMuted: (v) => { this.isMuted = v },
      setNativeVideo: (v) => { this.nativeVideoElement = v },
      setHlsInstance: (v) => { this.hlsInstance = v },
      setCurrentVideoId: (v) => { this.currentVideoId = v },
      setIsPlayerReady: (v) => { this.isPlayerReady = v },
      setDesktopEmbedIframe: (v) => { this.desktopEmbedIframe = v },
      setDesktopEmbedRenderToken: (v) => { this.desktopEmbedRenderToken = v },
      updateLiveIndicator: () => this.updateLiveIndicator(),
      updateMuteIcon: () => this.updateMuteIcon(),
      showOfflineMessage: (ch) => this.showOfflineMessage(ch),
      ensurePlayerContainer: () => this.ensurePlayerContainer(),
      initializePlayer: () => void this.initializePlayer(),
      startBotCheckTimeout: () => this.startBotCheckTimeout(),
    }
  }

  constructor() {
    super({ id: "live-news", title: t("panels.liveNews"), className: "panel-wide" })
    this.youtubeOrigin = resolveYouTubeOrigin()
    this.playerElementId = "live-news-player-" + Date.now()
    this.channels = loadChannelsFromStorage()
    if (this.channels.length === 0) this.channels = getDefaultLiveChannels()
    this.activeChannel = this.channels[0] as LiveChannel
    this.createLiveButton()
    this.createMuteButton()
    this.createChannelSwitcher()
    this.setupBridgeMessageListener()
    this.renderPlaceholder()
    this.setupLazyInit()
    this.setupIdleDetection()
    document.addEventListener("keydown", this.boundFullscreenEscHandler)
  }
  private renderPlaceholder(): void {
    this.content.innerHTML = ""
    const container = document.createElement("div")
    container.className = "live-news-placeholder"
    container.style.cssText = "display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:12px;cursor:pointer;"
    const label = document.createElement("div")
    label.style.cssText = "color:var(--text-secondary);font-size:13px;"
    label.textContent = this.activeChannel.name
    const playBtn = document.createElement("button")
    playBtn.className = "offline-retry"
    playBtn.textContent = "Load Player"
    playBtn.addEventListener("click", (e) => { e.stopPropagation(); this.triggerInit() })
    container.appendChild(label)
    container.appendChild(playBtn)
    container.addEventListener("click", () => this.triggerInit())
    this.content.appendChild(container)
  }

  private setupLazyInit(): void {
    this.lazyObserver = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        this.lazyObserver?.disconnect()
        this.lazyObserver = null
        if ("requestIdleCallback" in window) {
          this.idleCallbackId = (window as any).requestIdleCallback(() => { this.idleCallbackId = null; this.triggerInit() }, { timeout: 1000 })
        } else {
          this.idleCallbackId = setTimeout(() => { this.idleCallbackId = null; this.triggerInit() }, 1000)
        }
      }
    }, { threshold: 0.1 })
    this.lazyObserver.observe(this.element)
  }

  private triggerInit(): void {
    if (this.deferredInit) return
    this.deferredInit = true
    if (this.lazyObserver) { this.lazyObserver.disconnect(); this.lazyObserver = null }
    if (this.idleCallbackId !== null) {
      if ("cancelIdleCallback" in window) (window as any).cancelIdleCallback(this.idleCallbackId)
      else clearTimeout(this.idleCallbackId as ReturnType<typeof setTimeout>)
      this.idleCallbackId = null
    }
    this.ensurePlayerContainer()
    void this.initializePlayer()
  }

  private saveChannels(): void { saveChannelsToStorage(this.channels) }

  private getDirectHlsUrl(channelId: string): string | undefined {
    const url = DIRECT_HLS_MAP[channelId]
    if (!url) return undefined
    const failedAt = this.hlsFailureCooldown.get(channelId)
    if (failedAt && Date.now() - failedAt < this.HLS_COOLDOWN_MS) return undefined
    return url
  }

  private getProxiedHlsUrl(channelId: string): string | undefined {
    if (!isDesktopRuntime()) return undefined
    const entry = PROXIED_HLS_MAP[channelId]
    if (!entry) return undefined
    const failedAt = this.hlsFailureCooldown.get(channelId)
    if (failedAt && Date.now() - failedAt < this.HLS_COOLDOWN_MS) return undefined
    return "http://127.0.0.1:" + getLocalApiPort() + "/api/hls-proxy?url=" + encodeURIComponent(entry.url)
  }

  private get embedOrigin(): string {
    if (isDesktopRuntime()) return "http://localhost:" + getLocalApiPort()
    try { return new URL(getRemoteApiBaseUrl()).origin } catch { return "https://worldmonitor.app" }
  }

  private setupBridgeMessageListener(): void {
    this.boundMessageHandler = (e: MessageEvent) => {
      if (e.source !== this.desktopEmbedIframe?.contentWindow) return
      const expected = this.embedOrigin
      const localOrigin = getApiBaseUrl()
      if (e.origin !== expected && (!localOrigin || e.origin !== localOrigin)) return
      const msg = e.data
      if (!msg || typeof msg !== "object" || !msg.type) return
      if (msg.type === "yt-ready") { this.clearBotCheckTimeout(); this.isPlayerReady = true; postToEmbed(this.playerCtx, { type: this.isPlaying ? "play" : "pause" }); postToEmbed(this.playerCtx, { type: this.isMuted ? "mute" : "unmute" }) }
      else if (msg.type === "yt-error") {
        this.clearBotCheckTimeout()
        const code = Number(msg.code ?? 0)
        if (code === 153 && this.activeChannel.fallbackVideoId && this.activeChannel.videoId !== this.activeChannel.fallbackVideoId) {
          this.activeChannel.videoId = this.activeChannel.fallbackVideoId
          renderDesktopEmbedAsync(true, this.playerCtx, this.playerCb)
        } else this.showEmbedError(this.activeChannel, code)
      } else if (msg.type === "yt-mute-state") {
        const muted = msg.muted === true
        if (this.isMuted !== muted) { this.isMuted = muted; this.updateMuteIcon() }
      }
    }
    window.addEventListener("message", this.boundMessageHandler)
  }
  private setupIdleDetection(): void {
    this.boundVisibilityHandler = () => {
      if (document.hidden) { if (this.idleTimeout) clearTimeout(this.idleTimeout) }
      else { this.resumeFromIdle(); this.boundIdleResetHandler() }
    }
    document.addEventListener("visibilitychange", this.boundVisibilityHandler)
    this.boundIdleResetHandler = () => {
      if (this.idleTimeout) clearTimeout(this.idleTimeout)
      this.resumeFromIdle()
      this.idleTimeout = setTimeout(() => this.pauseForIdle(), this.IDLE_PAUSE_MS)
    }
    ["mousedown", "keydown", "scroll", "touchstart", "mousemove"].forEach((event) => {
      document.addEventListener(event, this.boundIdleResetHandler, { passive: true })
    })
    this.boundIdleResetHandler()
  }

  private pauseForIdle(): void {
    if (this.isPlaying) { this.wasPlayingBeforeIdle = true; this.isPlaying = false; this.updateLiveIndicator() }
    this.destroyPlayer()
  }

  private resumeFromIdle(): void {
    if (this.wasPlayingBeforeIdle && !this.isPlaying) {
      this.isPlaying = true; this.updateLiveIndicator(); void this.initializePlayer()
    }
  }

  private stopMuteSyncPolling(): void {
    if (this.muteSyncInterval !== null) { clearInterval(this.muteSyncInterval); this.muteSyncInterval = null }
  }

  private startMuteSyncPolling(): void {
    this.stopMuteSyncPolling()
    this.muteSyncInterval = setInterval(() => this.syncMuteStateFromPlayer(), LiveNewsPanel.MUTE_SYNC_POLL_MS)
  }

  private syncMuteStateFromPlayer(): void {
    if (this.useDesktopEmbedProxy || !this.player || !this.isPlayerReady) return
    const p = this.player as { getVolume?(): number; isMuted?(): boolean }
    const muted = typeof p.isMuted === "function" ? p.isMuted() : p.getVolume?.() === 0
    if (typeof muted === "boolean" && muted !== this.isMuted) { this.isMuted = muted; this.updateMuteIcon() }
  }

  private destroyPlayer(): void {
    this.clearBotCheckTimeout(); this.stopMuteSyncPolling()
    if (this.player) { if (typeof this.player.destroy === "function") this.player.destroy(); this.player = null }
    if (this.hlsInstance) { this.hlsInstance.destroy(); this.hlsInstance = null }
    if (this.nativeVideoElement) { this.nativeVideoElement.pause(); this.nativeVideoElement.removeAttribute("src"); this.nativeVideoElement.load(); this.nativeVideoElement = null }
    this.desktopEmbedIframe = null; this.desktopEmbedRenderToken += 1; this.isPlayerReady = false; this.currentVideoId = null
    if (this.playerContainer) {
      this.playerContainer.innerHTML = ""
      if (!this.useDesktopEmbedProxy) { this.playerElement = document.createElement("div"); this.playerElement.id = this.playerElementId; this.playerContainer.appendChild(this.playerElement) }
      else this.playerElement = null
    }
  }
  private createLiveButton(): void {
    this.liveBtn = document.createElement("button")
    this.liveBtn.className = "live-indicator-btn"; this.liveBtn.title = "Toggle playback"
    this.updateLiveIndicator()
    this.liveBtn.addEventListener("click", (e) => { e.stopPropagation(); this.togglePlayback() })
    this.element.querySelector(".panel-header")?.appendChild(this.liveBtn)
  }

  private updateLiveIndicator(): void {
    if (!this.liveBtn) return
    this.liveBtn.innerHTML = this.isPlaying ? '<span class="live-dot"></span>Live' : '<span class="live-dot paused"></span>P'
    this.liveBtn.classList.toggle("paused", !this.isPlaying)
  }

  private togglePlayback(): void {
    this.isPlaying = !this.isPlaying; this.wasPlayingBeforeIdle = this.isPlaying; this.updateLiveIndicator()
    if (this.isPlaying && !this.player && !this.desktopEmbedIframe && !this.nativeVideoElement) { this.ensurePlayerContainer(); void this.initializePlayer() }
    else this.syncPlayerState()
  }

  private createMuteButton(): void {
    this.muteBtn = document.createElement("button")
    this.muteBtn.className = "live-mute-btn"; this.muteBtn.title = "Toggle sound"
    this.updateMuteIcon()
    this.muteBtn.addEventListener("click", (e) => { e.stopPropagation(); this.toggleMute() })
    this.element.querySelector(".panel-header")?.appendChild(this.muteBtn)
    this.createFullscreenButton()
  }

  private createFullscreenButton(): void {
    this.fullscreenBtn = document.createElement("button")
    this.fullscreenBtn.className = "live-mute-btn"; this.fullscreenBtn.title = "Fullscreen"
    this.fullscreenBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>'
    this.fullscreenBtn.addEventListener("click", (e) => { e.stopPropagation(); this.toggleFullscreen() })
    this.element.querySelector(".panel-header")?.appendChild(this.fullscreenBtn)
  }

  private toggleFullscreen(): void {
    this.isFullscreen = !this.isFullscreen
    this.element.classList.toggle("live-news-fullscreen", this.isFullscreen)
    document.body.classList.toggle("live-news-fullscreen-active", this.isFullscreen)
    if (this.isFullscreen) { this.originalParent = this.element.parentElement; this.originalNextSibling = this.element.nextSibling; document.body.appendChild(this.element) }
    else if (this.originalParent) { this.originalParent.insertBefore(this.element, this.originalNextSibling); this.originalParent = null; this.originalNextSibling = null }
    if (this.fullscreenBtn) {
      this.fullscreenBtn.title = this.isFullscreen ? "Exit fullscreen" : "Fullscreen"
      this.fullscreenBtn.innerHTML = this.isFullscreen
        ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="M14 10l7-7"/><path d="M3 21l7-7"/></svg>'
        : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>'
    }
  }

  private boundFullscreenEscHandler = (e: KeyboardEvent) => { if (e.key === "Escape" && this.isFullscreen) this.toggleFullscreen() }

  private updateMuteIcon(): void {
    if (!this.muteBtn) return
    this.muteBtn.innerHTML = this.isMuted
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>'
    this.muteBtn.classList.toggle("unmuted", !this.isMuted)
  }

  private toggleMute(): void { this.isMuted = !this.isMuted; this.updateMuteIcon(); this.syncPlayerState() }
  private createChannelButton(channel: LiveChannel): HTMLButtonElement {
    const btn = document.createElement("button")
    btn.className = "live-channel-btn " + (channel.id === this.activeChannel.id ? "active" : "")
    btn.dataset.channelId = channel.id; btn.textContent = channel.name; btn.style.cursor = "grab"
    btn.addEventListener("click", (e) => {
      if (this.suppressChannelClick) { e.preventDefault(); e.stopPropagation(); return }
      e.preventDefault(); this.switchChannel(channel)
    })
    return btn
  }

  private createChannelSwitcher(): void {
    this.channelSwitcher = document.createElement("div")
    this.channelSwitcher.className = "live-news-switcher"
    for (const channel of this.channels) this.channelSwitcher.appendChild(this.createChannelButton(channel))
    let dragging: HTMLElement | null = null; let dragStarted = false; let startX = 0; const THRESHOLD = 6
    this.boundChannelSwitcherMousedown = (e: MouseEvent) => {
      if (e.button !== 0) return
      const btn = (e.target as HTMLElement).closest(".live-channel-btn") as HTMLElement | null
      if (!btn) return
      this.suppressChannelClick = false; dragging = btn; dragStarted = false; startX = e.clientX; e.preventDefault()
    }
    this.channelSwitcher.addEventListener("mousedown", this.boundChannelSwitcherMousedown)
    this.boundDragMove = (e: MouseEvent) => {
      if (!dragging || !this.channelSwitcher) return
      if (!dragStarted) { if (Math.abs(e.clientX - startX) < THRESHOLD) return; dragStarted = true; dragging.classList.add("live-channel-dragging") }
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest(".live-channel-btn") as HTMLElement | null
      if (!target || target === dragging) return
      const all = Array.from(this.channelSwitcher!.querySelectorAll(".live-channel-btn"))
      const idx = all.indexOf(dragging); const targetIdx = all.indexOf(target)
      if (idx === -1 || targetIdx === -1) return
      if (idx < targetIdx) target.parentElement?.insertBefore(dragging, target.nextSibling)
      else target.parentElement?.insertBefore(dragging, target)
    }
    document.addEventListener("mousemove", this.boundDragMove)
    this.boundDragEnd = () => {
      if (!dragging) return
      if (dragStarted) { dragging.classList.remove("live-channel-dragging"); this.applyChannelOrderFromDom(); this.suppressChannelClick = true; setTimeout(() => { this.suppressChannelClick = false }, 0) }
      dragging = null; dragStarted = false
    }
    document.addEventListener("mouseup", this.boundDragEnd)
    const toolbar = document.createElement("div"); toolbar.className = "live-news-toolbar"
    toolbar.appendChild(this.channelSwitcher); this.createManageButton(toolbar)
    this.element.insertBefore(toolbar, this.content)
  }

  private createManageButton(toolbar: HTMLElement): void {
    const openBtn = document.createElement("button"); openBtn.type = "button"
    openBtn.className = "live-news-settings-btn"
    openBtn.title = t("components.liveNews.channelSettings") ?? "Channel Settings"
    openBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>'
    openBtn.addEventListener("click", () => this.openChannelManagementModal())
    toolbar.appendChild(openBtn)
  }

  private openChannelManagementModal(): void {
    const existing = document.querySelector(".live-channels-modal-overlay"); if (existing) return
    const overlay = document.createElement("div"); overlay.className = "live-channels-modal-overlay"; overlay.setAttribute("aria-modal", "true")
    const modal = document.createElement("div"); modal.className = "live-channels-modal"
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "live-channels-modal-close"
    closeBtn.setAttribute("aria-label", t("common.close") ?? "Close"); closeBtn.innerHTML = "&times;"
    const container = document.createElement("div")
    modal.appendChild(closeBtn); modal.appendChild(container); overlay.appendChild(modal); document.body.appendChild(overlay)
    requestAnimationFrame(() => overlay.classList.add("active"))
    import("@/live-channels-window").then(async ({ initLiveChannelsWindow }) => { await initLiveChannelsWindow(container) }).catch(console.error)
    const close = () => { overlay.remove(); if (this.modalKeyHandler) document.removeEventListener("keydown", this.modalKeyHandler); this.modalKeyHandler = null; this.refreshChannelsFromStorage() }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close() }
    this.modalKeyHandler = onKey
    closeBtn.addEventListener("click", close)
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close() })
    document.addEventListener("keydown", onKey)
  }

  private refreshChannelSwitcher(): void {
    if (!this.channelSwitcher) return
    this.channelSwitcher.innerHTML = ""
    for (const channel of this.channels) this.channelSwitcher.appendChild(this.createChannelButton(channel))
  }

  private applyChannelOrderFromDom(): void {
    if (!this.channelSwitcher) return
    const ids = Array.from(this.channelSwitcher.querySelectorAll<HTMLElement>(".live-channel-btn")).map((el) => el.dataset.channelId).filter((id) => !!id)
    const orderMap = new Map(this.channels.map((c) => [c.id, c]))
    this.channels = ids.map((id) => orderMap.get(id!)).filter((c) => !!c) as LiveChannel[]
    this.saveChannels()
  }
  private async resolveChannelVideo(channel: LiveChannel, forceFallback = false): Promise<void> {
    const useFallbackVideo = channel.useFallbackOnly || forceFallback
    if (this.getDirectHlsUrl(channel.id) || this.getProxiedHlsUrl(channel.id)) { channel.videoId = channel.fallbackVideoId; channel.isLive = true; return }
    if (channel.hlsUrl) { channel.videoId = channel.fallbackVideoId || channel.videoId; channel.isLive = true; return }
    if (useFallbackVideo) { channel.videoId = channel.fallbackVideoId; channel.isLive = false; return }
    const info = await fetchLiveVideoInfo(channel.handle)
    channel.videoId = info.videoId || channel.fallbackVideoId; channel.isLive = !!info.videoId; channel.hlsUrl = info.hlsUrl || undefined
  }

  private async switchChannel(channel: LiveChannel): Promise<void> {
    if (channel.id === this.activeChannel.id) return
    // 重入守卫: 每次切台递增序号, 旧续段在 await 后自检被取代则直接返回
    const seq = ++this.switchSeq
    this.activeChannel = channel; this.hlsBackupIndex.delete(channel.id)
    this.channelSwitcher?.querySelectorAll(".live-channel-btn").forEach((btn) => {
      const btnEl = btn as HTMLElement; btnEl.classList.toggle("active", btnEl.dataset.channelId === channel.id)
      if (btnEl.dataset.channelId === channel.id) btnEl.classList.add("loading")
    })
    await this.resolveChannelVideo(channel)
    if (seq !== this.switchSeq) return
    this.channelSwitcher?.querySelectorAll(".live-channel-btn").forEach((btn) => {
      const btnEl = btn as HTMLElement; btnEl.classList.remove("loading")
      if (btnEl.dataset.channelId === channel.id && !channel.videoId) btnEl.classList.add("offline")
    })
    if (seq !== this.switchSeq) return
    if (this.getDirectHlsUrl(channel.id) || this.getProxiedHlsUrl(channel.id)) { this.renderNativeHlsPlayer(); return }
    if (channel.hlsUrl) { this.renderChinaHlsPlayer(channel.hlsUrl); return }
    if (!channel.videoId || !YOUTUBE_ID_RE.test(channel.videoId)) { this.showOfflineMessage(channel); return }
    if (this.useDesktopEmbedProxy) { renderDesktopEmbedAsync(true, this.playerCtx, this.playerCb); return }
    if (!this.player) { this.ensurePlayerContainer(); void this.initializePlayer(); return }
    this.syncPlayerState()
  }

  private showOfflineMessage(channel: LiveChannel): void {
    this.destroyPlayer()
    const wrapper = document.createElement("div"); wrapper.className = "live-offline"
    const icon = document.createElement("div"); icon.className = "offline-icon"; icon.textContent = "📺"
    const text = document.createElement("div"); text.className = "offline-text"; text.textContent = t("components.liveNews.notLive", { name: channel.name })
    const btn = document.createElement("button"); btn.className = "offline-retry"; btn.textContent = t("common.retry")
    btn.addEventListener("click", () => { this.ensurePlayerContainer(); if (this.useDesktopEmbedProxy) renderDesktopEmbedAsync(true, this.playerCtx, this.playerCb); else void this.initializePlayer() })
    wrapper.append(icon, text, btn); this.content.replaceChildren(wrapper)
  }

  private showEmbedError(channel: LiveChannel, errorCode: number): void {
    this.destroyPlayer()
    const watchUrl = channel.videoId ? "https://www.youtube.com/watch?v=" + encodeURIComponent(channel.videoId) : "https://www.youtube.com/" + encodeURIComponent(channel.handle)
    const wrapper = document.createElement("div"); wrapper.className = "live-offline"
    const icon = document.createElement("div"); icon.className = "offline-icon"; icon.textContent = "!"
    const text = document.createElement("div"); text.className = "offline-text"
    text.textContent = t("components.liveNews.cannotEmbed", { name: channel.name, code: String(errorCode) })
    const link = document.createElement("a"); link.className = "offline-retry"; link.href = watchUrl; link.target = "_blank"; link.rel = "noopener noreferrer"
    link.textContent = t("components.liveNews.openOnYouTube")
    wrapper.append(icon, text, link); this.content.replaceChildren(wrapper)
  }

  private ensurePlayerContainer(): void {
    this.deferredInit = true; this.content.innerHTML = ""
    this.playerContainer = document.createElement("div"); this.playerContainer.className = "live-news-player"
    if (!this.useDesktopEmbedProxy) { this.playerElement = document.createElement("div"); this.playerElement.id = this.playerElementId; this.playerContainer.appendChild(this.playerElement) }
    else this.playerElement = null
    this.content.appendChild(this.playerContainer)
  }

  private renderNativeHlsPlayer(): void {
    const hlsUrl = this.getDirectHlsUrl(this.activeChannel.id) || this.getProxiedHlsUrl(this.activeChannel.id)
    if (!hlsUrl || !(hlsUrl.startsWith("https://") || hlsUrl.startsWith("http://127.0.0.1"))) return
    this.destroyPlayer(); this.ensurePlayerContainer(); if (!this.playerContainer) return; this.playerContainer.innerHTML = ""
    const video = createVideoElement(this.isPlaying, this.isMuted)
    const channel = this.activeChannel; const ctx = this.playerCtx; const cb = this.playerCb
    const useHlsJs = Hls.isSupported() && !video.canPlayType("application/vnd.apple.mpegurl")
    if (useHlsJs) attachHlsJs(video, hlsUrl, channel, false, ctx, cb)
    else attachNativeSrc(video, hlsUrl, channel, false, ctx, cb)
    attachVideoStateListeners(video, ctx, cb)
    mountVideo(video, this.playerContainer, this.isPlaying, this.isMuted, channel, cb)
  }

  private renderChinaHlsPlayer(hlsUrl: string): void {
    if (!(hlsUrl.startsWith("https://") || hlsUrl.startsWith("http://"))) return
    this.destroyPlayer(); this.ensurePlayerContainer(); if (!this.playerContainer) return; this.playerContainer.innerHTML = ""
    const proxiedUrl = buildHlsProxyUrl(hlsUrl)
    const video = createVideoElement(this.isPlaying, this.isMuted)
    const channel = this.activeChannel; const ctx = this.playerCtx; const cb = this.playerCb
    const useHlsJs = Hls.isSupported() && !video.canPlayType("application/vnd.apple.mpegurl")
    if (useHlsJs) attachHlsJs(video, proxiedUrl, channel, true, ctx, cb)
    else attachNativeSrc(video, proxiedUrl, channel, true, ctx, cb)
    video.addEventListener("playing", () => { this.isPlaying = true; this.updateLiveIndicator() })
    mountVideo(video, this.playerContainer, this.isPlaying, this.isMuted, channel, cb)
  }
  private startBotCheckTimeout(): void {
    this.clearBotCheckTimeout()
    this.botCheckTimeout = setTimeout(() => { this.botCheckTimeout = null; if (!this.isPlayerReady) this.showBotCheckPrompt() }, LiveNewsPanel.BOT_CHECK_TIMEOUT_MS)
  }

  private clearBotCheckTimeout(): void {
    if (this.botCheckTimeout) { clearTimeout(this.botCheckTimeout); this.botCheckTimeout = null }
  }

  private showBotCheckPrompt(): void {
    const channel = this.activeChannel
    const watchUrl = channel.videoId ? "https://www.youtube.com/watch?v=" + encodeURIComponent(channel.videoId) : "https://www.youtube.com/" + encodeURIComponent(channel.handle)
    this.destroyPlayer(); this.content.innerHTML = ""
    const wrapper = document.createElement("div"); wrapper.className = "live-offline"
    const icon = document.createElement("div"); icon.className = "offline-icon"; icon.textContent = "⚠️"
    const text = document.createElement("div"); text.className = "offline-text"
    text.textContent = t("components.liveNews.botCheck", { name: channel.name }) || "YouTube is requesting sign-in verification"
    const actions = document.createElement("div"); actions.className = "bot-check-actions"
    const signinBtn = document.createElement("button"); signinBtn.className = "offline-retry bot-check-signin"
    signinBtn.textContent = t("components.liveNews.signInToYouTube") || "Sign in to YouTube"
    signinBtn.addEventListener("click", () => this.openYouTubeSignIn())
    const retryBtn = document.createElement("button"); retryBtn.className = "offline-retry bot-check-retry"
    retryBtn.textContent = t("common.retry") || "Retry"
    retryBtn.addEventListener("click", () => { this.ensurePlayerContainer(); if (this.useDesktopEmbedProxy) renderDesktopEmbedAsync(true, this.playerCtx, this.playerCb); else void this.initializePlayer() })
    const ytLink = document.createElement("a"); ytLink.className = "offline-retry"; ytLink.href = watchUrl; ytLink.target = "_blank"; ytLink.rel = "noopener noreferrer"
    ytLink.textContent = t("components.liveNews.openOnYouTube") || "Open on YouTube"
    actions.append(signinBtn, retryBtn, ytLink); wrapper.append(icon, text, actions); this.content.appendChild(wrapper)
  }

  private async openYouTubeSignIn(): Promise<void> {
    const youtubeLoginUrl = "https://accounts.google.com/ServiceLogin?service=youtube&continue=https://www.youtube.com/"
    if (isDesktopRuntime()) {
      try { const { tryInvokeTauri } = await import("@/services/tauri-bridge"); await tryInvokeTauri("open_youtube_login") }
      catch { window.open(youtubeLoginUrl, "_blank") }
    } else window.open(youtubeLoginUrl, "_blank")
  }

  private async initializePlayer(): Promise<void> {
    if (!this.useDesktopEmbedProxy && !this.nativeVideoElement && this.player) return
    const useFallbackVideo = this.activeChannel.useFallbackOnly || this.forceFallbackVideoForNextInit
    this.forceFallbackVideoForNextInit = false
    await this.resolveChannelVideo(this.activeChannel, useFallbackVideo)
    if (this.getDirectHlsUrl(this.activeChannel.id) || this.getProxiedHlsUrl(this.activeChannel.id)) { this.renderNativeHlsPlayer(); return }
    if (this.activeChannel.hlsUrl) { this.renderChinaHlsPlayer(this.activeChannel.hlsUrl); return }
    if (!this.activeChannel.videoId || !YOUTUBE_ID_RE.test(this.activeChannel.videoId)) { this.showOfflineMessage(this.activeChannel); return }
    if (this.useDesktopEmbedProxy) { renderDesktopEmbedAsync(true, this.playerCtx, this.playerCb); return }
    const apiLoaded = await loadYouTubeApi()
    if (!apiLoaded) { this.showEmbedError(this.activeChannel, -1); return }
    if (this.player || !this.playerElement || !window.YT?.Player) return
    this.player = new window.YT!.Player(this.playerElement, {
      host: "https://www.youtube.com",
      videoId: this.activeChannel.videoId,
      playerVars: {
        autoplay: this.isPlaying ? 1 : 0, mute: this.isMuted ? 1 : 0, rel: 0, playsinline: 1, enablejsapi: 1,
        ...(this.youtubeOrigin ? { origin: this.youtubeOrigin, widget_referrer: this.youtubeOrigin } : {}),
      },
      events: {
        onReady: () => {
          this.clearBotCheckTimeout(); this.isPlayerReady = true; this.currentVideoId = this.activeChannel.videoId || null
          const iframe = this.player?.getIframe?.(); if (iframe) iframe.referrerPolicy = "strict-origin-when-cross-origin"
          const quality = getStreamQuality(); if (quality !== "auto") this.player?.setPlaybackQuality?.(quality)
          this.syncPlayerState(); this.startMuteSyncPolling()
        },
        onError: (event) => {
          this.clearBotCheckTimeout(); const errorCode = Number(event?.data ?? 0)
          if (errorCode === 153 && this.activeChannel.fallbackVideoId && this.activeChannel.videoId !== this.activeChannel.fallbackVideoId) {
            this.destroyPlayer(); this.forceFallbackVideoForNextInit = true; this.ensurePlayerContainer(); void this.initializePlayer(); return
          }
          if (errorCode === 153 && isDesktopRuntime()) {
            this.useDesktopEmbedProxy = true; this.destroyPlayer(); this.ensurePlayerContainer(); renderDesktopEmbedAsync(true, this.playerCtx, this.playerCb); return
          }
          this.destroyPlayer(); this.showEmbedError(this.activeChannel, errorCode)
        },
      },
    })
    this.startBotCheckTimeout()
  }
  private syncPlayerState(): void {
    if (this.nativeVideoElement) {
      const videoId = this.activeChannel.videoId
      if (videoId && this.currentVideoId !== videoId) void this.initializePlayer()
      else { this.nativeVideoElement.muted = this.isMuted; if (this.isPlaying) this.nativeVideoElement.play()?.catch(() => {}); else this.nativeVideoElement.pause() }
      return
    }
    if (this.useDesktopEmbedProxy) {
      const videoId = this.activeChannel.videoId
      if (videoId && this.currentVideoId !== videoId) renderDesktopEmbedAsync(true, this.playerCtx, this.playerCb)
      else { postToEmbed(this.playerCtx, { type: this.isPlaying ? "play" : "pause" }); postToEmbed(this.playerCtx, { type: this.isMuted ? "mute" : "unmute" }) }
      return
    }
    if (!this.player || !this.isPlayerReady) return
    const videoId = this.activeChannel.videoId; if (!videoId) return
    const isNewVideo = this.currentVideoId !== videoId
    if (isNewVideo) {
      this.currentVideoId = videoId
      if (!this.playerElement || !document.getElementById(this.playerElementId)) { this.ensurePlayerContainer(); void this.initializePlayer(); return }
      if (this.isPlaying) { if (typeof this.player.loadVideoById === "function") this.player.loadVideoById(videoId) }
      else { if (typeof this.player.cueVideoById === "function") this.player.cueVideoById(videoId) }
    }
    if (this.isMuted) this.player.mute?.(); else this.player.unMute?.()
    if (this.isPlaying) {
      if (isNewVideo) {
        this.player.pauseVideo?.()
        setTimeout(() => { if (this.player && this.isPlaying) { this.player.mute?.(); this.player.playVideo?.(); if (!this.isMuted) setTimeout(() => { this.player?.unMute?.() }, 500) } }, 800)
      } else this.player.playVideo?.()
    } else this.player.pauseVideo?.()
  }

  public refresh(): void { this.syncPlayerState() }

  public refreshChannelsFromStorage(): void {
    this.channels = loadChannelsFromStorage()
    if (this.channels.length === 0) this.channels = getDefaultLiveChannels()
    if (!this.channels.some((c) => c.id === this.activeChannel.id)) { this.activeChannel = this.channels[0]!; void this.switchChannel(this.activeChannel) }
    this.refreshChannelSwitcher()
  }

  public destroy(): void {
    this.destroyPlayer()
    if (this.lazyObserver) { this.lazyObserver.disconnect(); this.lazyObserver = null }
    if (this.idleCallbackId !== null) {
      if ("cancelIdleCallback" in window) (window as any).cancelIdleCallback(this.idleCallbackId)
      else clearTimeout(this.idleCallbackId as ReturnType<typeof setTimeout>)
      this.idleCallbackId = null
    }
    if (this.idleTimeout) { clearTimeout(this.idleTimeout); this.idleTimeout = null }
    document.removeEventListener("visibilitychange", this.boundVisibilityHandler)
    document.removeEventListener("keydown", this.boundFullscreenEscHandler)
    window.removeEventListener("message", this.boundMessageHandler)
    if (this.boundDragMove) document.removeEventListener("mousemove", this.boundDragMove)
    if (this.boundDragEnd) document.removeEventListener("mouseup", this.boundDragEnd)
    if (this.boundChannelSwitcherMousedown && this.channelSwitcher) { this.channelSwitcher.removeEventListener("mousedown", this.boundChannelSwitcherMousedown); this.boundChannelSwitcherMousedown = null }
    if (this.modalKeyHandler) { document.removeEventListener("keydown", this.modalKeyHandler); this.modalKeyHandler = null }
    if (this.isFullscreen) this.toggleFullscreen()
    for (const event of ["mousedown", "keydown", "scroll", "touchstart", "mousemove"]) document.removeEventListener(event, this.boundIdleResetHandler)
    this.playerContainer = null
    super.destroy()
  }
}