export type TxType = 'buy' | 'sell' | 'split' | 'inplit' | 'bonus'
export type AssetClass = 'Ação' | 'FII' | 'ETF' | 'BDR' | 'Fiagro' | 'Cripto' | 'Exterior' | 'Outro'
export const ASSET_CLASSES: AssetClass[] = ['Ação', 'FII', 'ETF', 'BDR', 'Fiagro', 'Cripto', 'Exterior', 'Outro']
export const ALL_CLASSES = [...ASSET_CLASSES, 'Renda Fixa'] as const

export interface Transaction {
  id: string
  date: string
  ticker: string
  type: TxType
  quantity: number
  price: number
  fees: number
  broker?: string | null
  source?: string | null
  import_key?: string | null
  notes?: string | null
}

export type DividendType = 'Dividendo' | 'JCP' | 'Rendimento' | 'Amortização' | 'Outro'
export interface Dividend {
  id: string
  date: string
  ticker: string
  type: DividendType
  amount: number
  broker?: string | null
  source?: string | null
  import_key?: string | null
}

export type Indexer = 'PRE' | 'CDI' | 'CDI_SPREAD' | 'IPCA' | 'SELIC'
export interface FixedIncome {
  id: string
  name: string
  kind: string
  issuer?: string | null
  broker?: string | null
  start_date: string
  maturity_date?: string | null
  amount: number
  indexer: Indexer
  rate: number
  tax_exempt: boolean
  current_value_override?: number | null
  redeemed_at?: string | null
  redeemed_amount?: number | null
  notes?: string | null
}

export interface AssetInfo {
  ticker: string
  class?: AssetClass | null
  name?: string | null
  target_pct?: number | null
  manual_price?: number | null
}

export interface Settings {
  brapi_token?: string | null
  targets?: Record<string, number> | null
}

export interface Snapshot {
  date: string
  total: number
  invested: number
}

export interface Quote {
  price: number
  changePct?: number
  name?: string
  time: number
}
