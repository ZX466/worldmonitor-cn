export type ProtestSeverity = 'low' | 'medium' | 'high'
export type ProtestSource = 'acled' | 'gdelt' | 'rss'
export type ProtestEventType = 'protest' | 'riot' | 'strike' | 'demonstration' | 'civil_unrest'

export interface SocialUnrestEvent {
  id: string
  title: string
  summary?: string
  eventType: ProtestEventType
  city?: string
  country: string
  region?: string
  lat: number
  lon: number
  time: Date
  severity: ProtestSeverity
  fatalities?: number
  sources: string[]
  sourceType: ProtestSource
  tags?: string[]
  actors?: string[]
  relatedHotspots?: string[]
  confidence: 'high' | 'medium' | 'low'
  validated: boolean
  imageUrl?: string
  sentiment?: 'angry' | 'peaceful' | 'mixed'
}

export interface ProtestCluster {
  id: string
  country: string
  region?: string
  eventCount: number
  events: SocialUnrestEvent[]
  severity: ProtestSeverity
  startDate: Date
  endDate: Date
  primaryCause?: string
}

export interface MonitoredAirport {
  iata: string
  icao: string
  name: string
  city: string
  country: string
  lat: number
  lon: number
  region: 'americas' | 'europe' | 'apac' | 'mena' | 'africa'
}
