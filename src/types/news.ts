export interface DeductContextDetail {
  query?: string
  geoContext: string
  autoSubmit?: boolean
}

export type PropagandaRisk = 'low' | 'medium' | 'high'

export interface Feed {
  name: string
  url: string | Record<string, string>
  type?: string
  region?: string
  propagandaRisk?: PropagandaRisk
  stateAffiliated?: string // e.g., "Russia", "China", "Iran"
  lang?: string // ISO 2-letter code for filtering
}

export type { ThreatClassification, ThreatLevel, EventCategory } from '@/services/threat-classifier'

export interface NewsItem {
  source: string
  title: string
  link: string
  pubDate: Date
  isAlert: boolean
  monitorColor?: string
  tier?: number
  threat?: import('@/services/threat-classifier').ThreatClassification
  lat?: number
  lon?: number
  locationName?: string
  lang?: string
  // Happy variant: positive content category
  happyCategory?: import('@/services/positive-classifier').HappyContentCategory
  // Image URL extracted from RSS media/enclosure tags
  imageUrl?: string
}

export type VelocityLevel = 'normal' | 'elevated' | 'spike'
export type SentimentType = 'negative' | 'neutral' | 'positive'
export type DeviationLevel = 'normal' | 'elevated' | 'spike' | 'quiet'

export interface VelocityMetrics {
  sourcesPerHour: number
  level: VelocityLevel
  trend: 'rising' | 'stable' | 'falling'
  sentiment: SentimentType
  sentimentScore: number
}

export interface ClusteredEvent {
  id: string
  primaryTitle: string
  primarySource: string
  primaryLink: string
  sourceCount: number
  topSources: Array<{ name: string; tier: number; url: string }>
  allItems: NewsItem[]
  firstSeen: Date
  lastUpdated: Date
  isAlert: boolean
  monitorColor?: string
  velocity?: VelocityMetrics
  threat?: import('@/services/threat-classifier').ThreatClassification
  lat?: number
  lon?: number
  lang?: string
}

export type FeedCategory = 'politics' | 'tech' | 'finance' | 'gov' | 'intel'
