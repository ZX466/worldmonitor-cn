export interface Sector {
  symbol: string
  name: string
}

export interface Commodity {
  symbol: string
  name: string
  display: string
}

export interface MarketSymbol {
  symbol: string
  name: string
  display: string
}

export interface MarketData {
  symbol: string
  name: string
  display: string
  price: number | null
  change: number | null
  sparkline?: number[]
}

export interface CryptoData {
  name: string
  symbol: string
  price: number
  change: number
  sparkline?: number[]
}
