export interface TechCompany {
  id: string
  name: string
  lat: number
  lon: number
  country: string
  city?: string
  sector?: string
  officeType?: 'headquarters' | 'regional' | 'engineering' | 'research' | 'campus' | 'major office'
  employees?: number
  foundedYear?: number
  keyProducts?: string[]
  valuation?: number
  stockSymbol?: string
  description?: string
}

export interface AIResearchLab {
  id: string
  name: string
  lat: number
  lon: number
  country: string
  city?: string
  type: 'corporate' | 'academic' | 'government' | 'nonprofit' | 'industry' | 'research institute'
  parent?: string
  focusAreas?: string[]
  description?: string
  foundedYear?: number
  notableWork?: string[]
  publications?: number
  faculty?: number
}

export interface StartupEcosystem {
  id: string
  name: string
  lat: number
  lon: number
  country: string
  city: string
  ecosystemTier?: 'tier1' | 'tier2' | 'tier3' | 'emerging'
  totalFunding2024?: number
  activeStartups?: number
  unicorns?: number
  topSectors?: string[]
  majorVCs?: string[]
  notableStartups?: string[]
  avgSeedRound?: number
  avgSeriesA?: number
  description?: string
}
