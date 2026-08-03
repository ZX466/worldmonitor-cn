export interface CableLandingPoint {
  country: string
  countryName: string
  city?: string
  lat: number
  lon: number
}

export interface CountryCapacity {
  country: string
  capacityShare: number
  isRedundant: boolean
}

export interface UnderseaCable {
  id: string
  name: string
  points: [number, number][]
  major?: boolean
  landingPoints?: CableLandingPoint[]
  countriesServed?: CountryCapacity[]
  capacityTbps?: number
  rfsYear?: number
  owners?: string[]
}

export type CableAdvisorySeverity = 'fault' | 'degraded'

export interface CableAdvisory {
  id: string
  cableId: string
  title: string
  severity: CableAdvisorySeverity
  description: string
  reported: Date
  lat: number
  lon: number
  impact: string
  repairEta?: string
}

export type RepairShipStatus = 'enroute' | 'on-station'

export interface RepairShip {
  id: string
  name: string
  cableId: string
  status: RepairShipStatus
  lat: number
  lon: number
  eta: string
  operator?: string
  note?: string
}

export type CableHealthStatus = 'ok' | 'degraded' | 'fault' | 'unknown'

export interface CableHealthEvidence {
  source: string
  summary: string
  ts: string
}

export interface CableHealthRecord {
  status: CableHealthStatus
  score: number
  confidence: number
  lastUpdated: string
  evidence: CableHealthEvidence[]
}

export interface CableHealthResponse {
  generatedAt: string
  cables: Record<string, CableHealthRecord>
}

export interface ShippingChokepoint {
  id: string
  name: string
  lat: number
  lon: number
  desc: string
}

export type NuclearFacilityType =
  | 'plant'
  | 'enrichment'
  | 'reprocessing'
  | 'weapons'
  | 'ssbn'
  | 'test-site'
  | 'icbm'
  | 'research'

export interface NuclearFacility {
  id: string
  name: string
  lat: number
  lon: number
  type: NuclearFacilityType
  status: 'active' | 'contested' | 'inactive' | 'decommissioned' | 'construction'
  operator?: string
}

export interface GammaIrradiator {
  id: string
  city: string
  country: string
  lat: number
  lon: number
  organization?: string
}

export type PipelineType = 'oil' | 'gas' | 'products'
export type PipelineStatus = 'operating' | 'construction'

export interface PipelineTerminal {
  country: string
  name?: string
  portId?: string
  lat?: number
  lon?: number
}

export interface Pipeline {
  id: string
  name: string
  type: PipelineType
  status: PipelineStatus
  points: [number, number][]
  capacity?: string
  length?: string
  operator?: string
  countries?: string[]
  origin?: PipelineTerminal
  destination?: PipelineTerminal
  transitCountries?: string[]
  capacityMbpd?: number
  capacityBcmY?: number
  alternatives?: string[]
}

export interface AIDataCenter {
  id: string
  name: string
  owner: string
  country: string
  lat: number
  lon: number
  status: 'existing' | 'planned' | 'decommissioned'
  chipType: string
  chipCount: number
  powerMW?: number
  h100Equivalent?: number
  sector?: string
  note?: string
}

export interface InternetOutage {
  id: string
  title: string
  link: string
  description: string
  pubDate: Date
  country: string
  region?: string
  lat: number
  lon: number
  severity: 'partial' | 'major' | 'total'
  categories: string[]
  cause?: string
  outageType?: string
  endDate?: Date
}

export interface Spaceport {
  id: string
  name: string
  lat: number
  lon: number
  country: string
  operator: string
  status: 'active' | 'construction' | 'inactive'
  launches: 'High' | 'Medium' | 'Low'
}

export interface CriticalMineralProject {
  id: string
  name: string
  lat: number
  lon: number
  mineral: string
  country: string
  operator: string
  status: 'producing' | 'development' | 'exploration'
  significance: string
}

export type InfrastructureNodeType =
  | 'cable'
  | 'pipeline'
  | 'port'
  | 'chokepoint'
  | 'country'
  | 'route'

export interface InfrastructureNode {
  id: string
  type: InfrastructureNodeType
  name: string
  coordinates?: [number, number]
  metadata?: Record<string, unknown>
}

export type DependencyType =
  | 'serves'
  | 'terminates_at'
  | 'transits_through'
  | 'lands_at'
  | 'depends_on'
  | 'shares_risk'
  | 'alternative_to'
  | 'trade_route'
  | 'controls_access'
  | 'trade_dependency'

export interface DependencyEdge {
  from: string
  to: string
  type: DependencyType
  strength: number
  redundancy?: number
  metadata?: {
    capacityShare?: number
    alternativeRoutes?: number
    estimatedImpact?: string
    portType?: string
    relationship?: string
  }
}

export type CascadeImpactLevel = 'critical' | 'high' | 'medium' | 'low'

export interface CascadeAffectedNode {
  node: InfrastructureNode
  impactLevel: CascadeImpactLevel
  pathLength: number
  dependencyChain: string[]
  redundancyAvailable: boolean
  estimatedRecovery?: string
}

export interface CascadeCountryImpact {
  country: string
  countryName: string
  impactLevel: CascadeImpactLevel
  affectedCapacity: number
  criticalSectors?: string[]
}

export interface CascadeResult {
  source: InfrastructureNode
  affectedNodes: CascadeAffectedNode[]
  countriesAffected: CascadeCountryImpact[]
  economicImpact?: {
    dailyTradeLoss?: number
    affectedThroughput?: number
  }
  redundancies?: {
    id: string
    name: string
    capacityShare: number
  }[]
}
