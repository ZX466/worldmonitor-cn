export type AssetType = 'pipeline' | 'cable' | 'datacenter' | 'base' | 'nuclear'

export interface RelatedAsset {
  id: string
  name: string
  type: AssetType
  distanceKm: number
}

export interface RelatedAssetContext {
  origin: { label: string; lat: number; lon: number }
  types: AssetType[]
  assets: RelatedAsset[]
}

export type EscalationTrend = 'escalating' | 'stable' | 'de-escalating'

export interface DynamicEscalationScore {
  hotspotId: string
  staticBaseline: number
  dynamicScore: number
  combinedScore: number
  trend: EscalationTrend
  components: {
    newsActivity: number
    ciiContribution: number
    geoConvergence: number
    militaryActivity: number
  }
  history: Array<{ timestamp: number; score: number }>
  lastUpdated: Date
}

export interface HistoricalContext {
  lastMajorEvent?: string
  lastMajorEventDate?: string
  precedentCount?: number
  precedentDescription?: string
  cyclicalRisk?: string
}

export interface Hotspot {
  id: string
  name: string
  lat: number
  lon: number
  keywords: string[]
  subtext?: string
  location?: string // Human-readable location (e.g., "Sahel Region, West Africa")
  agencies?: string[]
  level?: 'low' | 'elevated' | 'high'
  description?: string
  status?: string
  // Escalation indicators (Quick Win #2)
  escalationScore?: 1 | 2 | 3 | 4 | 5
  escalationTrend?: EscalationTrend
  escalationIndicators?: string[]
  // Historical context (Quick Win #4)
  history?: HistoricalContext
  whyItMatters?: string
}

export interface StrategicWaterway {
  id: string
  name: string
  lat: number
  lon: number
  description?: string
}
