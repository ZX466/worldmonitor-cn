import type { AppContext } from '@/app/app-context'
import type { TimeRange } from '@/components'
import {
  fetchCategoryFeeds,
  getFeedFailures,
  updateBaseline,
  calculateDeviation,
  analysisWorker,
} from '@/services'
import { checkBatchForBreakingAlerts } from '@/services/breaking-news-alerts'
import { clusterNewsHybrid } from '@/services/clustering'
import { mlWorker } from '@/services/ml-worker'
import { updateAndCheck } from '@/services/temporal-baseline'
import { signalAggregator } from '@/services/signal-aggregator'
import { ingestTemporalAnomaliesForCII } from '@/services/country-instability'
import { ingestHeadlines } from '@/services/trending-keywords'
import { canQueueAiClassification, AI_CLASSIFY_MAX_PER_FEED } from '@/services/ai-classify-queue'
import { classifyWithAI } from '@/services/threat-classifier'
import { classifyNewsItem } from '@/services/positive-classifier'
import { getPersistentCache, setPersistentCache } from '@/services/persistent-cache'
import { isFeatureEnabled } from '@/services/runtime-config'
import { getAiFlowSettings } from '@/services/ai-flow-settings'
import { t, getCurrentLanguage } from '@/services/i18n'
import { debounce } from '@/utils'
import { tokenizeForMatch, matchKeyword } from '@/utils/keyword-match'
import { INTEL_HOTSPOTS, CONFLICT_ZONES } from '@/config/geo'
import { FEEDS, INTEL_SOURCES, SITE_VARIANT } from '@/config'
import { mountCommunityWidget } from '@/components/CommunityWidget'
import type { InsightsPanel, CIIPanel } from '@/components'
import type { ListFeedDigestResponse } from '@/generated/client/worldmonitor/news/v1/service_client'
import type { NewsItem } from '@/types'
import { protoItemToNewsItem } from './proto-utils'

// ---------------------------------------------------------------------------
// News loader state
// ---------------------------------------------------------------------------

export interface NewsLoaderState {
  mapFlashCache: Map<string, number>
  readonly MAP_FLASH_COOLDOWN_MS: number
  digestBreaker: {
    state: 'closed' | 'open' | 'half-open'
    failures: number
    cooldownUntil: number
  }
  readonly digestRequestTimeoutMs: number
  readonly digestBreakerCooldownMs: number
  readonly persistedDigestMaxAgeMs: number
  readonly perFeedFallbackCategoryFeedLimit: number
  readonly perFeedFallbackIntelFeedLimit: number
  readonly perFeedFallbackBatchSize: number
  lastGoodDigest: ListFeedDigestResponse | null
}

export function createNewsLoaderState(): NewsLoaderState {
  return {
    mapFlashCache: new Map(),
    MAP_FLASH_COOLDOWN_MS: 10 * 60 * 1000,
    digestBreaker: { state: 'closed', failures: 0, cooldownUntil: 0 },
    digestRequestTimeoutMs: 8000,
    digestBreakerCooldownMs: 5 * 60 * 1000,
    persistedDigestMaxAgeMs: 6 * 60 * 60 * 1000,
    perFeedFallbackCategoryFeedLimit: 3,
    perFeedFallbackIntelFeedLimit: 6,
    perFeedFallbackBatchSize: 2,
    lastGoodDigest: null,
  }
}

export function createDebouncedTimeRangeFilter(
  ctx: AppContext,
  state: NewsLoaderState,
): () => void {
  return debounce(() => {
    applyTimeRangeFilterToNewsPanels(ctx, state)
  }, 120)
}

// ---------------------------------------------------------------------------
// Digest persistence
// ---------------------------------------------------------------------------

export function persistDigest(data: ListFeedDigestResponse): void {
  setPersistentCache('digest:last-good', data).catch(() => {})
}

export async function loadPersistedDigest(
  state: NewsLoaderState,
): Promise<ListFeedDigestResponse | null> {
  try {
    const envelope = await getPersistentCache<ListFeedDigestResponse>('digest:last-good')
    if (!envelope) return null
    if (Date.now() - envelope.updatedAt > state.persistedDigestMaxAgeMs) return null
    state.lastGoodDigest = envelope.data
    return envelope.data
  } catch {
    return null
  }
}

export async function tryFetchDigest(
  state: NewsLoaderState,
): Promise<ListFeedDigestResponse | null> {
  const now = Date.now()

  if (state.digestBreaker.state === 'open') {
    if (now < state.digestBreaker.cooldownUntil) {
      return state.lastGoodDigest ?? (await loadPersistedDigest(state))
    }
    state.digestBreaker.state = 'half-open'
  }

  try {
    const resp = await fetch(
      `/api/news/v1/list-feed-digest?variant=${SITE_VARIANT}&lang=${getCurrentLanguage()}`,
      { signal: AbortSignal.timeout(state.digestRequestTimeoutMs) },
    )
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const data = (await resp.json()) as ListFeedDigestResponse
    const catCount = Object.keys(data.categories ?? {}).length
    console.info(`[News] Digest fetched: ${catCount} categories`)
    state.lastGoodDigest = data
    persistDigest(data)
    state.digestBreaker = { state: 'closed', failures: 0, cooldownUntil: 0 }
    return data
  } catch (e) {
    console.warn('[News] Digest fetch failed, using fallback:', e)
    state.digestBreaker.failures++
    if (state.digestBreaker.failures >= 2) {
      state.digestBreaker.state = 'open'
      state.digestBreaker.cooldownUntil = now + state.digestBreakerCooldownMs
    }
    return state.lastGoodDigest ?? (await loadPersistedDigest(state))
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function getStaleNewsItems(ctx: AppContext, category: string): NewsItem[] {
  const staleItems = ctx.newsByCategory[category]
  if (!Array.isArray(staleItems) || staleItems.length === 0) return []
  return [...staleItems].sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime())
}

export function selectLimitedFeeds<T>(feeds: T[], maxFeeds: number): T[] {
  if (feeds.length <= maxFeeds) return feeds
  return feeds.slice(0, maxFeeds)
}

// ---------------------------------------------------------------------------
// Flash / location
// ---------------------------------------------------------------------------

export function findFlashLocation(title: string): { lat: number; lon: number } | null {
  const tokens = tokenizeForMatch(title)
  let bestMatch: { lat: number; lon: number; matches: number } | null = null

  const countKeywordMatches = (keywords: string[] | undefined): number => {
    if (!keywords) return 0
    let matches = 0
    for (const keyword of keywords) {
      const cleaned = keyword.trim().toLowerCase()
      if (cleaned.length >= 3 && matchKeyword(tokens, cleaned)) {
        matches++
      }
    }
    return matches
  }

  for (const hotspot of INTEL_HOTSPOTS) {
    const matches = countKeywordMatches(hotspot.keywords)
    if (matches > 0 && (!bestMatch || matches > bestMatch.matches)) {
      bestMatch = { lat: hotspot.lat, lon: hotspot.lon, matches }
    }
  }

  for (const conflict of CONFLICT_ZONES) {
    const matches = countKeywordMatches(conflict.keywords)
    if (matches > 0 && (!bestMatch || matches > bestMatch.matches)) {
      bestMatch = { lat: conflict.center[1], lon: conflict.center[0], matches }
    }
  }

  return bestMatch
}

export function flashMapForNews(ctx: AppContext, state: NewsLoaderState, items: NewsItem[]): void {
  if (!ctx.map || !ctx.initialLoadComplete) return
  if (!getAiFlowSettings().mapNewsFlash) return
  const now = Date.now()

  for (const [key, timestamp] of state.mapFlashCache.entries()) {
    if (now - timestamp > state.MAP_FLASH_COOLDOWN_MS) {
      state.mapFlashCache.delete(key)
    }
  }

  for (const item of items) {
    const cacheKey = `${item.source}|${item.link || item.title}`
    const lastSeen = state.mapFlashCache.get(cacheKey)
    if (lastSeen && now - lastSeen < state.MAP_FLASH_COOLDOWN_MS) {
      continue
    }

    const location = findFlashLocation(item.title)
    if (!location) continue

    ctx.map.flashLocation(location.lat, location.lon)
    state.mapFlashCache.set(cacheKey, now)
  }
}

// ---------------------------------------------------------------------------
// Time range filtering
// ---------------------------------------------------------------------------

export function getTimeRangeWindowMs(range: TimeRange): number {
  const ranges: Record<TimeRange, number> = {
    '1h': 60 * 60 * 1000,
    '6h': 6 * 60 * 60 * 1000,
    '24h': 24 * 60 * 60 * 1000,
    '48h': 48 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
    all: Infinity,
  }
  return ranges[range]
}

export function filterItemsByTimeRange(items: NewsItem[], range: TimeRange = 'all'): NewsItem[] {
  if (range === 'all') return items
  const cutoff = Date.now() - getTimeRangeWindowMs(range)
  return items.filter((item) => {
    const ts =
      item.pubDate instanceof Date ? item.pubDate.getTime() : new Date(item.pubDate).getTime()
    return Number.isFinite(ts) ? ts >= cutoff : true
  })
}

export function getTimeRangeLabel(range: TimeRange = 'all'): string {
  const labels: Record<TimeRange, string> = {
    '1h': 'the last hour',
    '6h': 'the last 6 hours',
    '24h': 'the last 24 hours',
    '48h': 'the last 48 hours',
    '7d': 'the last 7 days',
    all: 'all time',
  }
  return labels[range]
}

// ---------------------------------------------------------------------------
// News rendering
// ---------------------------------------------------------------------------

export function renderNewsForCategory(ctx: AppContext, category: string, items: NewsItem[]): void {
  ctx.newsByCategory[category] = items
  const panel = ctx.newsPanels[category]
  if (!panel) return
  const filteredItems = filterItemsByTimeRange(items, ctx.currentTimeRange)
  if (filteredItems.length === 0 && items.length > 0) {
    panel.renderFilteredEmpty(`No items in ${getTimeRangeLabel(ctx.currentTimeRange)}`)
    return
  }
  panel.renderNews(filteredItems)
}

export function applyTimeRangeFilterToNewsPanels(ctx: AppContext, _state: NewsLoaderState): void {
  Object.entries(ctx.newsByCategory).forEach(([category, items]) => {
    renderNewsForCategory(ctx, category, items)
  })
}

// ---------------------------------------------------------------------------
// Category loading
// ---------------------------------------------------------------------------

export async function loadNewsCategory(
  ctx: AppContext,
  state: NewsLoaderState,
  category: string,
  feeds: typeof FEEDS.politics,
  digest?: ListFeedDigestResponse | null,
): Promise<NewsItem[]> {
  try {
    const panel = ctx.newsPanels[category]

    const enabledFeeds = (feeds ?? []).filter((f) => !ctx.disabledSources.has(f.name))
    if (enabledFeeds.length === 0) {
      delete ctx.newsByCategory[category]
      if (panel) panel.showError(t('common.allSourcesDisabled'))
      ctx.statusPanel?.updateFeed(category.charAt(0).toUpperCase() + category.slice(1), {
        status: 'ok',
        itemCount: 0,
      })
      return []
    }
    const enabledNames = new Set(enabledFeeds.map((f) => f.name))

    // Digest branch
    if (digest?.categories && category in digest.categories) {
      const items = (digest.categories[category]?.items ?? [])
        .map(protoItemToNewsItem)
        .filter((i) => enabledNames.has(i.source))

      ingestHeadlines(
        items.map((i) => ({
          title: i.title,
          pubDate: i.pubDate,
          source: i.source,
          link: i.link,
        })),
      )

      const aiCandidates = items
        .filter((i) => i.threat?.source === 'keyword')
        .sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime())
        .slice(0, AI_CLASSIFY_MAX_PER_FEED)
      for (const item of aiCandidates) {
        if (!canQueueAiClassification(item.title)) continue
        classifyWithAI(item.title, SITE_VARIANT)
          .then((ai) => {
            if (ai && item.threat && ai.confidence > item.threat.confidence) {
              item.threat = ai
              item.isAlert = ai.level === 'critical' || ai.level === 'high'
            }
          })
          .catch(() => {})
      }

      checkBatchForBreakingAlerts(items)
      flashMapForNews(ctx, state, items)
      renderNewsForCategory(ctx, category, items)

      ctx.statusPanel?.updateFeed(category.charAt(0).toUpperCase() + category.slice(1), {
        status: 'ok',
        itemCount: items.length,
      })

      if (panel) {
        try {
          const baseline = await updateBaseline(`news:${category}`, items.length)
          const deviation = calculateDeviation(items.length, baseline)
          panel.setDeviation(deviation.zScore, deviation.percentChange, deviation.level)
        } catch (e) {
          console.warn(`[Baseline] news:${category} write failed:`, e)
        }
      }

      return items
    }

    // Per-feed fallback
    const renderIntervalMs = 100
    let lastRenderTime = 0
    let renderTimeout: ReturnType<typeof setTimeout> | null = null
    let pendingItems: NewsItem[] | null = null

    const flushPendingRender = () => {
      if (!pendingItems) return
      renderNewsForCategory(ctx, category, pendingItems)
      pendingItems = null
      lastRenderTime = Date.now()
    }

    const scheduleRender = (partialItems: NewsItem[]) => {
      if (!panel) return
      pendingItems = partialItems
      const elapsed = Date.now() - lastRenderTime
      if (elapsed >= renderIntervalMs) {
        if (renderTimeout) {
          clearTimeout(renderTimeout)
          renderTimeout = null
        }
        flushPendingRender()
        return
      }
      if (!renderTimeout) {
        renderTimeout = setTimeout(() => {
          renderTimeout = null
          flushPendingRender()
        }, renderIntervalMs - elapsed)
      }
    }

    const staleItems = getStaleNewsItems(ctx, category).filter((i) => enabledNames.has(i.source))
    if (staleItems.length > 0) {
      console.warn(
        `[News] Digest missing for "${category}", serving stale headlines (${staleItems.length})`,
      )
      renderNewsForCategory(ctx, category, staleItems)
      ctx.statusPanel?.updateFeed(category.charAt(0).toUpperCase() + category.slice(1), {
        status: 'ok',
        itemCount: staleItems.length,
      })
      return staleItems
    }

    if (!isFeatureEnabled('newsPerFeedFallback')) {
      console.warn(`[News] Digest missing for "${category}", limited per-feed fallback disabled`)
      renderNewsForCategory(ctx, category, [])
      ctx.statusPanel?.updateFeed(category.charAt(0).toUpperCase() + category.slice(1), {
        status: 'error',
        errorMessage: 'Digest unavailable',
      })
      return []
    }

    const fallbackFeeds = selectLimitedFeeds(enabledFeeds, state.perFeedFallbackCategoryFeedLimit)

    const items = await fetchCategoryFeeds(fallbackFeeds, {
      batchSize: state.perFeedFallbackBatchSize,
      onBatch: (partialItems) => {
        scheduleRender(partialItems)
        flashMapForNews(ctx, state, partialItems)
        checkBatchForBreakingAlerts(partialItems)
      },
    })

    renderNewsForCategory(ctx, category, items)
    if (panel) {
      if (renderTimeout) {
        clearTimeout(renderTimeout)
        renderTimeout = null
        pendingItems = null
      }

      if (items.length === 0) {
        const failures = getFeedFailures()
        const failedFeeds = fallbackFeeds.filter((f) => failures.has(f.name))
        if (failedFeeds.length > 0) {
          const names = failedFeeds.map((f) => f.name).join(', ')
          panel.showError(`${t('common.noNewsAvailable')} (${names} failed)`)
        }
      }

      try {
        const baseline = await updateBaseline(`news:${category}`, items.length)
        const deviation = calculateDeviation(items.length, baseline)
        panel.setDeviation(deviation.zScore, deviation.percentChange, deviation.level)
      } catch (e) {
        console.warn(`[Baseline] news:${category} write failed:`, e)
      }
    }

    ctx.statusPanel?.updateFeed(category.charAt(0).toUpperCase() + category.slice(1), {
      status: 'ok',
      itemCount: items.length,
    })
    ctx.statusPanel?.updateApi('RSS2JSON', { status: 'ok' })

    return items
  } catch (error) {
    ctx.statusPanel?.updateFeed(category.charAt(0).toUpperCase() + category.slice(1), {
      status: 'error',
      errorMessage: String(error),
    })
    ctx.statusPanel?.updateApi('RSS2JSON', { status: 'error' })
    delete ctx.newsByCategory[category]
    return []
  }
}

// ---------------------------------------------------------------------------
// Main news loading
// ---------------------------------------------------------------------------

export async function loadNews(ctx: AppContext, state: NewsLoaderState): Promise<void> {
  if (SITE_VARIANT === 'happy') {
    ctx.happyAllItems = []
  }

  const digestPromise = tryFetchDigest(state)

  const categories = Object.entries(FEEDS)
    .filter(
      (entry): entry is [string, (typeof FEEDS)[keyof typeof FEEDS]] =>
        Array.isArray(entry[1]) && entry[1].length > 0,
    )
    .map(([key, feeds]) => ({ key, feeds }))

  const digest = await digestPromise

  const maxCategoryConcurrency = SITE_VARIANT === 'tech' ? 4 : 5
  const categoryConcurrency = Math.max(1, Math.min(maxCategoryConcurrency, categories.length))
  const categoryResults: PromiseSettledResult<NewsItem[]>[] = []
  for (let i = 0; i < categories.length; i += categoryConcurrency) {
    const chunk = categories.slice(i, i + categoryConcurrency)
    const chunkResults = await Promise.allSettled(
      chunk.map(({ key, feeds }) => loadNewsCategory(ctx, state, key, feeds, digest)),
    )
    categoryResults.push(...chunkResults)
  }

  const collectedNews: NewsItem[] = []
  categoryResults.forEach((result, idx) => {
    if (result.status === 'fulfilled') {
      const items = result.value
      if (SITE_VARIANT === 'happy') {
        for (const item of items) {
          item.happyCategory = classifyNewsItem(item.source, item.title)
        }
        ctx.happyAllItems = ctx.happyAllItems.concat(items)
      }
      collectedNews.push(...items)
    } else {
      console.error(`[App] News category ${categories[idx]?.key} failed:`, result.reason)
    }
  })

  // Intel feeds (full variant)
  if (SITE_VARIANT === 'full') {
    const enabledIntelSources = INTEL_SOURCES.filter((f) => !ctx.disabledSources.has(f.name))
    const enabledIntelNames = new Set(enabledIntelSources.map((f) => f.name))
    const intelPanel = ctx.newsPanels['intel']
    if (enabledIntelSources.length === 0) {
      delete ctx.newsByCategory['intel']
      if (intelPanel) intelPanel.showError(t('common.allIntelSourcesDisabled'))
      ctx.statusPanel?.updateFeed('Intel', { status: 'ok', itemCount: 0 })
    } else if (digest?.categories && 'intel' in digest.categories) {
      const intel = (digest.categories['intel']?.items ?? [])
        .map(protoItemToNewsItem)
        .filter((i) => enabledIntelNames.has(i.source))
      checkBatchForBreakingAlerts(intel)
      renderNewsForCategory(ctx, 'intel', intel)
      if (intelPanel) {
        try {
          const baseline = await updateBaseline('news:intel', intel.length)
          const deviation = calculateDeviation(intel.length, baseline)
          intelPanel.setDeviation(deviation.zScore, deviation.percentChange, deviation.level)
        } catch (e) {
          console.warn('[Baseline] news:intel write failed:', e)
        }
      }
      ctx.statusPanel?.updateFeed('Intel', { status: 'ok', itemCount: intel.length })
      collectedNews.push(...intel)
      flashMapForNews(ctx, state, intel)
    } else {
      const staleIntel = getStaleNewsItems(ctx, 'intel').filter((i) =>
        enabledIntelNames.has(i.source),
      )
      if (staleIntel.length > 0) {
        renderNewsForCategory(ctx, 'intel', staleIntel)
        if (intelPanel) {
          try {
            const baseline = await updateBaseline('news:intel', staleIntel.length)
            const deviation = calculateDeviation(staleIntel.length, baseline)
            intelPanel.setDeviation(deviation.zScore, deviation.percentChange, deviation.level)
          } catch (e) {
            console.warn('[Baseline] news:intel write failed:', e)
          }
        }
        ctx.statusPanel?.updateFeed('Intel', { status: 'ok', itemCount: staleIntel.length })
        collectedNews.push(...staleIntel)
      } else if (!isFeatureEnabled('newsPerFeedFallback')) {
        delete ctx.newsByCategory['intel']
        ctx.statusPanel?.updateFeed('Intel', {
          status: 'error',
          errorMessage: 'Digest unavailable',
        })
      } else {
        const fallbackIntelFeeds = selectLimitedFeeds(
          enabledIntelSources,
          state.perFeedFallbackIntelFeedLimit,
        )

        const intelResult = await Promise.allSettled([
          fetchCategoryFeeds(fallbackIntelFeeds, { batchSize: state.perFeedFallbackBatchSize }),
        ])
        if (intelResult[0]?.status === 'fulfilled') {
          const intel = intelResult[0].value
          checkBatchForBreakingAlerts(intel)
          renderNewsForCategory(ctx, 'intel', intel)
          if (intelPanel) {
            try {
              const baseline = await updateBaseline('news:intel', intel.length)
              const deviation = calculateDeviation(intel.length, baseline)
              intelPanel.setDeviation(deviation.zScore, deviation.percentChange, deviation.level)
            } catch (e) {
              console.warn('[Baseline] news:intel write failed:', e)
            }
          }
          ctx.statusPanel?.updateFeed('Intel', { status: 'ok', itemCount: intel.length })
          collectedNews.push(...intel)
          flashMapForNews(ctx, state, intel)
        } else {
          delete ctx.newsByCategory['intel']
          console.error('[App] Intel feed failed:', intelResult[0]?.reason)
        }
      }
    }
  }

  ctx.allNews = collectedNews
  ctx.initialLoadComplete = true
  mountCommunityWidget()
  updateAndCheck([{ type: 'news', region: 'global', count: collectedNews.length }])
    .then((anomalies) => {
      if (anomalies.length > 0) {
        signalAggregator.ingestTemporalAnomalies(anomalies)
        ingestTemporalAnomaliesForCII(anomalies)
        ;(ctx.panels['cii'] as CIIPanel)?.refresh()
      }
    })
    .catch(() => {})

  ctx.map?.updateHotspotActivity(ctx.allNews)

  try {
    ctx.latestClusters = mlWorker.isAvailable
      ? await clusterNewsHybrid(ctx.allNews)
      : await analysisWorker.clusterNews(ctx.allNews)

    if (ctx.latestClusters.length > 0) {
      const insightsPanel = ctx.panels['insights'] as InsightsPanel | undefined
      insightsPanel?.updateInsights(ctx.latestClusters)
    }

    const geoLocated = ctx.latestClusters
      .filter((c): c is typeof c & { lat: number; lon: number } => c.lat != null && c.lon != null)
      .map((c) => ({
        lat: c.lat,
        lon: c.lon,
        title: c.primaryTitle,
        threatLevel: c.threat?.level ?? 'info',
        timestamp: c.lastUpdated,
      }))
    if (geoLocated.length > 0) {
      ctx.map?.setNewsLocations(geoLocated)
    }
  } catch (error) {
    console.error('[App] Clustering failed, clusters unchanged:', error)
  }
}
