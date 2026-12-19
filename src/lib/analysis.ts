import { amortizationsOf, classOf, computePositions } from './portfolio'
import { dividendClass, type FiHolding, type Holding } from './store'
import { USD_CLASSES, type AssetInfo, type Dividend, type Transaction } from './types'

/** Resultado de um ativo somando tudo o que ele já rendeu */
export interface AssetResult {
  key: string
  ticker: string
  label: string
  cls: string
  open: boolean
  /** valor de mercado hoje (0 se já vendido) */
  value: number
  /** custo da posição atual */
  cost: number
  /** valorização da posição atual (valor - custo) */
  unrealized: number
  /** lucro ou prejuízo das vendas já feitas */
  realized: number
  /** dividendos, JCP, rendimentos e juros recebidos (amortizações ficam de fora: já reduzem o custo) */
  dividends: number
  /** valorização + vendas + proventos */
  total: number
  /** total sem os proventos, para mostrar o efeito deles */
  withoutDividends: number
  /** quanto foi aplicado no ativo ao longo do tempo (todas as compras) */
  applied: number
  totalPct: number
  /** variação de hoje em reais e em % (só ativos com cotação do dia) */
  day: number | null
  dayPct: number | null
}

/** Proventos que contam como ganho (amortização devolve capital e já entra no preço médio) */
const countsAsIncome = (d: Dividend, until: string) => d.type !== 'Amortização' && d.date <= until

export function analyze(params: {
  transactions: Transaction[]
  dividends: Dividend[]
  holdings: Holding[]
  fiHoldings: FiHolding[]
  assets: Map<string, AssetInfo>
  usdBrl: number
  today: string
}): AssetResult[] {
  const { transactions, dividends, holdings, fiHoldings, assets, usdBrl, today } = params
  const { positions } = computePositions(transactions, { perBroker: true, amortizations: amortizationsOf(dividends) })
  const byTicker = new Map(holdings.map((h) => [h.ticker, h]))

  // quanto foi aplicado em cada ativo (compras + taxas)
  const applied = new Map<string, number>()
  for (const t of transactions) {
    if (t.type !== 'buy') continue
    const k = t.ticker.toUpperCase()
    applied.set(k, (applied.get(k) || 0) + Number(t.quantity) * Number(t.price) + Number(t.fees || 0))
  }

  const divs = new Map<string, { amount: number; cls: string }>()
  for (const d of dividends) {
    if (!countsAsIncome(d, today)) continue
    const k = d.ticker.toUpperCase()
    const cur = divs.get(k) || { amount: 0, cls: dividendClass(d, assets) }
    cur.amount += Number(d.amount) || 0
    divs.set(k, cur)
  }

  const out: AssetResult[] = []
  const seen = new Set<string>()
  for (const p of positions) {
    const t = p.ticker
    seen.add(t)
    const c = classOf(t, assets)
    const fx = USD_CLASSES.has(c) ? usdBrl : 1
    const h = byTicker.get(t)
    const value = h?.value || 0
    const cost = h?.cost || 0
    const unrealized = h ? h.gain : 0
    const realized = p.realized * fx
    const dv = divs.get(t)?.amount || 0
    const day = h && h.changePct != null ? h.value - h.value / (1 + h.changePct / 100) : null
    const app = (applied.get(t) || 0) * fx
    const total = unrealized + realized + dv
    if (!h && Math.abs(total) < 0.005) continue
    out.push({
      key: t, ticker: t, label: h?.name || assets.get(t)?.name || '', cls: c, open: !!h,
      value, cost, unrealized, realized, dividends: dv, total, withoutDividends: total - dv,
      applied: app, totalPct: app > 0 ? (total / app) * 100 : 0,
      day, dayPct: h?.changePct ?? null,
    })
  }

  // proventos sem posição registrada (juros de CDB e cupons lançados à mão, ativos sem transações)
  for (const [t, d] of divs) {
    if (seen.has(t)) continue
    out.push({
      key: 'div:' + t, ticker: t, label: 'Só proventos', cls: d.cls, open: false,
      value: 0, cost: 0, unrealized: 0, realized: 0, dividends: d.amount, total: d.amount, withoutDividends: 0,
      applied: 0, totalPct: 0, day: null, dayPct: null,
    })
  }

  // renda fixa: rendimento bruto acumulado de cada título
  for (const f of fiHoldings) {
    const amount = Number(f.amount) || 0
    const active = f.v.status === 'ativo'
    const gain = active ? f.v.gross - amount : f.redeemed_amount != null ? Number(f.redeemed_amount) - amount : f.v.gross - amount
    out.push({
      key: 'fi:' + f.id, ticker: f.name, label: [f.kind, f.issuer].filter(Boolean).join(' · '), cls: 'Renda Fixa', open: active,
      value: active ? f.v.gross : 0, cost: active ? amount : 0, unrealized: active ? gain : 0, realized: active ? 0 : gain,
      dividends: 0, total: gain, withoutDividends: gain, applied: amount, totalPct: amount > 0 ? (gain / amount) * 100 : 0,
      day: null, dayPct: null,
    })
  }
  return out.sort((a, b) => b.total - a.total)
}

export interface ClassResult {
  cls: string
  total: number
  dividends: number
  day: number
  applied: number
}

export function byClass(rows: AssetResult[]): ClassResult[] {
  const m = new Map<string, ClassResult>()
  for (const r of rows) {
    const c = m.get(r.cls) || { cls: r.cls, total: 0, dividends: 0, day: 0, applied: 0 }
    c.total += r.total
    c.dividends += r.dividends
    c.day += r.day || 0
    c.applied += r.applied
    m.set(r.cls, c)
  }
  return [...m.values()].sort((a, b) => b.total - a.total)
}
