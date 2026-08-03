import type { NewsItem } from './news'
import type { SocialUnrestEvent } from './social'
import type { AIDataCenter } from './infrastructure'

export interface Monitor {
  id: string
  keywords: string[]
  color: string
  name?: string
  lat?: number
  lon?: number
}

export interface PanelConfig {
  name: string
  enabled: boolean
  priority?: number
}

export interface MapLayers {
  conflicts: boolean
  bases: boolean
  cables: boolean
  pipelines: boolean
  hotspots: boolean
  ais: boolean
  nuclear: boolean
  irradiators: boolean
  sanctions: boolean
  weather: boolean
  economic: boolean
  waterways: boolean
  outages: boolean
  cyberThreats: boolean
  datacenters: boolean
  protests: boolean
  flights: boolean
  military: boolean
  natural: boolean
  spaceports: boolean
  minerals: boolean
  fires: boolean
  ucdpEvents: boolean
  displacement: boolean
  climate: boolean
  startupHubs: boolean
  cloudRegions: boolean
  accelerators: boolean
  techHQs: boolean
  techEvents: boolean
  stockExchanges: boolean
  financialCenters: boolean
  centralBanks: boolean
  commodityHubs: boolean
  gulfInvestments: boolean
  positiveEvents: boolean
  kindness: boolean
  happiness: boolean
  speciesRecovery: boolean
  renewableInstallations: boolean
  tradeRoutes: boolean
  iranAttacks: boolean
  gpsJamming: boolean
  dayNight: boolean
}

export interface AppState {
  currentView: 'global' | 'us'
  mapZoom: number
  mapPan: { x: number; y: number }
  mapLayers: MapLayers
  panels: Record<string, PanelConfig>
  monitors: Monitor[]
  allNews: NewsItem[]
  isLoading: boolean
}

export interface MapProtestCluster {
  id: string
  _clusterId?: number
  lat: number
  lon: number
  count: number
  items: SocialUnrestEvent[]
  country: string
  maxSeverity: 'low' | 'medium' | 'high'
  hasRiot: boolean
  latestRiotEventTimeMs?: number
  totalFatalities: number
  riotCount?: number
  highSeverityCount?: number
  verifiedCount?: number
  sampled?: boolean
}

export interface MapTechHQCluster {
  id: string
  _clusterId?: number
  lat: number
  lon: number
  count: number
  items: import('@/config/tech-geo').TechHQ[]
  city: string
  country: string
  primaryType: 'faang' | 'unicorn' | 'public'
  faangCount?: number
  unicornCount?: number
  publicCount?: number
  sampled?: boolean
}

export interface MapTechEventCluster {
  id: string
  _clusterId?: number
  lat: number
  lon: number
  count: number
  items: Array<{
    id: string
    title: string
    location: string
    lat: number
    lng: number
    country: string
    startDate: string
    endDate: string
    url: string | null
    daysUntil: number
  }>
  location: string
  country: string
  soonestDaysUntil: number
  soonCount?: number
  sampled?: boolean
}

export interface MapDatacenterCluster {
  id: string
  _clusterId?: number
  lat: number
  lon: number
  count: number
  items: AIDataCenter[]
  region: string
  country: string
  totalChips: number
  totalPowerMW: number
  majorityExisting: boolean
  existingCount?: number
  plannedCount?: number
  sampled?: boolean
}
