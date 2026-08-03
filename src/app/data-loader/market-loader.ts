import type { AppContext } from '@/app/app-context'
import {
  fetchMultipleStocks,
  fetchCrypto,
  fetchPredictions,
  fetchFredData,
  fetchOilAnalytics,
  fetchRecentAwards,
  fetchBisData,
  fetchTradeRestrictions,
  fetchTariffTrends,
  fetchTradeFlows,
  fetchTradeBarriers,
  fetchShippingRates,
  fetchChokepointStatus,
  fetchCriticalMinerals,
} from '@/services'
import { dataFreshness } from '@/services/data-freshness'
import { getCircuitBreakerCooldownInfo } from '@/utils'
import { isFeatureAvailable } from '@/services/runtime-config'
import { getHydratedData } from '@/services/bootstrap'
import { SECTORS, COMMODITIES, MARKET_SYMBOLS } from '@/config'
import {
  MarketPanel,
  HeatmapPanel,
  CommoditiesPanel,
  CryptoPanel,
  PredictionPanel,
  EconomicPanel,
  TradePolicyPanel,
  SupplyChainPanel,
} from '@/components'
import type { GetSectorSummaryResponse } from '@/generated/client/worldmonitor/market/v1/service_client'
import type { MarketData } from '@/types'

export async function loadMarkets(ctx: AppContext): Promise<void> {
  try {
    const stocksResult = await fetchMultipleStocks(MARKET_SYMBOLS, {
      onBatch: (partialStocks) => {
        ctx.latestMarkets = partialStocks
        ;(ctx.panels['markets'] as MarketPanel).renderMarkets(partialStocks)
      },
    })

    const finnhubConfigMsg = 'FINNHUB_API_KEY not configured — add in Settings'
    ctx.latestMarkets = stocksResult.data
    ;(ctx.panels['markets'] as MarketPanel).renderMarkets(
      stocksResult.data,
      stocksResult.rateLimited,
    )

    if (stocksResult.rateLimited && stocksResult.data.length === 0) {
      const rlMsg = 'Market data temporarily unavailable (rate limited) — retrying shortly'
      ctx.panels['heatmap']?.showError(rlMsg)
      ctx.panels['commodities']?.showError(rlMsg)
    } else if (stocksResult.skipped) {
      ctx.statusPanel?.updateApi('Finnhub', { status: 'error' })
      if (stocksResult.data.length === 0) {
        ctx.panels['markets']?.showConfigError(finnhubConfigMsg)
      }
      ctx.panels['heatmap']?.showConfigError(finnhubConfigMsg)
    } else {
      ctx.statusPanel?.updateApi('Finnhub', { status: 'ok' })

      const hydratedSectors = getHydratedData('sectors') as GetSectorSummaryResponse | undefined
      if (hydratedSectors?.sectors?.length) {
        const mapped = hydratedSectors.sectors.map((s) => ({ name: s.name, change: s.change }))
        ;(ctx.panels['heatmap'] as HeatmapPanel).renderHeatmap(mapped)
      } else {
        const sectorsResult = await fetchMultipleStocks(
          SECTORS.map((s) => ({ ...s, display: s.name })),
          {
            onBatch: (partialSectors) => {
              ;(ctx.panels['heatmap'] as HeatmapPanel).renderHeatmap(
                partialSectors.map((s) => ({ name: s.name, change: s.change })),
              )
            },
          },
        )
        ;(ctx.panels['heatmap'] as HeatmapPanel).renderHeatmap(
          sectorsResult.data.map((s) => ({ name: s.name, change: s.change })),
        )
      }
    }

    const commoditiesPanel = ctx.panels['commodities'] as CommoditiesPanel
    const mapCommodity = (c: MarketData) => ({
      display: c.display,
      price: c.price,
      change: c.change,
      sparkline: c.sparkline,
    })

    let commoditiesLoaded = stocksResult.rateLimited && stocksResult.data.length === 0
    for (let attempt = 0; attempt < 3 && !commoditiesLoaded; attempt++) {
      if (attempt > 0) {
        commoditiesPanel.showRetrying()
        await new Promise((r) => setTimeout(r, 20_000))
      }
      const commoditiesResult = await fetchMultipleStocks(COMMODITIES, {
        onBatch: (partial) => commoditiesPanel.renderCommodities(partial.map(mapCommodity)),
      })
      const mapped = commoditiesResult.data.map(mapCommodity)
      if (mapped.some((d) => d.price !== null)) {
        commoditiesPanel.renderCommodities(mapped)
        commoditiesLoaded = true
      }
    }
    if (!commoditiesLoaded) {
      commoditiesPanel.renderCommodities([])
    }
  } catch {
    ctx.statusPanel?.updateApi('Finnhub', { status: 'error' })
  }

  try {
    let crypto = await fetchCrypto()
    if (crypto.length === 0) {
      ;(ctx.panels['crypto'] as CryptoPanel).showRetrying()
      await new Promise((r) => setTimeout(r, 20_000))
      crypto = await fetchCrypto()
    }
    ;(ctx.panels['crypto'] as CryptoPanel).renderCrypto(crypto)
    ctx.statusPanel?.updateApi('CoinGecko', { status: crypto.length > 0 ? 'ok' : 'error' })
  } catch {
    ctx.statusPanel?.updateApi('CoinGecko', { status: 'error' })
  }
}

export async function loadPredictions(ctx: AppContext): Promise<void> {
  try {
    const predictions = await fetchPredictions()
    ctx.latestPredictions = predictions
    ;(ctx.panels['polymarket'] as PredictionPanel).renderPredictions(predictions)
    ctx.statusPanel?.updateFeed('Polymarket', { status: 'ok', itemCount: predictions.length })
    ctx.statusPanel?.updateApi('Polymarket', { status: 'ok' })
    dataFreshness.recordUpdate('polymarket', predictions.length)
    dataFreshness.recordUpdate('predictions', predictions.length)
  } catch (error) {
    ctx.statusPanel?.updateFeed('Polymarket', { status: 'error', errorMessage: String(error) })
    ctx.statusPanel?.updateApi('Polymarket', { status: 'error' })
    dataFreshness.recordError('polymarket', String(error))
    dataFreshness.recordError('predictions', String(error))
  }
}

export async function loadFredData(ctx: AppContext): Promise<void> {
  const economicPanel = ctx.panels['economic'] as EconomicPanel
  const cbInfo = getCircuitBreakerCooldownInfo('FRED Economic')
  if (cbInfo.onCooldown) {
    economicPanel?.setErrorState(
      true,
      `Temporarily unavailable (retry in ${cbInfo.remainingSeconds}s)`,
    )
    ctx.statusPanel?.updateApi('FRED', { status: 'error' })
    return
  }

  try {
    economicPanel?.setLoading(true)
    const data = await fetchFredData()
    const postInfo = getCircuitBreakerCooldownInfo('FRED Economic')
    if (postInfo.onCooldown) {
      economicPanel?.setErrorState(
        true,
        `Temporarily unavailable (retry in ${postInfo.remainingSeconds}s)`,
      )
      ctx.statusPanel?.updateApi('FRED', { status: 'error' })
      return
    }

    if (data.length === 0) {
      if (!isFeatureAvailable('economicFred')) {
        economicPanel?.setErrorState(true, 'FRED_API_KEY not configured — add in Settings')
        ctx.statusPanel?.updateApi('FRED', { status: 'error' })
        return
      }
      economicPanel?.showRetrying()
      await new Promise((r) => setTimeout(r, 20_000))
      const retryData = await fetchFredData()
      if (retryData.length === 0) {
        economicPanel?.setErrorState(true, 'FRED data temporarily unavailable — will retry')
        ctx.statusPanel?.updateApi('FRED', { status: 'error' })
        return
      }
      economicPanel?.setErrorState(false)
      economicPanel?.update(retryData)
      ctx.statusPanel?.updateApi('FRED', { status: 'ok' })
      dataFreshness.recordUpdate('economic', retryData.length)
      return
    }

    economicPanel?.setErrorState(false)
    economicPanel?.update(data)
    ctx.statusPanel?.updateApi('FRED', { status: 'ok' })
    dataFreshness.recordUpdate('economic', data.length)
  } catch {
    if (isFeatureAvailable('economicFred')) {
      economicPanel?.showRetrying()
      try {
        await new Promise((r) => setTimeout(r, 20_000))
        const retryData = await fetchFredData()
        if (retryData.length > 0) {
          economicPanel?.setErrorState(false)
          economicPanel?.update(retryData)
          ctx.statusPanel?.updateApi('FRED', { status: 'ok' })
          dataFreshness.recordUpdate('economic', retryData.length)
          return
        }
      } catch {
        /* fall through */
      }
    }
    ctx.statusPanel?.updateApi('FRED', { status: 'error' })
    economicPanel?.setErrorState(true, 'FRED data temporarily unavailable — will retry')
    economicPanel?.setLoading(false)
  }
}

export async function loadOilAnalytics(ctx: AppContext): Promise<void> {
  const economicPanel = ctx.panels['economic'] as EconomicPanel
  try {
    const data = await fetchOilAnalytics()
    economicPanel?.updateOil(data)
    const hasData = !!(data.wtiPrice || data.brentPrice || data.usProduction || data.usInventory)
    ctx.statusPanel?.updateApi('EIA', { status: hasData ? 'ok' : 'error' })
    if (hasData) {
      const metricCount = [
        data.wtiPrice,
        data.brentPrice,
        data.usProduction,
        data.usInventory,
      ].filter(Boolean).length
      dataFreshness.recordUpdate('oil', metricCount || 1)
    } else {
      dataFreshness.recordError('oil', 'Oil analytics returned no values')
    }
  } catch (e) {
    console.error('[App] Oil analytics failed:', e)
    ctx.statusPanel?.updateApi('EIA', { status: 'error' })
    dataFreshness.recordError('oil', String(e))
  }
}

export async function loadGovernmentSpending(ctx: AppContext): Promise<void> {
  const economicPanel = ctx.panels['economic'] as EconomicPanel
  try {
    const data = await fetchRecentAwards({ daysBack: 7, limit: 15 })
    economicPanel?.updateSpending(data)
    ctx.statusPanel?.updateApi('USASpending', { status: data.awards.length > 0 ? 'ok' : 'error' })
    if (data.awards.length > 0) {
      dataFreshness.recordUpdate('spending', data.awards.length)
    } else {
      dataFreshness.recordError('spending', 'No awards returned')
    }
  } catch (e) {
    console.error('[App] Government spending failed:', e)
    ctx.statusPanel?.updateApi('USASpending', { status: 'error' })
    dataFreshness.recordError('spending', String(e))
  }
}

export async function loadBisData(ctx: AppContext): Promise<void> {
  const economicPanel = ctx.panels['economic'] as EconomicPanel
  try {
    const data = await fetchBisData()
    economicPanel?.updateBis(data)
    const hasData = data.policyRates.length > 0
    ctx.statusPanel?.updateApi('BIS', { status: hasData ? 'ok' : 'error' })
    if (hasData) {
      dataFreshness.recordUpdate('bis', data.policyRates.length)
    }
  } catch (e) {
    console.error('[App] BIS data failed:', e)
    ctx.statusPanel?.updateApi('BIS', { status: 'error' })
    dataFreshness.recordError('bis', String(e))
  }
}

export async function loadTradePolicy(ctx: AppContext): Promise<void> {
  const tradePanel = ctx.panels['trade-policy'] as TradePolicyPanel | undefined
  if (!tradePanel) return

  try {
    const [restrictions, tariffs, flows, barriers] = await Promise.all([
      fetchTradeRestrictions([], 50),
      fetchTariffTrends('840', '156', '', 10),
      fetchTradeFlows('840', '156', 10),
      fetchTradeBarriers([], '', 50),
    ])

    tradePanel.updateRestrictions(restrictions)
    tradePanel.updateTariffs(tariffs)
    tradePanel.updateFlows(flows)
    tradePanel.updateBarriers(barriers)

    const totalItems =
      restrictions.restrictions.length +
      tariffs.datapoints.length +
      flows.flows.length +
      barriers.barriers.length
    const anyUnavailable =
      restrictions.upstreamUnavailable ||
      tariffs.upstreamUnavailable ||
      flows.upstreamUnavailable ||
      barriers.upstreamUnavailable

    ctx.statusPanel?.updateApi('WTO', {
      status: anyUnavailable ? 'warning' : totalItems > 0 ? 'ok' : 'error',
    })

    if (totalItems > 0) {
      dataFreshness.recordUpdate('wto_trade', totalItems)
    } else if (anyUnavailable) {
      dataFreshness.recordError('wto_trade', 'WTO upstream temporarily unavailable')
    }
  } catch (e) {
    console.error('[App] Trade policy failed:', e)
    ctx.statusPanel?.updateApi('WTO', { status: 'error' })
    dataFreshness.recordError('wto_trade', String(e))
  }
}

export async function loadSupplyChain(ctx: AppContext): Promise<void> {
  const scPanel = ctx.panels['supply-chain'] as SupplyChainPanel | undefined
  if (!scPanel) return

  try {
    const [shipping, chokepoints, minerals] = await Promise.allSettled([
      fetchShippingRates(),
      fetchChokepointStatus(),
      fetchCriticalMinerals(),
    ])

    const shippingData = shipping.status === 'fulfilled' ? shipping.value : null
    const chokepointData = chokepoints.status === 'fulfilled' ? chokepoints.value : null
    const mineralsData = minerals.status === 'fulfilled' ? minerals.value : null

    if (shippingData) scPanel.updateShippingRates(shippingData)
    if (chokepointData) scPanel.updateChokepointStatus(chokepointData)
    if (mineralsData) scPanel.updateCriticalMinerals(mineralsData)

    const totalItems =
      (shippingData?.indices.length || 0) +
      (chokepointData?.chokepoints.length || 0) +
      (mineralsData?.minerals.length || 0)
    const anyUnavailable =
      shippingData?.upstreamUnavailable ||
      chokepointData?.upstreamUnavailable ||
      mineralsData?.upstreamUnavailable

    ctx.statusPanel?.updateApi('SupplyChain', {
      status: anyUnavailable ? 'warning' : totalItems > 0 ? 'ok' : 'error',
    })

    if (totalItems > 0) {
      dataFreshness.recordUpdate('supply_chain', totalItems)
    } else if (anyUnavailable) {
      dataFreshness.recordError('supply_chain', 'Supply chain upstream temporarily unavailable')
    }
  } catch (e) {
    console.error('[App] Supply chain failed:', e)
    ctx.statusPanel?.updateApi('SupplyChain', { status: 'error' })
    dataFreshness.recordError('supply_chain', String(e))
  }
}
