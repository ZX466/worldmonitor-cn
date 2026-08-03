import type { ThreatLevel as ClientThreatLevel } from '@/services/threat-classifier'
import type {
  NewsItem as ProtoNewsItem,
  ThreatLevel as ProtoThreatLevel,
} from '@/generated/client/worldmonitor/news/v1/service_client'
import type { NewsItem } from '@/types'

export const PROTO_TO_CLIENT_LEVEL: Record<ProtoThreatLevel, ClientThreatLevel> = {
  THREAT_LEVEL_UNSPECIFIED: 'info',
  THREAT_LEVEL_LOW: 'low',
  THREAT_LEVEL_MEDIUM: 'medium',
  THREAT_LEVEL_HIGH: 'high',
  THREAT_LEVEL_CRITICAL: 'critical',
}

export function protoItemToNewsItem(p: ProtoNewsItem): NewsItem {
  const level = PROTO_TO_CLIENT_LEVEL[p.threat?.level ?? 'THREAT_LEVEL_UNSPECIFIED']
  return {
    source: p.source,
    title: p.title,
    link: p.link,
    pubDate: new Date(p.publishedAt),
    isAlert: p.isAlert,
    threat: p.threat
      ? {
          level,
          category: p.threat.category as import('@/services/threat-classifier').EventCategory,
          confidence: p.threat.confidence,
          source: (p.threat.source || 'keyword') as 'keyword' | 'ml' | 'llm',
        }
      : undefined,
    ...(p.locationName && { locationName: p.locationName }),
    ...(p.location && { lat: p.location.latitude, lon: p.location.longitude }),
  }
}
