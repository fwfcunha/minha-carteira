import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { db } from './db'
import { NO_QUOTE_CLASSES, USD_CLASSES, type AssetClass, type AssetInfo, type Dividend, type FixedIncome, type Quote, type Settings, type Snapshot, type Transaction } from './types'
import { amortizationsOf, classOf, computePositions, type Position } from './portfolio'
import { EMPTY_INDICES, loadIndices, valueFixedIncome, type FiValue, type Indices } from './fixedIncome'
import { cachedQuotes, fetchQuotes, fetchUsdBrl, type QuoteItem } from './quotes'
import { today } from './format'

/** Posição com valores de mercado. avg e price ficam na moeda do ativo; cost, value e gain em reais. */
export interface Holding extends Position {
  cls: AssetClass
  currency: 'BRL' | 'USD'
  name?: string | null
  price: number | null
  priceSource: 'cotação' | 'manual' | 'importado' | 'custo'
  priceDate?: string | null
  changePct?: number
  value: number
  gain: number
  gainPct: number
  dividends: number
  target?: number | null
}

export interface FiHolding extends FixedIncome {
  v: FiValue
}

interface Store {
  loading: boolean
  error: string | null
  transactions: Transaction[]
  dividends: Dividend[]
  fixedIncome: FixedIncome[]
  assets: Map<string, AssetInfo>
  settings: Settings
  snapshots: Snapshot[]
  indices: Indices
  quotes: Record<string, Quote>
  quoteErrors: string[]
  quotesLoading: boolean
  holdings: Holding[]
  fiHoldings: FiHolding[]
  usdBrl: number
  usdBrlSource: 'cotação' | 'importado' | 'padrão'
  summary: { variable: number; fixed: number; cash: number; total: number; invested: number; dividends: number; realized: number }
  reload: () => Promise<void>
  refreshQuotes: (force?: boolean) => Promise<void>
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [transactions, setTx] = useState<Transaction[]>([])
  const [dividends, setDiv] = useState<Dividend[]>([])
  const [fixedIncome, setFi] = useState<FixedIncome[]>([])
  const [assetList, setAssets] = useState<AssetInfo[]>([])
  const [settings, setSettings] = useState<Settings>({})
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [indices, setIndices] = useState<Indices>(EMPTY_INDICES)
  const [quotes, setQuotes] = useState<Record<string, Quote>>(cachedQuotes())
  const [quoteErrors, setQuoteErrors] = useState<string[]>([])
  const [quotesLoading, setQuotesLoading] = useState(false)

  const reload = useCallback(async () => {
    try {
      setError(null)
      const [t, d, f, a, s, sn] = await Promise.all([
        db.list<Transaction>('transactions'),
        db.list<Dividend>('dividends'),
        db.list<FixedIncome>('fixed_income'),
        db.list<AssetInfo>('assets'),
        db.list<Settings>('settings'),
        db.list<Snapshot>('snapshots'),
      ])
      const n = (x: any) => Number(x)
      setTx(t.map((x) => ({ ...x, quantity: n(x.quantity), price: n(x.price), fees: n(x.fees) })))
      setDiv(d.map((x) => ({ ...x, amount: n(x.amount) })))
      setFi(f)
      setAssets(a)
      setSettings(s[0] || {})
      setSnapshots(sn.map((x) => ({ ...x, total: n(x.total), invested: n(x.invested) })).sort((x, y) => x.date.localeCompare(y.date)))
    } catch (e: any) {
      setError(e?.message || String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    reload()
    loadIndices().then(setIndices)
  }, [reload])

  const assets = useMemo(() => new Map(assetList.map((a) => [a.ticker, a])), [assetList])
  const { positions, realizedTotal } = useMemo(() => {
    const { positions } = computePositions(transactions, { perBroker: true, amortizations: amortizationsOf(dividends) })
    return { positions, realizedTotal: positions.reduce((s, p) => s + p.realized, 0) }
  }, [transactions, dividends])

  const divByTicker = useMemo(() => {
    const m = new Map<string, number>()
    for (const d of dividends) m.set(d.ticker, (m.get(d.ticker) || 0) + Number(d.amount))
    return m
  }, [dividends])

  const fxQuote = quotes.USDBRL
  const usdBrl = fxQuote?.price || Number(settings.usd_brl) || 5.5
  const usdBrlSource: Store['usdBrlSource'] = fxQuote?.price ? 'cotação' : Number(settings.usd_brl) ? 'importado' : 'padrão'

  const holdings = useMemo<Holding[]>(() => {
    return positions
      .filter((p) => p.qty > 1e-9)
      .map((p) => {
        const a = assets.get(p.ticker)
        const c = classOf(p.ticker, assets)
        const usd = USD_CLASSES.has(c)
        const fx = usd ? usdBrl : 1
        const q = NO_QUOTE_CLASSES.has(c) ? undefined : quotes[p.ticker]
        let price: number | null = null
        let priceSource: Holding['priceSource'] = 'custo'
        let priceDate: string | null = null
        if (a?.manual_price != null && Number(a.manual_price) > 0) {
          price = Number(a.manual_price)
          priceSource = 'manual'
        } else if (q) {
          price = q.price
          priceSource = 'cotação'
        } else if (a?.last_price != null && Number(a.last_price) > 0) {
          price = Number(a.last_price)
          priceSource = 'importado'
          priceDate = a.last_price_date || null
        }
        const cost = p.cost * fx
        const value = p.qty * (price ?? p.avg) * fx
        const gain = value - cost
        return {
          ...p,
          cost,
          cls: c,
          currency: usd ? 'USD' : 'BRL',
          name: a?.name || q?.name,
          price,
          priceSource,
          priceDate,
          changePct: q?.changePct,
          value,
          gain,
          gainPct: cost > 0 ? (gain / cost) * 100 : 0,
          dividends: divByTicker.get(p.ticker) || 0,
          target: a?.target_pct,
        } as Holding
      })
      .sort((a, b) => b.value - a.value)
  }, [positions, assets, quotes, divByTicker, usdBrl])

  const fiHoldings = useMemo<FiHolding[]>(() => {
    const d = today()
    return fixedIncome.map((f) => ({ ...f, v: valueFixedIncome(f, indices, d) }))
  }, [fixedIncome, indices])

  const summary = useMemo(() => {
    const variable = holdings.reduce((s, h) => s + h.value, 0)
    const active = fiHoldings.filter((f) => f.v.status === 'ativo')
    const fixed = active.reduce((s, f) => s + f.v.gross, 0)
    const cash = Number(settings.cash) || 0
    // caixa entra no total e no aplicado (não altera a variação)
    const invested = holdings.reduce((s, h) => s + h.cost, 0) + active.reduce((s, f) => s + Number(f.amount), 0) + cash
    const t = today()
    const divs = dividends.filter((d) => d.date <= t).reduce((s, d) => s + Number(d.amount), 0)
    return { variable, fixed, cash, total: variable + fixed + cash, invested, dividends: divs, realized: realizedTotal }
  }, [holdings, fiHoldings, dividends, realizedTotal, settings.cash])

  const refreshQuotes = useCallback(
    async (force = false) => {
      const items = positions
        .filter((p) => p.qty > 1e-9 && !(Number(assets.get(p.ticker)?.manual_price) > 0))
        .filter((p) => !NO_QUOTE_CLASSES.has(classOf(p.ticker, assets)))
        .map((p) => {
          const c = classOf(p.ticker, assets)
          return { ticker: p.ticker, market: c === 'Cripto' ? 'crypto' : USD_CLASSES.has(c) ? 'us' : 'b3' } as QuoteItem
        })
      if (!items.length) return
      setQuotesLoading(true)
      if (positions.some((p) => p.qty > 1e-9 && USD_CLASSES.has(classOf(p.ticker, assets)))) {
        const fx = await fetchUsdBrl(settings.brapi_token)
        if (fx) setQuotes((prev) => ({ ...prev, USDBRL: fx }))
      }
      const { quotes, errors } = await fetchQuotes(items, settings.brapi_token, force, setQuotes)
      setQuotes((prev) => ({ ...prev, ...quotes }))
      setQuoteErrors(errors)
      setQuotesLoading(false)
    },
    [positions, assets, settings.brapi_token],
  )

  // salva um retrato diário do patrimônio para o gráfico de evolução
  useEffect(() => {
    if (loading || quotesLoading || summary.total <= 0) return
    // sem os índices do BC a renda fixa sairia pelo valor aplicado: não grava um retrato errado
    if (fixedIncome.length && !indices.cdi.length) return
    const d = today()
    const ex = snapshots.find((s) => s.date === d)
    if (ex && Math.abs(ex.total - summary.total) < 0.01) return
    const t = setTimeout(() => {
      const snap = { date: d, total: Math.round(summary.total * 100) / 100, invested: Math.round(summary.invested * 100) / 100 }
      db.upsert('snapshots', [snap]).catch(() => {})
      setSnapshots((prev) => [...prev.filter((s) => s.date !== d), snap].sort((x, y) => x.date.localeCompare(y.date)))
    }, 3000)
    return () => clearTimeout(t)
  }, [loading, quotesLoading, summary.total, summary.invested, snapshots, fixedIncome.length, indices.cdi.length])

  const value: Store = {
    loading, error, transactions, dividends, fixedIncome, assets, settings, snapshots, indices, quotes, quoteErrors,
    quotesLoading, holdings, fiHoldings, usdBrl, usdBrlSource, summary, reload, refreshQuotes,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const c = useContext(Ctx)
  if (!c) throw new Error('StoreProvider ausente')
  return c
}
