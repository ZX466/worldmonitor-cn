import type { AppContext } from '@/app/app-context'
import { fetchAllPositiveTopicIntelligence } from '@/services/gdelt-intel'
import { filterBySentiment } from '@/services/sentiment-gate'
import { fetchPositiveGeoEvents, geocodePositiveNewsItems } from '@/services/positive-events-geo'
import { fetchKindnessData } from '@/services/kindness-data'
import { fetchProgressData } from '@/services/progress-data'
import { checkMilestones } from '@/services/celebration'
import { fetchConservationWins } from '@/services/conservation-data'
import { fetchRenewableEnergyData, fetchEnergyCapacity } from '@/services/renewable-energy-data'
import { getPersistentCache, setPersistentCache } from '@/services/persistent-cache'
import { classifyNewsItem } from '@/services/positive-classifier'
import type { NewsItem } from '@/types'
import { SITE_VARIANT } from '@/config'

const HAPPY_ITEMS_CACHE_KEY = 'happy-all-items'

export async function hydrateHappyPanelsFromCache(ctx: AppContext): Promise<void> {
  try {
    type CachedItem = Omit<NewsItem, 'pubDate'> & { pubDate: number }
    const entry = await getPersistentCache<CachedItem[]>(HAPPY_ITEMS_CACHE_KEY)
    if (!entry || !entry.data || entry.data.length === 0) return
    if (Date.now() - entry.updatedAt > 24 * 60 * 60 * 1000) return

    const items: NewsItem[] = entry.data.map((item) => ({
      ...item,
      pubDate: new Date(item.pubDate),
    }))

    const scienceSources = [
      'GNN Science',
      'ScienceDaily',
      'Nature News',
      'Live Science',
      'New Scientist',
      'Singularity Hub',
      'Human Progress',
      'Greater Good (Berkeley)',
    ]
    ctx.breakthroughsPanel?.setItems(
      items.filter(
        (item) => scienceSources.includes(item.source) || item.happyCategory === 'science-health',
      ),
    )
    ctx.heroPanel?.setHeroStory(
      items
        .filter((item) => item.happyCategory === 'humanity-kindness')
        .sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime())[0],
    )
    ctx.digestPanel?.setStories(
      [...items].sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime()).slice(0, 5),
    )
    ctx.positivePanel?.renderPositiveNews(items)
  } catch (err) {
    console.warn('[App] Happy panel cache hydration failed:', err)
  }
}

export async function loadHappySupplementaryAndRender(ctx: AppContext): Promise<void> {
  if (!ctx.positivePanel) return

  const curated = [...ctx.happyAllItems]
  ctx.positivePanel.renderPositiveNews(curated)

  let supplementary: NewsItem[] = []
  try {
    const gdeltTopics = await fetchAllPositiveTopicIntelligence()
    const gdeltItems: NewsItem[] = gdeltTopics.flatMap((topic) =>
      topic.articles.map((article) => ({
        source: 'GDELT',
        title: article.title,
        link: article.url,
        pubDate: article.date ? new Date(article.date) : new Date(),
        isAlert: false,
        imageUrl: article.image || undefined,
        happyCategory: classifyNewsItem('GDELT', article.title),
      })),
    )
    supplementary = await filterBySentiment(gdeltItems)
  } catch (err) {
    console.warn('[App] Happy supplementary pipeline failed, using curated only:', err)
  }

  if (supplementary.length > 0) {
    const merged = [...curated, ...supplementary]
    merged.sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime())
    ctx.positivePanel.renderPositiveNews(merged)
  }

  const scienceSources = [
    'GNN Science',
    'ScienceDaily',
    'Nature News',
    'Live Science',
    'New Scientist',
    'Singularity Hub',
    'Human Progress',
    'Greater Good (Berkeley)',
  ]
  const scienceItems = ctx.happyAllItems.filter(
    (item) => scienceSources.includes(item.source) || item.happyCategory === 'science-health',
  )
  ctx.breakthroughsPanel?.setItems(scienceItems)

  const heroItem = ctx.happyAllItems
    .filter((item) => item.happyCategory === 'humanity-kindness')
    .sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime())[0]
  ctx.heroPanel?.setHeroStory(heroItem)

  const digestItems = [...ctx.happyAllItems]
    .sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime())
    .slice(0, 5)
  ctx.digestPanel?.setStories(digestItems)

  setPersistentCache(
    HAPPY_ITEMS_CACHE_KEY,
    ctx.happyAllItems.map((item) => ({ ...item, pubDate: item.pubDate.getTime() })),
  ).catch(() => {})
}

export async function loadPositiveEvents(ctx: AppContext): Promise<void> {
  const gdeltEvents = await fetchPositiveGeoEvents()
  const rssEvents = geocodePositiveNewsItems(
    ctx.happyAllItems.map((item) => ({ title: item.title, category: item.happyCategory })),
  )
  const seen = new Set<string>()
  const merged = [...gdeltEvents, ...rssEvents].filter((e) => {
    if (seen.has(e.name)) return false
    seen.add(e.name)
    return true
  })
  ctx.map?.setPositiveEvents(merged)
}

export function loadKindnessData(ctx: AppContext): void {
  const kindnessItems = fetchKindnessData(
    ctx.happyAllItems.map((item) => ({ title: item.title, happyCategory: item.happyCategory })),
  )
  ctx.map?.setKindnessData(kindnessItems)
}

export async function loadProgressData(ctx: AppContext): Promise<void> {
  const datasets = await fetchProgressData()
  ctx.progressPanel?.setData(datasets)
}

export async function loadSpeciesData(ctx: AppContext): Promise<void> {
  const species = await fetchConservationWins()
  ctx.speciesPanel?.setData(species)
  ctx.map?.setSpeciesRecoveryZones(species)
  if (SITE_VARIANT === 'happy' && species.length > 0) {
    checkMilestones({
      speciesRecoveries: species.map((s) => ({ name: s.commonName, status: s.recoveryStatus })),
      newSpeciesCount: species.length,
    })
  }
}

export async function loadRenewableData(ctx: AppContext): Promise<void> {
  const data = await fetchRenewableEnergyData()
  ctx.renewablePanel?.setData(data)
  if (SITE_VARIANT === 'happy' && data?.globalPercentage) {
    checkMilestones({ renewablePercent: data.globalPercentage })
  }
  try {
    const capacity = await fetchEnergyCapacity()
    ctx.renewablePanel?.setCapacityData(capacity)
  } catch {
    // EIA failure does not break the existing World Bank gauge
  }
}
