export interface APTGroup {
  id: string
  name: string
  aka: string
  sponsor: string
  lat: number
  lon: number
}

export type CyberThreatType = 'c2_server' | 'malware_host' | 'phishing' | 'malicious_url'
export type CyberThreatSource = 'feodo' | 'urlhaus' | 'c2intel' | 'otx' | 'abuseipdb'
export type CyberThreatSeverity = 'low' | 'medium' | 'high' | 'critical'
export type CyberThreatIndicatorType = 'ip' | 'domain' | 'url'

export interface CyberThreat {
  id: string
  type: CyberThreatType
  source: CyberThreatSource
  indicator: string
  indicatorType: CyberThreatIndicatorType
  lat: number
  lon: number
  country?: string
  severity: CyberThreatSeverity
  malwareFamily?: string
  tags: string[]
  firstSeen?: string
  lastSeen?: string
}

export interface CyberRegion {
  id: string
  group: string
  aka: string
  sponsor: string
}
