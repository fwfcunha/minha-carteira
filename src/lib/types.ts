export type TxType = 'buy' | 'sell' | 'split' | 'inplit' | 'bonus' | 'conv_in' | 'conv_out'
export type AssetClass =
  | 'Ação' | 'FII' | 'Fiagro' | 'ETF' | 'BDR' | 'Tesouro' | 'Fundo' | 'Stock' | 'REIT' | 'ETF Exterior' | 'Cripto' | 'Outro'
export const ASSET_CLASSES: AssetClass[] = [
  'Ação', 'FII', 'Fiagro', 'ETF', 'BDR', 'Tesouro', 'Fundo', 'Stock', 'REIT', 'ETF Exterior', 'Cripto', 'Outro',
]
export const ALL_CLASSES = [...ASSET_CLASSES, 'Renda Fixa'] as const
/** Classes cotadas em dólar */
export const USD_CLASSES = new Set<string>(['Stock', 'REIT', 'ETF Exterior'])
/** Classes sem cotação automática (preço vem da importação ou é manual) */
export const NO_QUOTE_CLASSES = new Set<string>(['Tesouro', 'Fundo', 'Outro'])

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
  source?: string | null
  import_key?: string | null
  current_value_override?: number | null
  /** valor bruto informado pelo Status Invest na importação, e a data dele: calibra o cálculo pelo índice */
  ref_value?: number | null
  ref_date?: string | null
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
  /** último preço conhecido (moeda do ativo), vindo da importação do Status Invest */
  last_price?: number | null
  last_price_date?: string | null
}

export interface Settings {
  brapi_token?: string | null
  targets?: Record<string, number> | null
  /** cotação do dólar usada quando a brapi não responde */
  usd_brl?: number | null
  /** saldo em caixa (dinheiro parado na corretora) */
  cash?: number | null
  cash_date?: string | null
  /** subcarteiras: cada uma reúne uma ou mais categorias */
  wallets?: Wallet[] | null
}

export interface Wallet {
  id: string
  name: string
  /** categorias (AssetClass ou 'Renda Fixa') */
  classes: string[]
}

/** Subcarteiras iniciais, separadas por tipo de investimento */
export const DEFAULT_WALLETS: Wallet[] = [
  { id: 'acoes-br', name: 'Ações BR', classes: ['Ação', 'ETF', 'BDR'] },
  { id: 'fii', name: 'FII', classes: ['FII', 'Fiagro'] },
  { id: 'internacional', name: 'Internacional', classes: ['Stock', 'REIT', 'ETF Exterior', 'Cripto'] },
  { id: 'renda-fixa', name: 'Renda Fixa', classes: ['Renda Fixa', 'Tesouro', 'Fundo', 'Outro'] },
]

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
