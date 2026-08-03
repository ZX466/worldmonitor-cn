export interface Earthquake {
  id: string
  place: string
  magnitude: number
  lat: number
  lon: number
  depth: number
  time: Date
  url: string
}

export type NaturalEventCategory =
  | 'severeStorms'
  | 'wildfires'
  | 'volcanoes'
  | 'earthquakes'
  | 'floods'
  | 'landslides'
  | 'drought'
  | 'dustHaze'
  | 'snow'
  | 'tempExtremes'
  | 'seaLakeIce'
  | 'waterColor'
  | 'manmade'

export interface NaturalEvent {
  id: string
  title: string
  description?: string
  category: NaturalEventCategory
  categoryTitle: string
  lat: number
  lon: number
  date: Date
  magnitude?: number
  magnitudeUnit?: string
  sourceUrl?: string
  sourceName?: string
  closed: boolean
}
