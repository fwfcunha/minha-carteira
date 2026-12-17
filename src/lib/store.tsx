import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { db } from './db'
import { DEFAULT_WALLETS, NO_QUOTE_CLASSES, USD_CLASSES, type Wallet, type AssetClass, type AssetInfo, type Dividend, type FixedIncome, type Quote, type Settings, type Snapshot, type Transaction } from './types'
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

/** Provento lançado à mão (no Status Invest ou aqui): juros de renda fixa, cupons etc. */
export const isManualDividend = (d: Dividend) => d.source === 'manual' || String(d.import_key || '').startsWith('si:m:')

/** Categoria de um provento: os manuais sem ativo conhecido (juros de CDB/LCI) contam como renda fixa */
export function dividendClass(d: Dividend, assets: Map<string, AssetInfo>): string {
  if (isManualDividend(d) && !assets.has(d.ticker.toUpperCase())) {
    const c = classOf(d.ticker, assets)
    return c === 'Outro' ? 'Renda Fixa' : c
  }
  return classOf(d.ticker, assets)
}

interface Store {
  loading: boolean
  error: string | null
  /** dados da subcarteira escolhida (ou de tudo, se nenhuma) */
  transactions: Transaction[]
  dividends: Dividend[]
  fixedIncome: FixedIncome[]
  /** dados completos, sem filtro de subcarteira (IR, backup) */
  all: { transactions: Transaction[]; dividends: Dividend[]; fixedIncome: FixedIncome[]; summary: Store['summary']; holdings: Holding[]; fiHoldings: FiHolding[]; snapshots: Snapshot[] }
  wallets: Wallet[]
  wallet: Wallet | null
  setWallet: (id: string | null) => void
  saveWallets: (w: Wallet[]) => Promise<void>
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
  const [walletId, setWalletId] = useState<string | null>(() => localStorage.getItem('mc_wallet') || null)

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

  const fullSummary = useMemo(() => {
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
    const summary = fullSummary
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
  }, [loading, quotesLoading, fullSummary, snapshots, fixedIncome.length, indices.cdi.length])

  // ---------- subcarteiras ----------
  const wallets = settings.wallets && settings.wallets.length ? settings.wallets : DEFAULT_WALLETS
  const wallet = wallets.find((w) => w.id === walletId) || null
  const setWallet = useCallback((id: string | null) => {
    if (id) localStorage.setItem('mc_wallet', id)
    else localStorage.removeItem('mc_wallet')
    setWalletId(id)
  }, [])
  const saveWallets = useCallback(
    async (w: Wallet[]) => {
      await db.upsert('settings', [{ wallets: w }])
      setSettings((s) => ({ ...s, wallets: w }))
    },
    [],
  )
  const view = useMemo(() => {
    if (!wallet) return null
    const set = new Set(wallet.classes)
    const inW = (t: string) => set.has(classOf(t, assets))
    const h = holdings.filter((x) => set.has(x.cls))
    const fh = set.has('Renda Fixa') ? fiHoldings : []
    const tx = transactions.filter((x) => inW(x.ticker))
    const dv = dividends.filter((d) => set.has(dividendClass(d, assets)))
    const variable = h.reduce((s, x) => s + x.value, 0)
    const active = fh.filter((f) => f.v.status === 'ativo')
    const fixed = active.reduce((s, f) => s + f.v.gross, 0)
    const invested = h.reduce((s, x) => s + x.cost, 0) + active.reduce((s, f) => s + Number(f.amount), 0)
    const t = today()
    const tickers = new Set(tx.map((x) => x.ticker.toUpperCase()))
    const realized = positions.filter((p) => tickers.has(p.ticker)).reduce((s, p) => s + p.realized, 0)
    return {
      holdings: h,
      fiHoldings: fh,
      transactions: tx,
      dividends: dv,
      fixedIncome: set.has('Renda Fixa') ? fixedIncome : [],
      summary: {
        variable, fixed, cash: 0, total: variable + fixed, invested,
        dividends: dv.filter((d) => d.date <= t).reduce((s, d) => s + Number(d.amount), 0),
        realized,
      },
    }
  }, [wallet, holdings, fiHoldings, transactions, dividends, fixedIncome, assets, positions])

  const value: Store = {
    loading, error, assets, settings, indices, quotes, quoteErrors, quotesLoading, usdBrl, usdBrlSource, reload, refreshQuotes,
    transactions: view ? view.transactions : transactions,
    dividends: view ? view.dividends : dividends,
    fixedIncome: view ? view.fixedIncome : fixedIncome,
    holdings: view ? view.holdings : holdings,
    fiHoldings: view ? view.fiHoldings : fiHoldings,
    summary: view ? view.summary : fullSummary,
    // a evolução do patrimônio é registrada só para a carteira inteira
    snapshots: view ? [] : snapshots,
    all: { transactions, dividends, fixedIncome, summary: fullSummary, holdings, fiHoldings, snapshots },
    wallets, wallet, setWallet, saveWallets,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const c = useContext(Ctx)
  if (!c) throw new Error('StoreProvider ausente')
  return c
}
