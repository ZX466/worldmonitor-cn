export type FocalPointUrgency = 'watch' | 'elevated' | 'critical'

export interface HeadlineWithUrl {
  title: string
  url: string
}

export interface EntityMention {
  entityId: string
  entityType: 'country' | 'company' | 'index' | 'commodity' | 'crypto' | 'sector'
  displayName: string
  mentionCount: number
  avgConfidence: number
  clusterIds: string[]
  topHeadlines: HeadlineWithUrl[]
}

export interface FocalPoint {
  id: string
  entityId: string
  entityType: 'country' | 'company' | 'index' | 'commodity' | 'crypto' | 'sector'
  displayName: string

  newsMentions: number
  newsVelocity: number
  topHeadlines: HeadlineWithUrl[]

  signalTypes: string[]
  signalCount: number
  highSeverityCount: number
  signalDescriptions: string[]

  focalScore: number
  urgency: FocalPointUrgency

  narrative: string
  correlationEvidence: string[]
}

export interface FocalPointSummary {
  timestamp: Date
  focalPoints: FocalPoint[]
  aiContext: string
  topCountries: FocalPoint[]
  topCompanies: FocalPoint[]
}
