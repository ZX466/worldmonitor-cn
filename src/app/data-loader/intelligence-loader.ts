import type { AppContext } from '@/app/app-context'
import {
  fetchInternetOutages,
  fetchProtestEvents,
  getProtestStatus,
  fetchConflictEvents,
  fetchUcdpClassifications,
  fetchHapiSummary,
  fetchMilitaryFlights,
  fetchMilitaryVessels,
  fetchUSNIFleetReport,
  isMilitaryVesselTrackingConfigured,
  initMilitaryVesselStream,
  addToSignalHistory,
} from '@/services'
import { dataFreshness } from '@/services/data-freshness'
import { signalAggregator } from '@/services/signal-aggregator'
import { updateAndCheck } from '@/services/temporal-baseline'
import {
  ingestProtestsForCII,
  ingestMilitaryForCII,
  ingestOutagesForCII,
  ingestConflictsForCII,
  ingestUcdpForCII,
  ingestHapiForCII,
  ingestDisplacementForCII,
  ingestClimateForCII,
  ingestGpsJammingForCII,
  ingestAdvisoriesForCII,
  ingestOrefForCII,
  ingestTemporalAnomaliesForCII,
  isInLearningMode,
} from '@/services/country-instability'
import {
  analyzeFlightsForSurge,
  surgeAlertToSignal,
  detectForeignMilitaryPresence,
  foreignPresenceToSignal,
} from '@/services/military-surge'
import { ingestProtests, ingestFlights, ingestVessels } from '@/services/geo-convergence'
import { fetchUcdpEvents, deduplicateAgainstAcled } from '@/services/conflict'
import { fetchUnhcrPopulation } from '@/services/displacement'
import { fetchClimateAnomalies } from '@/services/climate'
import { fetchSecurityAdvisories } from '@/services/security-advisories'
import { fetchTelegramFeed } from '@/services/telegram-intel'
import { fetchOrefAlerts, startOrefPolling, onOrefAlertsUpdate } from '@/services/oref-alerts'
import { dispatchOrefBreakingAlert } from '@/services/breaking-news-alerts'
import { enrichEventsWithExposure } from '@/services/population-exposure'
import { fetchGpsInterference } from '@/services/gps-interference'
import {
  UcdpEventsPanel,
  DisplacementPanel,
  ClimateAnomalyPanel,
  PopulationExposurePanel,
  SecurityAdvisoriesPanel,
  OrefSirensPanel,
  TelegramIntelPanel,
  CIIPanel,
} from '@/components'
import type { SocialUnrestEvent } from '@/types'

export function shouldShowIntelligenceNotifications(ctx: AppContext): boolean {
  return !ctx.isMobile && !!ctx.findingsBadge?.isPopupEnabled()
}

export async function loadSecurityAdvisories(ctx: AppContext): Promise<void> {
  try {
    const result = await fetchSecurityAdvisories()
    if (result.ok) {
      ;(ctx.panels['security-advisories'] as SecurityAdvisoriesPanel)?.setData(result.advisories)
      ctx.intelligenceCache.advisories = result.advisories
      ingestAdvisoriesForCII(result.advisories)
    }
  } catch (error) {
    console.error('[App] Security advisories fetch failed:', error)
  }
}

export async function loadTelegramIntel(ctx: AppContext): Promise<void> {
  try {
    const result = await fetchTelegramFeed()
    ;(ctx.panels['telegram-intel'] as TelegramIntelPanel)?.setData(result)
  } catch (error) {
    console.error('[App] Telegram intel fetch failed:', error)
  }
}

export async function loadIntelligenceSignals(ctx: AppContext): Promise<void> {
  const tasks: Promise<void>[] = []

  // Outages
  tasks.push(
    (async () => {
      try {
        const outages = await fetchInternetOutages()
        ctx.intelligenceCache.outages = outages
        ingestOutagesForCII(outages)
        signalAggregator.ingestOutages(outages)
        dataFreshness.recordUpdate('outages', outages.length)
        if (ctx.mapLayers.outages) {
          ctx.map?.setOutages(outages)
          ctx.map?.setLayerReady('outages', outages.length > 0)
          ctx.statusPanel?.updateFeed('NetBlocks', { status: 'ok', itemCount: outages.length })
        }
      } catch (error) {
        console.error('[Intelligence] Outages fetch failed:', error)
        dataFreshness.recordError('outages', String(error))
      }
    })(),
  )

  // Protests
  const protestsTask = (async (): Promise<SocialUnrestEvent[]> => {
    try {
      const protestData = await fetchProtestEvents()
      ctx.intelligenceCache.protests = protestData
      ingestProtests(protestData.events)
      ingestProtestsForCII(protestData.events)
      signalAggregator.ingestProtests(protestData.events)
      const protestCount = protestData.sources.acled + protestData.sources.gdelt
      if (protestCount > 0) dataFreshness.recordUpdate('acled', protestCount)
      if (protestData.sources.gdelt > 0)
        dataFreshness.recordUpdate('gdelt', protestData.sources.gdelt)
      if (protestData.sources.gdelt > 0)
        dataFreshness.recordUpdate('gdelt_doc', protestData.sources.gdelt)
      if (ctx.mapLayers.protests) {
        ctx.map?.setProtests(protestData.events)
        ctx.map?.setLayerReady('protests', protestData.events.length > 0)
        const status = getProtestStatus()
        ctx.statusPanel?.updateFeed('Protests', {
          status: 'ok',
          itemCount: protestData.events.length,
          errorMessage:
            status.acledConfigured === false
              ? 'ACLED not configured - using GDELT only'
              : undefined,
        })
      }
      return protestData.events
    } catch (error) {
      console.error('[Intelligence] Protests fetch failed:', error)
      dataFreshness.recordError('acled', String(error))
      return []
    }
  })()
  tasks.push(protestsTask.then(() => undefined))

  // Conflicts
  tasks.push(
    (async () => {
      try {
        const conflictData = await fetchConflictEvents()
        ingestConflictsForCII(conflictData.events)
        if (conflictData.count > 0) dataFreshness.recordUpdate('acled_conflict', conflictData.count)
      } catch (error) {
        console.error('[Intelligence] Conflict events fetch failed:', error)
        dataFreshness.recordError('acled_conflict', String(error))
      }
    })(),
  )

  // UCDP
  tasks.push(
    (async () => {
      try {
        const classifications = await fetchUcdpClassifications()
        ingestUcdpForCII(classifications)
        if (classifications.size > 0) dataFreshness.recordUpdate('ucdp', classifications.size)
      } catch (error) {
        console.error('[Intelligence] UCDP fetch failed:', error)
        dataFreshness.recordError('ucdp', String(error))
      }
    })(),
  )

  // HAPI
  tasks.push(
    (async () => {
      try {
        const summaries = await fetchHapiSummary()
        ingestHapiForCII(summaries)
        if (summaries.size > 0) dataFreshness.recordUpdate('hapi', summaries.size)
      } catch (error) {
        console.error('[Intelligence] HAPI fetch failed:', error)
        dataFreshness.recordError('hapi', String(error))
      }
    })(),
  )

  // Military
  tasks.push(
    (async () => {
      try {
        if (isMilitaryVesselTrackingConfigured()) {
          initMilitaryVesselStream()
        }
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
        ingestFlights(flightData.flights)
        ingestVessels(vesselData.vessels)
        ingestMilitaryForCII(flightData.flights, vesselData.vessels)
        signalAggregator.ingestFlights(flightData.flights)
        signalAggregator.ingestVessels(vesselData.vessels)
        dataFreshness.recordUpdate('opensky', flightData.flights.length)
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
        if (ctx.mapLayers.military) {
          ctx.map?.setMilitaryFlights(flightData.flights, flightData.clusters)
          ctx.map?.setMilitaryVessels(vesselData.vessels, vesselData.clusters)
          ctx.map?.updateMilitaryForEscalation(flightData.flights, vesselData.vessels)
          const militaryCount = flightData.flights.length + vesselData.vessels.length
          ctx.statusPanel?.updateFeed('Military', {
            status: militaryCount > 0 ? 'ok' : 'warning',
            itemCount: militaryCount,
          })
        }
        if (!isInLearningMode()) {
          const surgeAlerts = analyzeFlightsForSurge(flightData.flights)
          if (surgeAlerts.length > 0) {
            const surgeSignals = surgeAlerts.map(surgeAlertToSignal)
            addToSignalHistory(surgeSignals)
            if (shouldShowIntelligenceNotifications(ctx)) ctx.signalModal?.show(surgeSignals)
          }
          const foreignAlerts = detectForeignMilitaryPresence(flightData.flights)
          if (foreignAlerts.length > 0) {
            const foreignSignals = foreignAlerts.map(foreignPresenceToSignal)
            addToSignalHistory(foreignSignals)
            if (shouldShowIntelligenceNotifications(ctx)) ctx.signalModal?.show(foreignSignals)
          }
        }
      } catch (error) {
        console.error('[Intelligence] Military fetch failed:', error)
        dataFreshness.recordError('opensky', String(error))
      }
    })(),
  )

  // UCDP Events
  tasks.push(
    (async () => {
      try {
        const protestEvents = await protestsTask
        let result = await fetchUcdpEvents()
        for (let attempt = 1; attempt < 3 && !result.success; attempt++) {
          await new Promise((r) => setTimeout(r, 15_000))
          result = await fetchUcdpEvents()
        }
        if (!result.success) {
          dataFreshness.recordError(
            'ucdp_events',
            'UCDP events unavailable (retaining prior event state)',
          )
          return
        }
        const acledEvents = protestEvents.map((e) => ({
          latitude: e.lat,
          longitude: e.lon,
          event_date: e.time.toISOString(),
          fatalities: e.fatalities ?? 0,
        }))
        const events = deduplicateAgainstAcled(result.data, acledEvents)
        ;(ctx.panels['ucdp-events'] as UcdpEventsPanel)?.setEvents(events)
        if (ctx.mapLayers.ucdpEvents) ctx.map?.setUcdpEvents(events)
        if (events.length > 0) dataFreshness.recordUpdate('ucdp_events', events.length)
      } catch (error) {
        console.error('[Intelligence] UCDP events fetch failed:', error)
        dataFreshness.recordError('ucdp_events', String(error))
      }
    })(),
  )

  // Displacement
  tasks.push(
    (async () => {
      try {
        const unhcrResult = await fetchUnhcrPopulation()
        if (!unhcrResult.ok) {
          dataFreshness.recordError(
            'unhcr',
            'UNHCR displacement unavailable (retaining prior displacement state)',
          )
          return
        }
        const data = unhcrResult.data
        ;(ctx.panels['displacement'] as DisplacementPanel)?.setData(data)
        ingestDisplacementForCII(data.countries)
        if (ctx.mapLayers.displacement && data.topFlows)
          ctx.map?.setDisplacementFlows(data.topFlows)
        if (data.countries.length > 0) dataFreshness.recordUpdate('unhcr', data.countries.length)
      } catch (error) {
        console.error('[Intelligence] UNHCR displacement fetch failed:', error)
        dataFreshness.recordError('unhcr', String(error))
      }
    })(),
  )

  // Climate
  tasks.push(
    (async () => {
      try {
        const climateResult = await fetchClimateAnomalies()
        if (!climateResult.ok) {
          dataFreshness.recordError(
            'climate',
            'Climate anomalies unavailable (retaining prior climate state)',
          )
          return
        }
        const anomalies = climateResult.anomalies
        ;(ctx.panels['climate'] as ClimateAnomalyPanel)?.setAnomalies(anomalies)
        ingestClimateForCII(anomalies)
        if (ctx.mapLayers.climate) ctx.map?.setClimateAnomalies(anomalies)
        if (anomalies.length > 0) dataFreshness.recordUpdate('climate', anomalies.length)
      } catch (error) {
        console.error('[Intelligence] Climate anomalies fetch failed:', error)
        dataFreshness.recordError('climate', String(error))
      }
    })(),
  )

  // Security advisories
  tasks.push(
    (async () => {
      try {
        const result = await fetchSecurityAdvisories()
        if (result.ok) {
          ;(ctx.panels['security-advisories'] as SecurityAdvisoriesPanel)?.setData(
            result.advisories,
          )
          ctx.intelligenceCache.advisories = result.advisories
          ingestAdvisoriesForCII(result.advisories)
        }
      } catch (error) {
        console.error('[App] Security advisories fetch failed:', error)
      }
    })(),
  )

  // Telegram Intel
  tasks.push(
    (async () => {
      try {
        const result = await fetchTelegramFeed()
        ;(ctx.panels['telegram-intel'] as TelegramIntelPanel)?.setData(result)
      } catch (error) {
        console.error('[App] Telegram intel fetch failed:', error)
      }
    })(),
  )

  // OREF sirens
  tasks.push(
    (async () => {
      try {
        const data = await fetchOrefAlerts()
        ;(ctx.panels['oref-sirens'] as OrefSirensPanel)?.setData(data)
        const alertCount = data.alerts?.length ?? 0
        const historyCount24h = data.historyCount24h ?? 0
        ingestOrefForCII(alertCount, historyCount24h)
        ctx.intelligenceCache.orefAlerts = { alertCount, historyCount24h }
        if (data.alerts?.length) dispatchOrefBreakingAlert(data.alerts)
        onOrefAlertsUpdate((update) => {
          ;(ctx.panels['oref-sirens'] as OrefSirensPanel)?.setData(update)
          const updAlerts = update.alerts?.length ?? 0
          const updHistory = update.historyCount24h ?? 0
          ingestOrefForCII(updAlerts, updHistory)
          ctx.intelligenceCache.orefAlerts = { alertCount: updAlerts, historyCount24h: updHistory }
          if (update.alerts?.length) dispatchOrefBreakingAlert(update.alerts)
        })
        startOrefPolling()
      } catch (error) {
        console.error('[Intelligence] OREF alerts fetch failed:', error)
      }
    })(),
  )

  // GPS/GNSS jamming
  tasks.push(
    (async () => {
      try {
        const data = await fetchGpsInterference()
        if (!data) {
          ingestGpsJammingForCII([])
          ctx.map?.setLayerReady('gpsJamming', false)
          return
        }
        ingestGpsJammingForCII(data.hexes)
        if (ctx.mapLayers.gpsJamming) {
          ctx.map?.setGpsJamming(data.hexes)
          ctx.map?.setLayerReady('gpsJamming', data.hexes.length > 0)
        }
        ctx.statusPanel?.updateFeed('GPS Jam', { status: 'ok', itemCount: data.hexes.length })
        dataFreshness.recordUpdate('gpsjam', data.hexes.length)
      } catch (error) {
        ctx.map?.setLayerReady('gpsJamming', false)
        ctx.statusPanel?.updateFeed('GPS Jam', { status: 'error' })
        dataFreshness.recordError('gpsjam', String(error))
      }
    })(),
  )

  await Promise.allSettled(tasks)

  // Population exposure
  try {
    const ucdpEvts = (ctx.panels['ucdp-events'] as UcdpEventsPanel)?.getEvents?.() || []
    const events = [
      ...(ctx.intelligenceCache.protests?.events || []).slice(0, 10).map((e) => ({
        id: e.id,
        lat: e.lat,
        lon: e.lon,
        type: 'conflict' as const,
        name: e.title || 'Protest',
      })),
      ...ucdpEvts.slice(0, 10).map((e) => ({
        id: e.id,
        lat: e.latitude,
        lon: e.longitude,
        type: e.type_of_violence as string,
        name: `${e.side_a} vs ${e.side_b}`,
      })),
    ]
    if (events.length > 0) {
      const exposures = await enrichEventsWithExposure(events)
      ;(ctx.panels['population-exposure'] as PopulationExposurePanel)?.setExposures(exposures)
      if (exposures.length > 0) dataFreshness.recordUpdate('worldpop', exposures.length)
    } else {
      ;(ctx.panels['population-exposure'] as PopulationExposurePanel)?.setExposures([])
    }
  } catch (error) {
    console.error('[Intelligence] Population exposure fetch failed:', error)
    dataFreshness.recordError('worldpop', String(error))
  }

  ;(ctx.panels['cii'] as CIIPanel)?.refresh()
  console.log('[Intelligence] All signals loaded for CII calculation')
}
