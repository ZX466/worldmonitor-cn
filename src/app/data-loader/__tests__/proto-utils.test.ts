import { describe, it, expect } from 'vitest'
import { protoItemToNewsItem, PROTO_TO_CLIENT_LEVEL } from '../proto-utils'
import type { NewsItem as ProtoNewsItem } from '@/generated/client/worldmonitor/news/v1/service_client'

describe('PROTO_TO_CLIENT_LEVEL', () => {
  it('maps all proto threat levels to client levels', () => {
    expect(PROTO_TO_CLIENT_LEVEL.THREAT_LEVEL_UNSPECIFIED).toBe('info')
    expect(PROTO_TO_CLIENT_LEVEL.THREAT_LEVEL_LOW).toBe('low')
    expect(PROTO_TO_CLIENT_LEVEL.THREAT_LEVEL_MEDIUM).toBe('medium')
    expect(PROTO_TO_CLIENT_LEVEL.THREAT_LEVEL_HIGH).toBe('high')
    expect(PROTO_TO_CLIENT_LEVEL.THREAT_LEVEL_CRITICAL).toBe('critical')
  })
})

describe('protoItemToNewsItem', () => {
  const BASE_TS = 1746878400000 // 2025-05-10T12:00:00Z

  const baseProto: ProtoNewsItem = {
    source: 'Reuters',
    title: 'Breaking news',
    link: 'https://example.com/news',
    publishedAt: BASE_TS,
    isAlert: false,
    locationName: '',
  } as ProtoNewsItem

  it('converts basic proto item to NewsItem', () => {
    const result = protoItemToNewsItem(baseProto)
    expect(result.source).toBe('Reuters')
    expect(result.title).toBe('Breaking news')
    expect(result.link).toBe('https://example.com/news')
    expect(result.pubDate).toBeInstanceOf(Date)
    expect(result.isAlert).toBe(false)
  })

  it('maps threat level when threat is present', () => {
    const proto = {
      ...baseProto,
      isAlert: true,
      threat: {
        level: 'THREAT_LEVEL_HIGH',
        category: 'conflict',
        confidence: 0.9,
        source: 'ml',
      },
    } as unknown as ProtoNewsItem

    const result = protoItemToNewsItem(proto)
    expect(result.threat?.level).toBe('high')
    expect(result.threat?.category).toBe('conflict')
    expect(result.threat?.confidence).toBe(0.9)
    expect(result.threat?.source).toBe('ml')
    expect(result.isAlert).toBe(true)
  })

  it('defaults threat level to info when level is unspecified', () => {
    const proto = {
      ...baseProto,
      threat: {
        level: 'THREAT_LEVEL_UNSPECIFIED',
        category: 'other',
        confidence: 0.5,
        source: 'keyword',
      },
    } as unknown as ProtoNewsItem

    const result = protoItemToNewsItem(proto)
    expect(result.threat?.level).toBe('info')
  })

  it('defaults threat source to keyword when empty', () => {
    const proto = {
      ...baseProto,
      threat: {
        level: 'THREAT_LEVEL_LOW',
        category: 'other',
        confidence: 0.3,
        source: '',
      },
    } as unknown as ProtoNewsItem

    const result = protoItemToNewsItem(proto)
    expect(result.threat?.source).toBe('keyword')
  })

  it('omits threat when proto has no threat', () => {
    const result = protoItemToNewsItem(baseProto)
    expect(result.threat).toBeUndefined()
  })

  it('includes locationName when non-empty', () => {
    const proto = { ...baseProto, locationName: 'Kyiv' } as ProtoNewsItem
    const result = protoItemToNewsItem(proto)
    expect(result.locationName).toBe('Kyiv')
  })

  it('omits locationName when empty', () => {
    const result = protoItemToNewsItem(baseProto)
    expect(result.locationName).toBeUndefined()
  })

  it('maps lat/lon from location when present', () => {
    const proto = {
      ...baseProto,
      location: { latitude: 50.45, longitude: 30.52 },
    } as unknown as ProtoNewsItem
    const result = protoItemToNewsItem(proto)
    expect(result.lat).toBe(50.45)
    expect(result.lon).toBe(30.52)
  })
})
