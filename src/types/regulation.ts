export type RegulationType = 'comprehensive' | 'sectoral' | 'voluntary' | 'proposed'
export type ComplianceStatus = 'active' | 'proposed' | 'draft' | 'superseded'
export type RegulationStance = 'strict' | 'moderate' | 'permissive' | 'undefined'

export interface AIRegulation {
  id: string
  name: string
  shortName: string
  country: string
  region?: string
  type: RegulationType
  status: ComplianceStatus
  announcedDate: string
  effectiveDate?: string
  complianceDeadline?: string
  scope: string[]
  keyProvisions: string[]
  penalties?: string
  link?: string
  description?: string
}

export interface RegulatoryAction {
  id: string
  date: string
  country: string
  title: string
  type: 'law-passed' | 'executive-order' | 'guideline' | 'enforcement' | 'consultation'
  regulationId?: string
  description: string
  impact: 'high' | 'medium' | 'low'
  source?: string
}

export interface CountryRegulationProfile {
  country: string
  countryCode: string
  stance: RegulationStance
  activeRegulations: string[]
  proposedRegulations: string[]
  lastUpdated: string
  summary: string
}
