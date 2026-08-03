import type { AppContext, AppModule } from '@/app/app-context'
import type { TimeRange } from '@/components'
import { SITE_VARIANT } from '@/config'
import { stopOrefPolling } from '@/services/oref-alerts'
import { analysisWorker, addToSignalHistory, drainTrendingSignals } from '@/services'
import { clusterNewsHybrid } from '@/services/clustering'
import { mlWorker } from '@/services/ml-worker'
import { detectGeoConvergence, geoConvergenceToSignal } from '@/services/geo-convergence'
import { ingestNewsForCII, isInLearningMode } from '@/services/country-instability'
import { dataFreshness } from '@/services/data-freshness'
import { CIIPanel, MonitorPanel } from '@/components'
import { debounce } from '@/utils'
import type { MapLayers, NewsItem } from '@/types'
import type { TheaterPostureSummary } from '@/services/military-surge'

import {
  type NewsLoaderState,
  createNewsLoaderState,
  loadNews,
  applyTimeRangeFilterToNewsPanels as applyNewsTimeRangeFilter,
  renderNewsForCategory as renderNews,
  filterItemsByTimeRange as filterByTimeRange,
  getTimeRangeWindowMs as timeRangeMs,
  getTimeRangeLabel,
} from './data-loader/news-loader'
import {
  loadMarkets,
  loadPredictions,
  loadFredData,
  loadOilAnalytics,
  loadGovernmentSpending,
  loadBisData,
  loadTradePolicy,
  loadSupplyChain,
} from './data-loader/market-loader'
import {
  loadIntelligenceSignals,
  shouldShowIntelligenceNotifications,
  loadSecurityAdvisories,
  loadTelegramIntel,
} from './data-loader/intelligence-loader'
import {
  loadNatural,
  loadTechEvents,
  loadWeatherAlerts,
  loadOutages,
  loadCyberThreats,
  loadIranEvents,
  loadAisSignals,
  waitForAisData,
  loadCableActivity,
  loadCableHealth,
  loadProtests,
  loadFlightDelays,
  loadMilitary,
  loadFirmsData,
  loadPizzInt,
  syncDataFreshnessWithLayers,
} from './data-loader/map-source-loader'
import {
  hydrateHappyPanelsFromCache,
  loadPositiveEvents,
  loadKindnessData,
  loadProgressData,
  loadSpeciesData,
  loadRenewableData,
} from './data-loader/happy-loader'

export interface DataLoaderCallbacks {
  renderCriticalBanner: (postures: TheaterPostureSummary[]) => void
}

export class DataLoaderManager implements AppModule {
  private ctx: AppContext
  private callbacks: DataLoaderCallbacks
  private newsState: NewsLoaderState

  public updateSearchIndex: () => void = () => {}

  private readonly applyTimeRangeFilterToNewsPanelsDebounced = debounce(() => {
    applyNewsTimeRangeFilter(this.ctx, this.newsState)
  }, 120)

  constructor(ctx: AppContext, callbacks: DataLoaderCallbacks) {
    this.ctx = ctx
    this.callbacks = callbacks
    this.newsState = createNewsLoaderState()
  }

  init(): void {}

  destroy(): void {
    stopOrefPolling()
  }

  async loadAllData(): Promise<void> {
    const runGuarded = async (name: string, fn: () => Promise<void>): Promise<void> => {
      if (this.ctx.isDestroyed || this.ctx.inFlight.has(name)) return
      this.ctx.inFlight.add(name)
      try {
        await fn()
      } catch (e) {
        if (!this.ctx.isDestroyed) console.error(`[App] ${name} failed:`, e)
      } finally {
        this.ctx.inFlight.delete(name)
      }
    }

    const tasks: Array<{ name: string; task: Promise<void> }> = [
      { name: 'news', task: runGuarded('news', () => loadNews(this.ctx, this.newsState)) },
    ]

    if (SITE_VARIANT !== 'happy') {
      tasks.push({ name: 'markets', task: runGuarded('markets', () => loadMarkets(this.ctx)) })
      tasks.push({
        name: 'predictions',
        task: runGuarded('predictions', () => loadPredictions(this.ctx)),
      })
      tasks.push({ name: 'pizzint', task: runGuarded('pizzint', () => loadPizzInt(this.ctx)) })
      tasks.push({ name: 'fred', task: runGuarded('fred', () => loadFredData(this.ctx)) })
      tasks.push({ name: 'oil', task: runGuarded('oil', () => loadOilAnalytics(this.ctx)) })
      tasks.push({
        name: 'spending',
        task: runGuarded('spending', () => loadGovernmentSpending(this.ctx)),
      })
      tasks.push({ name: 'bis', task: runGuarded('bis', () => loadBisData(this.ctx)) })

      if (SITE_VARIANT === 'full' || SITE_VARIANT === 'finance') {
        tasks.push({
          name: 'tradePolicy',
          task: runGuarded('tradePolicy', () => loadTradePolicy(this.ctx)),
        })
        tasks.push({
          name: 'supplyChain',
          task: runGuarded('supplyChain', () => loadSupplyChain(this.ctx)),
        })
      }
    }

    if (SITE_VARIANT === 'happy') {
      tasks.push({
        name: 'progress',
        task: runGuarded('progress', () => loadProgressData(this.ctx)),
      })
      tasks.push({ name: 'species', task: runGuarded('species', () => loadSpeciesData(this.ctx)) })
      tasks.push({
        name: 'renewable',
        task: runGuarded('renewable', () => loadRenewableData(this.ctx)),
      })
      tasks.push({
        name: 'happinessMap',
        task: runGuarded('happinessMap', async () => {
          const { fetchHappinessScores } = await import('@/services/happiness-data')
          const data = await fetchHappinessScores()
          this.ctx.map?.setHappinessScores(data)
        }),
      })
      tasks.push({
        name: 'renewableMap',
        task: runGuarded('renewableMap', async () => {
          const { fetchRenewableInstallations } = await import('@/services/renewable-installations')
          const installations = await fetchRenewableInstallations()
          this.ctx.map?.setRenewableInstallations(installations)
        }),
      })
    }

    // Giving (all variants)
    tasks.push({
      name: 'giving',
      task: runGuarded('giving', async () => {
        const { fetchGivingSummary } = await import('@/services/giving')
        const { dataFreshness } = await import('@/services/data-freshness')
        const givingResult = await fetchGivingSummary()
        if (!givingResult.ok) {
          dataFreshness.recordError('giving', 'Giving data unavailable (retaining prior state)')
          return
        }
        const { GivingPanel } = await import('@/components')
        const data = givingResult.data
        ;(this.ctx.panels['giving'] as InstanceType<typeof GivingPanel>)?.setData(data)
        if (data.platforms.length > 0) {
          const { dataFreshness: df } = await import('@/services/data-freshness')
          df.recordUpdate('giving', data.platforms.length)
        }
      }),
    })

    if (SITE_VARIANT === 'full') {
      tasks.push({
        name: 'intelligence',
        task: runGuarded('intelligence', () => loadIntelligenceSignals(this.ctx)),
      })
    }

    if (SITE_VARIANT === 'full')
      tasks.push({ name: 'firms', task: runGuarded('firms', () => loadFirmsData(this.ctx)) })
    if (this.ctx.mapLayers.natural)
      tasks.push({ name: 'natural', task: runGuarded('natural', () => loadNatural(this.ctx)) })
    if (SITE_VARIANT !== 'happy' && this.ctx.mapLayers.weather)
      tasks.push({
        name: 'weather',
        task: runGuarded('weather', () => loadWeatherAlerts(this.ctx)),
      })
    if (SITE_VARIANT !== 'happy' && this.ctx.mapLayers.ais)
      tasks.push({ name: 'ais', task: runGuarded('ais', () => loadAisSignals(this.ctx)) })
    if (SITE_VARIANT !== 'happy' && this.ctx.mapLayers.cables)
      tasks.push({ name: 'cables', task: runGuarded('cables', () => loadCableActivity(this.ctx)) })
    if (SITE_VARIANT !== 'happy' && this.ctx.mapLayers.cables)
      tasks.push({
        name: 'cableHealth',
        task: runGuarded('cableHealth', () => loadCableHealth(this.ctx)),
      })
    if (SITE_VARIANT !== 'happy' && this.ctx.mapLayers.flights)
      tasks.push({ name: 'flights', task: runGuarded('flights', () => loadFlightDelays(this.ctx)) })
    if (SITE_VARIANT !== 'happy' && this.ctx.mapLayers.cyberThreats)
      tasks.push({
        name: 'cyberThreats',
        task: runGuarded('cyberThreats', () => loadCyberThreats(this.ctx)),
      })
    if (SITE_VARIANT !== 'happy')
      tasks.push({
        name: 'iranAttacks',
        task: runGuarded('iranAttacks', () => loadIranEvents(this.ctx)),
      })
    if (SITE_VARIANT !== 'happy' && (this.ctx.mapLayers.techEvents || SITE_VARIANT === 'tech')) {
      tasks.push({
        name: 'techEvents',
        task: runGuarded('techEvents', () => loadTechEvents(this.ctx)),
      })
    }

    if (SITE_VARIANT === 'tech') {
      const { TechReadinessPanel } = await import('@/components')
      tasks.push({
        name: 'techReadiness',
        task: runGuarded('techReadiness', () =>
          (this.ctx.panels['tech-readiness'] as InstanceType<typeof TechReadinessPanel>)?.refresh(),
        ),
      })
    }

    const results = await Promise.allSettled(tasks.map((t) => t.task))
    results.forEach((result, idx) => {
      if (result.status === 'rejected') {
        console.error(`[App] ${tasks[idx]?.name} load failed:`, result.reason)
      }
    })

    this.updateSearchIndex()
  }

  async loadDataForLayer(layer: keyof MapLayers): Promise<void> {
    if (this.ctx.isDestroyed || this.ctx.inFlight.has(layer)) return
    this.ctx.inFlight.add(layer)
    this.ctx.map?.setLayerLoading(layer, true)
    try {
      switch (layer) {
        case 'natural':
          await loadNatural(this.ctx)
          break
        case 'fires':
          await loadFirmsData(this.ctx)
          break
        case 'weather':
          await loadWeatherAlerts(this.ctx)
          break
        case 'outages':
          await loadOutages(this.ctx)
          break
        case 'cyberThreats':
          await loadCyberThreats(this.ctx)
          break
        case 'ais':
          await loadAisSignals(this.ctx)
          break
        case 'cables':
          await Promise.all([loadCableActivity(this.ctx), loadCableHealth(this.ctx)])
          break
        case 'protests':
          await loadProtests(this.ctx)
          break
        case 'flights':
          await loadFlightDelays(this.ctx)
          break
        case 'military':
          await loadMilitary(
            this.ctx,
            () => shouldShowIntelligenceNotifications(this.ctx),
            this.callbacks.renderCriticalBanner,
          )
          break
        case 'techEvents':
          await loadTechEvents(this.ctx)
          break
        case 'positiveEvents':
          await loadPositiveEvents(this.ctx)
          break
        case 'kindness':
          loadKindnessData(this.ctx)
          break
        case 'iranAttacks':
          await loadIranEvents(this.ctx)
          break
        case 'ucdpEvents':
        case 'displacement':
        case 'climate':
        case 'gpsJamming':
          await loadIntelligenceSignals(this.ctx)
          break
      }
    } finally {
      this.ctx.inFlight.delete(layer)
      this.ctx.map?.setLayerLoading(layer, false)
    }
  }

  getTimeRangeWindowMs(range: TimeRange): number {
    return timeRangeMs(range)
  }

  filterItemsByTimeRange(items: NewsItem[], range?: TimeRange): NewsItem[] {
    return filterByTimeRange(items, range ?? this.ctx.currentTimeRange)
  }

  getTimeRangeLabel(range?: TimeRange): string {
    return getTimeRangeLabel(range ?? this.ctx.currentTimeRange)
  }

  renderNewsForCategory(category: string, items: NewsItem[]): void {
    renderNews(this.ctx, category, items)
  }

  applyTimeRangeFilterToNewsPanels(): void {
    applyNewsTimeRangeFilter(this.ctx, this.newsState)
  }

  applyTimeRangeFilterDebounced(): void {
    this.applyTimeRangeFilterToNewsPanelsDebounced()
  }

  updateMonitorResults(): void {
    const monitorPanel = this.ctx.panels['monitors'] as InstanceType<typeof MonitorPanel>
    monitorPanel.renderResults(this.ctx.allNews)
  }

  async runCorrelationAnalysis(): Promise<void> {
    try {
      if (this.ctx.latestClusters.length === 0 && this.ctx.allNews.length > 0) {
        this.ctx.latestClusters = mlWorker.isAvailable
          ? await clusterNewsHybrid(this.ctx.allNews)
          : await analysisWorker.clusterNews(this.ctx.allNews)
      }

      if (this.ctx.latestClusters.length > 0) {
        ingestNewsForCII(this.ctx.latestClusters)
        dataFreshness.recordUpdate('gdelt', this.ctx.latestClusters.length)
        ;(this.ctx.panels['cii'] as InstanceType<typeof CIIPanel>)?.refresh()
      }

      const signals = await analysisWorker.analyzeCorrelations(
        this.ctx.latestClusters,
        this.ctx.latestPredictions,
        this.ctx.latestMarkets,
      )

      let geoSignals: ReturnType<typeof geoConvergenceToSignal>[] = []
      if (!isInLearningMode()) {
        const geoAlerts = detectGeoConvergence(this.ctx.seenGeoAlerts)
        geoSignals = geoAlerts.map(geoConvergenceToSignal)
      }

      const keywordSpikeSignals = drainTrendingSignals()
      const allSignals = [...signals, ...geoSignals, ...keywordSpikeSignals]
      if (allSignals.length > 0) {
        addToSignalHistory(allSignals)
        if (shouldShowIntelligenceNotifications(this.ctx)) this.ctx.signalModal?.show(allSignals)
      }
    } catch (error) {
      console.error('[App] Correlation analysis failed:', error)
    }
  }

  syncDataFreshnessWithLayers(): void {
    syncDataFreshnessWithLayers(this.ctx)
  }

  async hydrateHappyPanelsFromCache(): Promise<void> {
    await hydrateHappyPanelsFromCache(this.ctx)
  }

  // --- Passthrough methods for App.ts direct calls ---

  async loadNews(): Promise<void> {
    await loadNews(this.ctx, this.newsState)
  }
  async loadMarkets(): Promise<void> {
    await loadMarkets(this.ctx)
  }
  async loadPredictions(): Promise<void> {
    await loadPredictions(this.ctx)
  }
  async loadPizzInt(): Promise<void> {
    await loadPizzInt(this.ctx)
  }
  async loadNatural(): Promise<void> {
    await loadNatural(this.ctx)
  }
  async loadWeatherAlerts(): Promise<void> {
    await loadWeatherAlerts(this.ctx)
  }
  async loadFredData(): Promise<void> {
    await loadFredData(this.ctx)
  }
  async loadOilAnalytics(): Promise<void> {
    await loadOilAnalytics(this.ctx)
  }
  async loadGovernmentSpending(): Promise<void> {
    await loadGovernmentSpending(this.ctx)
  }
  async loadBisData(): Promise<void> {
    await loadBisData(this.ctx)
  }
  async loadFirmsData(): Promise<void> {
    await loadFirmsData(this.ctx)
  }
  async loadAisSignals(): Promise<void> {
    await loadAisSignals(this.ctx)
  }
  waitForAisData(): void {
    waitForAisData(this.ctx)
  }
  async loadCableActivity(): Promise<void> {
    await loadCableActivity(this.ctx)
  }
  async loadCableHealth(): Promise<void> {
    await loadCableHealth(this.ctx)
  }
  async loadFlightDelays(): Promise<void> {
    await loadFlightDelays(this.ctx)
  }
  async loadCyberThreats(): Promise<void> {
    await loadCyberThreats(this.ctx)
  }
  async loadTradePolicy(): Promise<void> {
    await loadTradePolicy(this.ctx)
  }
  async loadSupplyChain(): Promise<void> {
    await loadSupplyChain(this.ctx)
  }
  async loadTelegramIntel(): Promise<void> {
    await loadTelegramIntel(this.ctx)
  }
  async loadIntelligenceSignals(): Promise<void> {
    await loadIntelligenceSignals(this.ctx)
  }
  async loadSecurityAdvisories(): Promise<void> {
    await loadSecurityAdvisories(this.ctx)
  }
}
