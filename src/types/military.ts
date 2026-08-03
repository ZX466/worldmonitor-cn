export type MilitaryBaseType =
  | 'us-nato'
  | 'china'
  | 'russia'
  | 'uk'
  | 'france'
  | 'india'
  | 'italy'
  | 'uae'
  | 'turkey'
  | 'japan'
  | 'other'

export interface MilitaryBase {
  id: string
  name: string
  lat: number
  lon: number
  type: MilitaryBaseType
  description?: string
  country?: string
  arm?: string
  status?: 'active' | 'planned' | 'controversial' | 'closed'
  source?: string
}

export interface MilitaryBaseEnriched extends MilitaryBase {
  kind?: string
  tier?: number
  catAirforce?: boolean
  catNaval?: boolean
  catNuclear?: boolean
  catSpace?: boolean
  catTraining?: boolean
}

export type MilitaryAircraftType =
  | 'fighter'
  | 'bomber'
  | 'transport'
  | 'tanker'
  | 'awacs'
  | 'reconnaissance'
  | 'helicopter'
  | 'drone'
  | 'patrol'
  | 'special_ops'
  | 'vip'
  | 'unknown'

export type MilitaryOperator =
  | 'usaf'
  | 'usn'
  | 'usmc'
  | 'usa'
  | 'raf'
  | 'rn'
  | 'faf'
  | 'gaf'
  | 'plaaf'
  | 'plan'
  | 'vks'
  | 'iaf'
  | 'nato'
  | 'other'

export interface MilitaryFlight {
  id: string
  callsign: string
  hexCode: string
  registration?: string
  aircraftType: MilitaryAircraftType
  aircraftModel?: string
  operator: MilitaryOperator
  operatorCountry: string
  lat: number
  lon: number
  altitude: number
  heading: number
  speed: number
  verticalRate?: number
  onGround: boolean
  squawk?: string
  origin?: string
  destination?: string
  lastSeen: Date
  firstSeen?: Date
  track?: [number, number][]
  confidence: 'high' | 'medium' | 'low'
  isInteresting?: boolean
  note?: string
  enriched?: {
    manufacturer?: string
    owner?: string
    operatorName?: string
    typeCode?: string
    builtYear?: string
    confirmedMilitary?: boolean
    militaryBranch?: string
  }
}

export interface MilitaryFlightCluster {
  id: string
  name: string
  lat: number
  lon: number
  flightCount: number
  flights: MilitaryFlight[]
  dominantOperator?: MilitaryOperator
  activityType?: 'exercise' | 'patrol' | 'transport' | 'unknown'
}

export type MilitaryVesselType =
  | 'carrier'
  | 'destroyer'
  | 'frigate'
  | 'submarine'
  | 'amphibious'
  | 'patrol'
  | 'auxiliary'
  | 'research'
  | 'icebreaker'
  | 'special'
  | 'unknown'

export interface MilitaryVessel {
  id: string
  mmsi: string
  name: string
  vesselType: MilitaryVesselType
  aisShipType?: string
  hullNumber?: string
  operator: MilitaryOperator | 'other'
  operatorCountry: string
  lat: number
  lon: number
  heading: number
  speed: number
  course?: number
  destination?: string
  lastAisUpdate: Date
  aisGapMinutes?: number
  isDark?: boolean
  nearChokepoint?: string
  nearBase?: string
  track?: [number, number][]
  confidence: 'high' | 'medium' | 'low'
  isInteresting?: boolean
  note?: string
  usniRegion?: string
  usniDeploymentStatus?: USNIDeploymentStatus
  usniStrikeGroup?: string
  usniActivityDescription?: string
  usniArticleUrl?: string
  usniArticleDate?: string
  usniSource?: boolean
}

export type USNIDeploymentStatus = 'deployed' | 'underway' | 'in-port' | 'unknown'

export interface USNIVesselEntry {
  name: string
  hullNumber: string
  vesselType: MilitaryVesselType
  region: string
  regionLat: number
  regionLon: number
  deploymentStatus: USNIDeploymentStatus
  homePort?: string
  strikeGroup?: string
  activityDescription?: string
  usniArticleUrl: string
  usniArticleDate: string
}

export interface USNIStrikeGroup {
  name: string
  carrier?: string
  airWing?: string
  destroyerSquadron?: string
  escorts: string[]
}

export interface USNIFleetReport {
  articleUrl: string
  articleDate: string
  articleTitle: string
  battleForceSummary?: {
    totalShips: number
    deployed: number
    underway: number
  }
  vessels: USNIVesselEntry[]
  strikeGroups: USNIStrikeGroup[]
  regions: string[]
  parsingWarnings: string[]
  timestamp: string
}

export interface MilitaryVesselCluster {
  id: string
  name: string
  lat: number
  lon: number
  vesselCount: number
  vessels: MilitaryVessel[]
  region?: string
  activityType?: 'exercise' | 'deployment' | 'transit' | 'unknown'
}

export interface MilitaryActivitySummary {
  flights: MilitaryFlight[]
  vessels: MilitaryVessel[]
  flightClusters: MilitaryFlightCluster[]
  vesselClusters: MilitaryVesselCluster[]
  activeOperations: number
  lastUpdate: Date
}
