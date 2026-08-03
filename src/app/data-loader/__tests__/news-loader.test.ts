import { describe, it, expect, vi } from 'vitest'
import {
  getTimeRangeWindowMs,
  getTimeRangeLabel,
  filterItemsByTimeRange,
  getStaleNewsItems,
  selectLimitedFeeds,
  findFlashLocation,
  createNewsLoaderState,
} from '../news-loader'
import type { NewsItem } from '@/types'

vi.mock('@/services', () => ({
  fetchCategoryFeeds: vi.fn(),
  getFeedFailures: vi.fn(),
  updateBaseline: vi.fn(),
  calculateDeviation: vi.fn(),
  addToSignalHistory: vi.fn(),
  drainTrendingSignals: vi.fn(() => []),
  analysisWorker: { clusterNews: vi.fn() },
}))
vi.mock('@/services/breaking-news-alerts', () => ({ checkBatchForBreakingAlerts: vi.fn() }))
vi.mock('@/services/clustering', () => ({ clusterNewsHybrid: vi.fn() }))
vi.mock('@/services/ml-worker', () => ({ mlWorker: { isAvailable: false } }))
vi.mock('@/services/temporal-baseline', () => ({ updateAndCheck: vi.fn() }))
vi.mock('@/services/signal-aggregator', () => ({
  signalAggregator: { ingestTemporalAnomalies: vi.fn() },
}))
vi.mock('@/services/country-instability', () => ({
  ingestTemporalAnomaliesForCII: vi.fn(),
  ingestNewsForCII: vi.fn(),
}))
vi.mock('@/services/trending-keywords', () => ({ ingestHeadlines: vi.fn() }))
vi.mock('@/services/ai-classify-queue', () => ({
  canQueueAiClassification: vi.fn(),
  AI_CLASSIFY_MAX_PER_FEED: 5,
}))
vi.mock('@/services/threat-classifier', () => ({ classifyWithAI: vi.fn() }))
vi.mock('@/services/positive-classifier', () => ({ classifyNewsItem: vi.fn() }))
vi.mock('@/services/persistent-cache', () => ({
  getPersistentCache: vi.fn(),
  setPersistentCache: vi.fn(),
}))
vi.mock('@/services/runtime-config', () => ({ isFeatureEnabled: vi.fn() }))
vi.mock('@/services/ai-flow-settings', () => ({
  getAiFlowSettings: vi.fn(() => ({ mapNewsFlash: false })),
}))
vi.mock('@/services/i18n', () => ({
  t: (k: string) => k,
  getCurrentLanguage: () => 'en',
}))
vi.mock('@/utils', () => ({ debounce: (fn: Function) => fn }))
vi.mock('@/utils/keyword-match', () => ({
  tokenizeForMatch: vi.fn(() => []),
  matchKeyword: vi.fn(() => false),
}))
vi.mock('@/config/geo', () => ({ INTEL_HOTSPOTS: [], CONFLICT_ZONES: [] }))
vi.mock('@/config', () => ({
  FEEDS: {},
  INTEL_SOURCES: [],
  SITE_VARIANT: 'full',
}))
vi.mock('@/components/CommunityWidget', () => ({ mountCommunityWidget: vi.fn() }))

function makeItem(overrides: Partial<NewsItem> = {}): NewsItem {
  return {
    source: 'Reuters',
    title: 'Test',
    link: 'https://example.com',
    pubDate: new Date(),
    isAlert: false,
    ...overrides,
  }
}

describe('getTimeRangeWindowMs', () => {
  it('returns correct ms for 1h', () => {
    expect(getTimeRangeWindowMs('1h')).toBe(3_600_000)
  })
  it('returns correct ms for 6h', () => {
    expect(getTimeRangeWindowMs('6h')).toBe(21_600_000)
  })
  it('returns correct ms for 24h', () => {
    expect(getTimeRangeWindowMs('24h')).toBe(86_400_000)
  })
  it('returns correct ms for 48h', () => {
    expect(getTimeRangeWindowMs('48h')).toBe(172_800_000)
  })
  it('returns correct ms for 7d', () => {
    expect(getTimeRangeWindowMs('7d')).toBe(604_800_000)
  })
  it('returns Infinity for all', () => {
    expect(getTimeRangeWindowMs('all')).toBe(Infinity)
  })
})

describe('getTimeRangeLabel', () => {
  it('returns human-readable label for each range', () => {
    expect(getTimeRangeLabel('1h')).toBe('the last hour')
    expect(getTimeRangeLabel('6h')).toBe('the last 6 hours')
    expect(getTimeRangeLabel('24h')).toBe('the last 24 hours')
    expect(getTimeRangeLabel('48h')).toBe('the last 48 hours')
    expect(getTimeRangeLabel('7d')).toBe('the last 7 days')
    expect(getTimeRangeLabel('all')).toBe('all time')
  })
})

describe('filterItemsByTimeRange', () => {
  it('returns all items when range is all', () => {
    const items = [makeItem(), makeItem()]
    expect(filterItemsByTimeRange(items, 'all')).toHaveLength(2)
  })

  it('filters items older than cutoff', () => {
    const recent = makeItem({ pubDate: new Date(Date.now() - 30 * 60 * 1000) })
    const old = makeItem({ pubDate: new Date(Date.now() - 2 * 60 * 60 * 1000) })
    const result = filterItemsByTimeRange([recent, old], '1h')
    expect(result).toHaveLength(1)
    expect(result[0]).toBe(recent)
  })

  it('keeps items with invalid dates', () => {
    const invalid = makeItem({ pubDate: new Date('invalid') })
    const result = filterItemsByTimeRange([invalid], '1h')
    expect(result).toHaveLength(1)
  })
})

describe('getStaleNewsItems', () => {
  it('returns empty array when no cached items', () => {
    const ctx = { newsByCategory: {} } as any
    expect(getStaleNewsItems(ctx, 'politics')).toEqual([])
  })

  it('returns sorted items by pubDate descending', () => {
    const old = makeItem({ pubDate: new Date('2020-01-01') })
    const recent = makeItem({ pubDate: new Date('2026-01-01') })
    const ctx = { newsByCategory: { politics: [old, recent] } } as any
    const result = getStaleNewsItems(ctx, 'politics')
    expect(result[0]).toBe(recent)
    expect(result[1]).toBe(old)
  })
})

describe('selectLimitedFeeds', () => {
  it('returns all feeds when under limit', () => {
    expect(selectLimitedFeeds([1, 2, 3], 5)).toEqual([1, 2, 3])
  })
  it('truncates to maxFeeds', () => {
    expect(selectLimitedFeeds([1, 2, 3, 4, 5], 3)).toEqual([1, 2, 3])
  })
  it('returns empty for empty input', () => {
    expect(selectLimitedFeeds([], 3)).toEqual([])
  })
})

describe('findFlashLocation', () => {
  it('returns null when no keywords match', () => {
    expect(findFlashLocation('random news')).toBeNull()
  })
})

describe('createNewsLoaderState', () => {
  it('returns state with correct defaults', () => {
    const state = createNewsLoaderState()
    expect(state.MAP_FLASH_COOLDOWN_MS).toBe(10 * 60 * 1000)
    expect(state.digestBreaker.state).toBe('closed')
    expect(state.digestBreaker.failures).toBe(0)
    expect(state.lastGoodDigest).toBeNull()
    expect(state.perFeedFallbackCategoryFeedLimit).toBe(3)
    expect(state.perFeedFallbackIntelFeedLimit).toBe(6)
    expect(state.perFeedFallbackBatchSize).toBe(2)
  })
})
