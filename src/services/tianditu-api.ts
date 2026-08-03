/**
 * 天地图 WEB 服务 API
 * - 地理编码：地址 → 坐标
 * - 逆地理编码：坐标 → 地址
 * - 地名搜索：POI 搜索
 */

const TIANDITU_API = 'https://api.tianditu.gov.cn'

function getKey(): string {
  return import.meta.env.VITE_TIANDITU_KEY || ''
}

// ──────────────────────────────────────
// 地理编码 (Geocoding)
// ──────────────────────────────────────

export interface GeocodeResult {
  lon: number
  lat: number
  level: string
  typeRound?: Array<{ name: string; lon: number; lat: number; level: string }>
}

/**
 * 地址 → 坐标
 * @example geocode("北京市海淀区莲花池西路28号")
 */
export async function geocode(address: string): Promise<GeocodeResult | null> {
  const key = getKey()
  if (!key || !address) return null

  try {
    const ds = encodeURIComponent(JSON.stringify({ keyWord: address }))
    const res = await fetch(`${TIANDITU_API}/geocoder?ds=${ds}&tk=${key}`)
    if (!res.ok) return null
    const data = await res.json()
    if (data.status !== '0' || !data.location) return null
    return {
      lon: data.location.lon,
      lat: data.location.lat,
      level: data.location.level || '',
      typeRound: data.location.typeRound,
    }
  } catch {
    return null
  }
}

// ──────────────────────────────────────
// 逆地理编码 (Reverse Geocoding)
// ──────────────────────────────────────

export interface ReverseGeocodeResult {
  address: string
  formattedAddress: string
  adminCode: string
}

/**
 * 坐标 → 地址
 * @example reverseGeocode(116.40969, 39.89945)
 */
export async function reverseGeocode(
  lon: number,
  lat: number,
): Promise<ReverseGeocodeResult | null> {
  const key = getKey()
  if (!key) return null

  try {
    const postStr = encodeURIComponent(JSON.stringify({ lon, lat, ver: 1 }))
    const res = await fetch(`${TIANDITU_API}/geocoder?postStr=${postStr}&type=code&tk=${key}`)
    if (!res.ok) return null
    const data = await res.json()
    if (data.status !== '0' || !data.result) return null
    return {
      address: data.result.address || '',
      formattedAddress: data.result.formatted_address || '',
      adminCode: data.result.admin_code || '',
    }
  } catch {
    return null
  }
}

// ──────────────────────────────────────
// 地名搜索 V2.0 (POI Search)
// ──────────────────────────────────────

export interface PoiResult {
  name: string
  address: string
  lon: number
  lat: number
  phone?: string
  category?: string
}

export interface PoiSearchParams {
  keyword: string
  /** 搜索范围 "minLon,minLat,maxLon,maxLat" */
  mapBound?: string
  /** 行政区国标码，如 "156110000" (北京) */
  specify?: string
  /** 每页结果数，默认 10 */
  count?: number
}

/**
 * 普通地名搜索
 * @example poiSearch({ keyword: "天安门" })
 */
export async function poiSearch(params: PoiSearchParams): Promise<PoiResult[]> {
  const key = getKey()
  if (!key || !params.keyword) return []

  try {
    const postStr = JSON.stringify({
      keyWord: params.keyword,
      level: 18,
      mapBound: params.mapBound || '-180,-90,180,90',
      queryType: 1,
      start: 0,
      count: params.count || 10,
      specify: params.specify || undefined,
    })

    const res = await fetch(
      `${TIANDITU_API}/search?postStr=${encodeURIComponent(postStr)}&type=query&tk=${key}`,
    )
    if (!res.ok) return []
    const data = await res.json()
    if (!data.pois) return []

    return data.pois.map((poi: Record<string, unknown>) => {
      const lonlat = String(poi.lonlat || '').split(',')
      return {
        name: String(poi.name || ''),
        address: String(poi.address || ''),
        lon: parseFloat(lonlat[0] ?? '0') || 0,
        lat: parseFloat(lonlat[1] ?? '0') || 0,
        phone: poi.phone ? String(poi.phone) : undefined,
        category: poi.type ? String(poi.type) : undefined,
      }
    })
  } catch {
    return []
  }
}

/**
 * 周边搜索
 * @example poiSearchNearby("加油站", 116.4, 39.9, 1000)
 */
export async function poiSearchNearby(
  keyword: string,
  lon: number,
  lat: number,
  radiusMeters: number,
): Promise<PoiResult[]> {
  const key = getKey()
  if (!key || !keyword) return []

  try {
    const postStr = JSON.stringify({
      keyWord: keyword,
      level: 18,
      queryType: 3,
      start: 0,
      count: 10,
      pointLonlat: `${lon},${lat}`,
      queryRadius: radiusMeters,
    })

    const res = await fetch(
      `${TIANDITU_API}/search?postStr=${encodeURIComponent(postStr)}&type=query&tk=${key}`,
    )
    if (!res.ok) return []
    const data = await res.json()
    if (!data.pois) return []

    return data.pois.map((poi: Record<string, unknown>) => {
      const lonlat = String(poi.lonlat || '').split(',')
      return {
        name: String(poi.name || ''),
        address: String(poi.address || ''),
        lon: parseFloat(lonlat[0] ?? '0') || 0,
        lat: parseFloat(lonlat[1] ?? '0') || 0,
        phone: poi.phone ? String(poi.phone) : undefined,
        category: poi.type ? String(poi.type) : undefined,
      }
    })
  } catch {
    return []
  }
}
