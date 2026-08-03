export interface ConflictZone {
  id: string
  name: string
  coords: [number, number][]
  center: [number, number]
  intensity?: 'high' | 'medium' | 'low'
  parties?: string[]
  casualties?: string
  displaced?: string
  keywords?: string[]
  startDate?: string
  location?: string
  description?: string
  keyDevelopments?: string[]
}

// UCDP Georeferenced Events
export type UcdpEventType = 'state-based' | 'non-state' | 'one-sided'

export interface UcdpGeoEvent {
  id: string
  date_start: string
  date_end: string
  latitude: number
  longitude: number
  country: string
  side_a: string
  side_b: string
  deaths_best: number
  deaths_low: number
  deaths_high: number
  type_of_violence: UcdpEventType
  source_original: string
}

// WorldPop Population Exposure
export interface CountryPopulation {
  code: string
  name: string
  population: number
  densityPerKm2: number
}

export interface PopulationExposure {
  eventId: string
  eventName: string
  eventType: string
  lat: number
  lon: number
  exposedPopulation: number
  exposureRadiusKm: number
}

// Maritime AIS
export type AisDisruptionType = 'gap_spike' | 'chokepoint_congestion'

export interface AisDisruptionEvent {
  id: string
  name: string
  type: AisDisruptionType
  lat: number
  lon: number
  severity: 'low' | 'elevated' | 'high'
  changePct: number
  windowHours: number
  darkShips?: number
  vesselCount?: number
  region?: string
  description: string
}

export interface AisDensityZone {
  id: string
  name: string
  lat: number
  lon: number
  intensity: number
  deltaPct: number
  shipsPerDay?: number
  note?: string
}
