import type { AppContext } from '@/app/app-context'
import type { MapLayers } from '@/types'
import {
  fetchEarthquakes,
  fetchWeatherAlerts,
  fetchInternetOutages,
  isOutagesConfigured,
  fetchAisSignals,
  getAisStatus,
  isAisConfigured,
  fetchCableActivity,
  fetchCableHealth,
  fetchProtestEvents,
  getProtestStatus,
  fetchFlightDelays,
  fetchMilitaryFlights,
  fetchMilitaryVessels,
  initMilitaryVesselStream,
  isMilitaryVesselTrackingConfigured,
  fetchUSNIFleetReport,
  fetchNaturalEvents,
  fetchCyberThreats,
  fetchPizzIntStatus,
  fetchGdeltTensions,
  addToSignalHistory,
} from '@/services'
import { dataFreshness, type DataSourceId } from '@/services/data-freshness'
import { signalAggregator } from '@/services/signal-aggregator'
import { updateAndCheck } from '@/services/temporal-baseline'
import {
  ingestProtestsForCII,
  ingestMilitaryForCII,
  ingestOutagesForCII,
  ingestCyberThreatsForCII,
  ingestSatelliteFiresForCII,
  isInLearningMode,
  ingestTemporalAnomaliesForCII,
} from '@/services/country-instability'
import {
  analyzeFlightsForSurge,
  surgeAlertToSignal,
  detectForeignMilitaryPresence,
  foreignPresenceToSignal,
} from '@/services/military-surge'
import { fetchCachedTheaterPosture } from '@/services/cached-theater-posture'
import {
  ingestProtests,
  ingestFlights,
  ingestVessels,
  ingestEarthquakes,
} from '@/services/geo-convergence'
import { fetchAllFires, flattenFires, computeRegionStats, toMapFires } from '@/services/wildfires'
import { ResearchServiceClient } from '@/generated/client/worldmonitor/research/v1/service_client'
import { CIIPanel, InsightsPanel, StrategicPosturePanel } from '@/components'
import { SatelliteFiresPanel } from '@/components/SatelliteFiresPanel'
import { LAYER_TO_SOURCE } from '@/config'
import type { TheaterPostureSummary } from '@/services/military-surge'

const CYBER_LAYER_ENABLED = import.meta.env.VITE_ENABLE_CYBER_LAYER === 'true'

export async function loadNatural(ctx: AppContext): Promise<void> {
  const [earthquakeResult, eonetResult] = await Promise.allSettled([
    fetchEarthquakes(),
    fetchNaturalEvents(30),
  ])

  if (earthquakeResult.status === 'fulfilled') {
    ctx.intelligenceCache.earthquakes = earthquakeResult.value
    ctx.map?.setEarthquakes(earthquakeResult.value)
    ingestEarthquakes(earthquakeResult.value)
    ctx.statusPanel?.updateApi('USGS', { status: 'ok' })
    dataFreshness.recordUpdate('usgs', earthquakeResult.value.length)
  } else {
    ctx.intelligenceCache.earthquakes = []
    ctx.map?.setEarthquakes([])
    ctx.statusPanel?.updateApi('USGS', { status: 'error' })
    dataFreshness.recordError('usgs', String(earthquakeResult.reason))
  }

  if (eonetResult.status === 'fulfilled') {
    ctx.map?.setNaturalEvents(eonetResult.value)
    ctx.statusPanel?.updateFeed('EONET', { status: 'ok', itemCount: eonetResult.value.length })
    ctx.statusPanel?.updateApi('NASA EONET', { status: 'ok' })
  } else {
    ctx.map?.setNaturalEvents([])
    ctx.statusPanel?.updateFeed('EONET', {
      status: 'error',
      errorMessage: String(eonetResult.reason),
    })
    ctx.statusPanel?.updateApi('NASA EONET', { status: 'error' })
  }

  const hasEarthquakes =
    earthquakeResult.status === 'fulfilled' && earthquakeResult.value.length > 0
  const hasEonet = eonetResult.status === 'fulfilled' && eonetResult.value.length > 0
  ctx.map?.setLayerReady('natural', hasEarthquakes || hasEonet)
}

export async function loadTechEvents(ctx: AppContext): Promise<void> {
  try {
    const client = new ResearchServiceClient('', {
      fetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args),
    })
    const data = await client.listTechEvents({
      type: 'conference',
      mappable: true,
      days: 90,
      limit: 50,
    })
    if (!data.success) throw new Error(data.error || 'Unknown error')

    const now = new Date()
    const mapEvents = data.events.map((e: any) => ({
      id: e.id,
      title: e.title,
      location: e.location,
      lat: e.coords?.lat ?? 0,
      lng: e.coords?.lng ?? 0,
      country: e.coords?.country ?? '',
      startDate: e.startDate,
      endDate: e.endDate,
      url: e.url,
      daysUntil: Math.ceil(
        (new Date(e.startDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      ),
    }))

    ctx.map?.setTechEvents(mapEvents)
    ctx.map?.setLayerReady('techEvents', mapEvents.length > 0)
    ctx.statusPanel?.updateFeed('Tech Events', { status: 'ok', itemCount: mapEvents.length })
  } catch (error) {
    console.error('[App] Failed to load tech events:', error)
    ctx.map?.setTechEvents([])
    ctx.map?.setLayerReady('techEvents', false)
    ctx.statusPanel?.updateFeed('Tech Events', { status: 'error', errorMessage: String(error) })
  }
}

export async function loadWeatherAlerts(ctx: AppContext): Promise<void> {
  try {
    const alerts = await fetchWeatherAlerts()
    ctx.map?.setWeatherAlerts(alerts)
    ctx.map?.setLayerReady('weather', alerts.length > 0)
    ctx.statusPanel?.updateFeed('Weather', { status: 'ok', itemCount: alerts.length })
    dataFreshness.recordUpdate('weather', alerts.length)
  } catch (error) {
    ctx.map?.setLayerReady('weather', false)
    ctx.statusPanel?.updateFeed('Weather', { status: 'error' })
    dataFreshness.recordError('weather', String(error))
  }
}

export async function loadOutages(ctx: AppContext): Promise<void> {
  if (ctx.intelligenceCache.outages) {
    const outages = ctx.intelligenceCache.outages
    ctx.map?.setOutages(outages)
    ctx.map?.setLayerReady('outages', outages.length > 0)
    ctx.statusPanel?.updateFeed('NetBlocks', { status: 'ok', itemCount: outages.length })
    return
  }
  try {
    const outages = await fetchInternetOutages()
    ctx.intelligenceCache.outages = outages
    ctx.map?.setOutages(outages)
    ctx.map?.setLayerReady('outages', outages.length > 0)
    ingestOutagesForCII(outages)
    signalAggregator.ingestOutages(outages)
    ctx.statusPanel?.updateFeed('NetBlocks', { status: 'ok', itemCount: outages.length })
    dataFreshness.recordUpdate('outages', outages.length)
  } catch (error) {
    ctx.map?.setLayerReady('outages', false)
    ctx.statusPanel?.updateFeed('NetBlocks', { status: 'error' })
    dataFreshness.recordError('outages', String(error))
  }
}

export async function loadCyberThreats(ctx: AppContext): Promise<void> {
  if (!CYBER_LAYER_ENABLED) {
    ctx.mapLayers.cyberThreats = false
    ctx.map?.setLayerReady('cyberThreats', false)
    return
  }
  if (ctx.cyberThreatsCache) {
    ctx.map?.setCyberThreats(ctx.cyberThreatsCache)
    ctx.map?.setLayerReady('cyberThreats', ctx.cyberThreatsCache.length > 0)
    ingestCyberThreatsForCII(ctx.cyberThreatsCache)
    ;(ctx.panels['cii'] as CIIPanel)?.refresh()
    ctx.statusPanel?.updateFeed('Cyber Threats', {
      status: 'ok',
      itemCount: ctx.cyberThreatsCache.length,
    })
    return
  }
  try {
    const threats = await fetchCyberThreats({ limit: 500, days: 14 })
    ctx.cyberThreatsCache = threats
    ctx.map?.setCyberThreats(threats)
    ctx.map?.setLayerReady('cyberThreats', threats.length > 0)
    ingestCyberThreatsForCII(threats)
    ;(ctx.panels['cii'] as CIIPanel)?.refresh()
    ctx.statusPanel?.updateFeed('Cyber Threats', { status: 'ok', itemCount: threats.length })
    ctx.statusPanel?.updateApi('Cyber Threats API', { status: 'ok' })
    dataFreshness.recordUpdate('cyber_threats', threats.length)
  } catch (error) {
    ctx.map?.setLayerReady('cyberThreats', false)
    ctx.statusPanel?.updateFeed('Cyber Threats', { status: 'error', errorMessage: String(error) })
    ctx.statusPanel?.updateApi('Cyber Threats API', { status: 'error' })
    dataFreshness.recordError('cyber_threats', String(error))
  }
}

export async function loadIranEvents(ctx: AppContext): Promise<void> {
  try {
    const { fetchIranEvents } = await import('@/services/conflict')
    const events = await fetchIranEvents()
    ctx.intelligenceCache.iranEvents = events
    ctx.map?.setIranEvents(events)
    ctx.map?.setLayerReady('iranAttacks', events.length > 0)
    const coerced = events.map((e) => ({ ...e, timestamp: Number(e.timestamp) || 0 }))
    signalAggregator.ingestConflictEvents(coerced)
    const { ingestStrikesForCII } = await import('@/services/country-instability')
    ingestStrikesForCII(coerced)
    ;(ctx.panels['cii'] as CIIPanel)?.refresh()
  } catch {
    ctx.map?.setLayerReady('iranAttacks', false)
  }
}

export async function loadAisSignals(ctx: AppContext): Promise<void> {
  try {
    const { disruptions, density } = await fetchAisSignals()
    const aisStatus = getAisStatus()
    ctx.map?.setAisData(disruptions, density)
    signalAggregator.ingestAisDisruptions(disruptions)
    const { ingestAisDisruptionsForCII } = await import('@/services/country-instability')
    ingestAisDisruptionsForCII(disruptions)
    ;(ctx.panels['cii'] as CIIPanel)?.refresh()
    updateAndCheck([{ type: 'ais_gaps', region: 'global', count: disruptions.length }])
      .then((anomalies) => {
        if (anomalies.length > 0) {
          signalAggregator.ingestTemporalAnomalies(anomalies)
          ingestTemporalAnomaliesForCII(anomalies)
          ;(ctx.panels['cii'] as CIIPanel)?.refresh()
        }
      })
      .catch(() => {})

    const hasData = disruptions.length > 0 || density.length > 0
    ctx.map?.setLayerReady('ais', hasData)

    const shippingCount = disruptions.length + density.length
    const shippingStatus = shippingCount > 0 ? 'ok' : aisStatus.connected ? 'warning' : 'error'
    ctx.statusPanel?.updateFeed('Shipping', {
      status: shippingStatus,
      itemCount: shippingCount,
      errorMessage:
        !aisStatus.connected && shippingCount === 0 ? 'AIS snapshot unavailable' : undefined,
    })
    ctx.statusPanel?.updateApi('AISStream', { status: aisStatus.connected ? 'ok' : 'warning' })
    if (hasData) dataFreshness.recordUpdate('ais', shippingCount)
  } catch (error) {
    ctx.map?.setLayerReady('ais', false)
    ctx.statusPanel?.updateFeed('Shipping', { status: 'error', errorMessage: String(error) })
    ctx.statusPanel?.updateApi('AISStream', { status: 'error' })
    dataFreshness.recordError('ais', String(error))
  }
}

export function waitForAisData(ctx: AppContext): void {
  const maxAttempts = 30
  let attempts = 0
  const checkData = () => {
    if (ctx.isDestroyed) return
    attempts++
    const status = getAisStatus()
    if (status.vessels > 0 || status.connected) {
      loadAisSignals(ctx)
      ctx.map?.setLayerLoading('ais', false)
      return
    }
    if (attempts >= maxAttempts) {
      ctx.map?.setLayerLoading('ais', false)
      ctx.map?.setLayerReady('ais', false)
      ctx.statusPanel?.updateFeed('Shipping', {
        status: 'error',
        errorMessage: 'Connection timeout',
      })
      return
    }
    setTimeout(checkData, 1000)
  }
  checkData()
}

export async function loadCableActivity(ctx: AppContext): Promise<void> {
  try {
    const activity = await fetchCableActivity()
    ctx.map?.setCableActivity(activity.advisories, activity.repairShips)
    const itemCount = activity.advisories.length + activity.repairShips.length
    ctx.statusPanel?.updateFeed('CableOps', { status: 'ok', itemCount })
  } catch {
    ctx.statusPanel?.updateFeed('CableOps', { status: 'error' })
  }
}

export async function loadCableHealth(ctx: AppContext): Promise<void> {
  try {
    const healthData = await fetchCableHealth()
    ctx.map?.setCableHealth(healthData.cables)
    const cableIds = Object.keys(healthData.cables)
    const faultCount = cableIds.filter((id) => healthData.cables[id]?.status === 'fault').length
    const degradedCount = cableIds.filter(
      (id) => healthData.cables[id]?.status === 'degraded',
    ).length
    ctx.statusPanel?.updateFeed('CableHealth', {
      status: 'ok',
      itemCount: faultCount + degradedCount,
    })
  } catch {
    ctx.statusPanel?.updateFeed('CableHealth', { status: 'error' })
  }
}

export async function loadProtests(ctx: AppContext): Promise<void> {
  if (ctx.intelligenceCache.protests) {
    const protestData = ctx.intelligenceCache.protests
    ctx.map?.setProtests(protestData.events)
    ctx.map?.setLayerReady('protests', protestData.events.length > 0)
    const status = getProtestStatus()
    ctx.statusPanel?.updateFeed('Protests', {
      status: 'ok',
      itemCount: protestData.events.length,
      errorMessage:
        status.acledConfigured === false ? 'ACLED not configured - using GDELT only' : undefined,
    })
    if (status.acledConfigured === true) ctx.statusPanel?.updateApi('ACLED', { status: 'ok' })
    else if (status.acledConfigured === null)
      ctx.statusPanel?.updateApi('ACLED', { status: 'warning' })
    ctx.statusPanel?.updateApi('GDELT Doc', { status: 'ok' })
    if (protestData.sources.gdelt > 0)
      dataFreshness.recordUpdate('gdelt_doc', protestData.sources.gdelt)
    return
  }
  try {
    const protestData = await fetchProtestEvents()
    ctx.intelligenceCache.protests = protestData
    ctx.map?.setProtests(protestData.events)
    ctx.map?.setLayerReady('protests', protestData.events.length > 0)
    ingestProtests(protestData.events)
    ingestProtestsForCII(protestData.events)
    signalAggregator.ingestProtests(protestData.events)
    const protestCount = protestData.sources.acled + protestData.sources.gdelt
    if (protestCount > 0) dataFreshness.recordUpdate('acled', protestCount)
    if (protestData.sources.gdelt > 0)
      dataFreshness.recordUpdate('gdelt', protestData.sources.gdelt)
    if (protestData.sources.gdelt > 0)
      dataFreshness.recordUpdate('gdelt_doc', protestData.sources.gdelt)
    ;(ctx.panels['cii'] as CIIPanel)?.refresh()
    const status = getProtestStatus()
    ctx.statusPanel?.updateFeed('Protests', {
      status: 'ok',
      itemCount: protestData.events.length,
      errorMessage:
        status.acledConfigured === false ? 'ACLED not configured - using GDELT only' : undefined,
    })
    if (status.acledConfigured === true) ctx.statusPanel?.updateApi('ACLED', { status: 'ok' })
    else if (status.acledConfigured === null)
      ctx.statusPanel?.updateApi('ACLED', { status: 'warning' })
    ctx.statusPanel?.updateApi('GDELT Doc', { status: 'ok' })
  } catch (error) {
    ctx.map?.setLayerReady('protests', false)
    ctx.statusPanel?.updateFeed('Protests', { status: 'error', errorMessage: String(error) })
    ctx.statusPanel?.updateApi('ACLED', { status: 'error' })
    ctx.statusPanel?.updateApi('GDELT Doc', { status: 'error' })
    dataFreshness.recordError('gdelt_doc', String(error))
  }
}

export async function loadFlightDelays(ctx: AppContext): Promise<void> {
  try {
    const delays = await fetchFlightDelays()
    ctx.map?.setFlightDelays(delays)
    ctx.map?.setLayerReady('flights', delays.length > 0)
    ctx.intelligenceCache.flightDelays = delays
    const severe = delays.filter(
      (d) => d.severity === 'major' || d.severity === 'severe' || d.delayType === 'closure',
    )
    if (severe.length > 0) {
      const { ingestAviationForCII } = await import('@/services/country-instability')
      ingestAviationForCII(severe)
    }
    ctx.statusPanel?.updateFeed('Flights', { status: 'ok', itemCount: delays.length })
    ctx.statusPanel?.updateApi('FAA', { status: 'ok' })
  } catch (error) {
    ctx.map?.setLayerReady('flights', false)
    ctx.statusPanel?.updateFeed('Flights', { status: 'error', errorMessage: String(error) })
    ctx.statusPanel?.updateApi('FAA', { status: 'error' })
  }
}

export async function loadMilitary(
  ctx: AppContext,
  shouldShowNotifications: () => boolean,
  renderCriticalBanner: (postures: TheaterPostureSummary[]) => void,
): Promise<void> {
  if (ctx.intelligenceCache.military) {
    const { flights, flightClusters, vessels, vesselClusters } = ctx.intelligenceCache.military
    ctx.map?.setMilitaryFlights(flights, flightClusters)
    ctx.map?.setMilitaryVessels(vessels, vesselClusters)
    ctx.map?.updateMilitaryForEscalation(flights, vessels)
    loadCachedPosturesForBanner(ctx, renderCriticalBanner)
    const insightsPanel = ctx.panels['insights'] as InsightsPanel | undefined
    insightsPanel?.setMilitaryFlights(flights)
    const hasData = flights.length > 0 || vessels.length > 0
    ctx.map?.setLayerReady('military', hasData)
    const militaryCount = flights.length + vessels.length
    ctx.statusPanel?.updateFeed('Military', {
      status: militaryCount > 0 ? 'ok' : 'warning',
      itemCount: militaryCount,
      errorMessage: militaryCount === 0 ? 'No military activity in view' : undefined,
    })
    ctx.statusPanel?.updateApi('OpenSky', { status: 'ok' })
    return
  }
  try {
    if (isMilitaryVesselTrackingConfigured()) initMilitaryVesselStream()
    const [flightData, vesselData] = await Promise.all([
      fetchMilitaryFlights(),
      fetchMilitaryVessels(),
    ])
    ctx.intelligenceCache.military = {
      flights: flightData.flights,
      flightClusters: flightData.clusters,
      vessels: vesselData.vessels,
      vesselClusters: vesselData.clusters,
    }
    fetchUSNIFleetReport()
      .then((report) => {
        if (report) ctx.intelligenceCache.usniFleet = report
      })
      .catch(() => {})
    ctx.map?.setMilitaryFlights(flightData.flights, flightData.clusters)
    ctx.map?.setMilitaryVessels(vesselData.vessels, vesselData.clusters)
    ingestFlights(flightData.flights)
    ingestVessels(vesselData.vessels)
    ingestMilitaryForCII(flightData.flights, vesselData.vessels)
    signalAggregator.ingestFlights(flightData.flights)
    signalAggregator.ingestVessels(vesselData.vessels)
    updateAndCheck([
      { type: 'military_flights', region: 'global', count: flightData.flights.length },
      { type: 'vessels', region: 'global', count: vesselData.vessels.length },
    ])
      .then((anomalies) => {
        if (anomalies.length > 0) {
          signalAggregator.ingestTemporalAnomalies(anomalies)
          ingestTemporalAnomaliesForCII(anomalies)
          ;(ctx.panels['cii'] as CIIPanel)?.refresh()
        }
      })
      .catch(() => {})
    ctx.map?.updateMilitaryForEscalation(flightData.flights, vesselData.vessels)
    ;(ctx.panels['cii'] as CIIPanel)?.refresh()
    if (!isInLearningMode()) {
      const surgeAlerts = analyzeFlightsForSurge(flightData.flights)
      if (surgeAlerts.length > 0) {
        const surgeSignals = surgeAlerts.map(surgeAlertToSignal)
        addToSignalHistory(surgeSignals)
        if (shouldShowNotifications()) ctx.signalModal?.show(surgeSignals)
      }
      const foreignAlerts = detectForeignMilitaryPresence(flightData.flights)
      if (foreignAlerts.length > 0) {
        const foreignSignals = foreignAlerts.map(foreignPresenceToSignal)
        addToSignalHistory(foreignSignals)
        if (shouldShowNotifications()) ctx.signalModal?.show(foreignSignals)
      }
    }
    loadCachedPosturesForBanner(ctx, renderCriticalBanner)
    const insightsPanel = ctx.panels['insights'] as InsightsPanel | undefined
    insightsPanel?.setMilitaryFlights(flightData.flights)
    const hasData = flightData.flights.length > 0 || vesselData.vessels.length > 0
    ctx.map?.setLayerReady('military', hasData)
    const militaryCount = flightData.flights.length + vesselData.vessels.length
    ctx.statusPanel?.updateFeed('Military', {
      status: militaryCount > 0 ? 'ok' : 'warning',
      itemCount: militaryCount,
      errorMessage: militaryCount === 0 ? 'No military activity in view' : undefined,
    })
    ctx.statusPanel?.updateApi('OpenSky', { status: 'ok' })
    dataFreshness.recordUpdate('opensky', flightData.flights.length)
  } catch (error) {
    ctx.map?.setLayerReady('military', false)
    ctx.statusPanel?.updateFeed('Military', { status: 'error', errorMessage: String(error) })
    ctx.statusPanel?.updateApi('OpenSky', { status: 'error' })
    dataFreshness.recordError('opensky', String(error))
  }
}

async function loadCachedPosturesForBanner(
  ctx: AppContext,
  renderCriticalBanner: (postures: TheaterPostureSummary[]) => void,
): Promise<void> {
  try {
    const data = await fetchCachedTheaterPosture()
    if (data && data.postures.length > 0) {
      renderCriticalBanner(data.postures)
      const posturePanel = ctx.panels['strategic-posture'] as StrategicPosturePanel | undefined
      posturePanel?.updatePostures(data)
    }
  } catch (error) {
    console.warn('[App] Failed to load cached postures for banner:', error)
  }
}

export async function loadFirmsData(ctx: AppContext): Promise<void> {
  try {
    const fireResult = await fetchAllFires(1)
    if (fireResult.skipped) {
      ctx.panels['satellite-fires']?.showConfigError(
        'NASA_FIRMS_API_KEY not configured — add in Settings',
      )
      ctx.statusPanel?.updateApi('FIRMS', { status: 'error' })
      return
    }
    const { regions, totalCount } = fireResult
    if (totalCount > 0) {
      const flat = flattenFires(regions)
      const stats = computeRegionStats(regions)
      const satelliteFires = flat.map((f) => ({
        lat: f.location?.latitude ?? 0,
        lon: f.location?.longitude ?? 0,
        brightness: f.brightness,
        frp: f.frp,
        region: f.region,
        acq_date: new Date(f.detectedAt).toISOString().slice(0, 10),
      }))
      signalAggregator.ingestSatelliteFires(satelliteFires)
      ingestSatelliteFiresForCII(satelliteFires)
      ;(ctx.panels['cii'] as CIIPanel)?.refresh()
      ctx.map?.setFires(toMapFires(flat))
      ;(ctx.panels['satellite-fires'] as SatelliteFiresPanel)?.update(stats, totalCount)
      dataFreshness.recordUpdate('firms', totalCount)
      updateAndCheck([{ type: 'satellite_fires', region: 'global', count: totalCount }])
        .then((anomalies) => {
          if (anomalies.length > 0) {
            signalAggregator.ingestTemporalAnomalies(anomalies)
            ingestTemporalAnomaliesForCII(anomalies)
            ;(ctx.panels['cii'] as CIIPanel)?.refresh()
          }
        })
        .catch(() => {})
    } else {
      ingestSatelliteFiresForCII([])
      ;(ctx.panels['cii'] as CIIPanel)?.refresh()
      ;(ctx.panels['satellite-fires'] as SatelliteFiresPanel)?.update([], 0)
    }
    ctx.statusPanel?.updateApi('FIRMS', { status: 'ok' })
  } catch (e) {
    console.warn('[App] FIRMS load failed:', e)
    ;(ctx.panels['satellite-fires'] as SatelliteFiresPanel)?.update([], 0)
    ctx.statusPanel?.updateApi('FIRMS', { status: 'error' })
    dataFreshness.recordError('firms', String(e))
  }
}

export async function loadPizzInt(ctx: AppContext): Promise<void> {
  try {
    const [status, tensions] = await Promise.all([fetchPizzIntStatus(), fetchGdeltTensions()])
    if (status.locationsMonitored === 0) {
      ctx.pizzintIndicator?.hide()
      ctx.statusPanel?.updateApi('PizzINT', { status: 'error' })
      dataFreshness.recordError('pizzint', 'No monitored locations returned')
      return
    }
    ctx.pizzintIndicator?.show()
    ctx.pizzintIndicator?.updateStatus(status)
    ctx.pizzintIndicator?.updateTensions(tensions)
    ctx.statusPanel?.updateApi('PizzINT', { status: 'ok' })
    dataFreshness.recordUpdate('pizzint', Math.max(status.locationsMonitored, tensions.length))
  } catch (error) {
    console.error('[App] PizzINT load failed:', error)
    ctx.pizzintIndicator?.hide()
    ctx.statusPanel?.updateApi('PizzINT', { status: 'error' })
    dataFreshness.recordError('pizzint', String(error))
  }
}

export function syncDataFreshnessWithLayers(ctx: AppContext): void {
  for (const [layer, sourceIds] of Object.entries(LAYER_TO_SOURCE)) {
    const enabled = ctx.mapLayers[layer as keyof MapLayers] ?? false
    for (const sourceId of sourceIds) {
      dataFreshness.setEnabled(sourceId as DataSourceId, enabled)
    }
  }
  if (!isAisConfigured()) dataFreshness.setEnabled('ais', false)
  if (isOutagesConfigured() === false) dataFreshness.setEnabled('outages', false)
}
