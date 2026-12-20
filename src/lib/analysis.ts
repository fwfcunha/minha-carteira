import { classOf } from './portfolio'
import { isManualDividend, dividendClass, type FiHolding, type Holding } from './store'
import { USD_CLASSES, type AssetInfo, type Dividend, type Transaction } from './types'

/**
 * Lucro de um ativo pelo dinheiro que entrou e saiu:
 * lucro = valor de hoje + vendas recebidas + proventos recebidos − tudo o que foi aplicado
 */
export interface AssetResult {
  key: string
  ticker: string
  label: string
  cls: string
  open: boolean
  /** tudo o que foi aplicado (compras + taxas, entradas por conversão) */
  applied: number
  /** valor de mercado hoje (0 se já vendido) */
  value: number
  /** dinheiro recebido nas vendas (já sem taxas) e resgates */
  received: number
  /** dividendos, JCP, rendimentos, juros e amortizações recebidos */
  dividends: number
  /** value + received + dividends − applied */
  total: number
  /** lucro sem os proventos, para mostrar o efeito deles */
  withoutDividends: number
  totalPct: number
  /** variação de hoje em reais e em % (só ativos com cotação do dia) */
  day: number | null
  dayPct: number | null
}

/** Provento lançado à mão sem ativo correspondente: não há valor aplicado para descontar, então fica fora do lucro */
export interface ManualEntry {
  ticker: string
  cls: string
  amount: number
}

export interface Analysis {
  rows: AssetResult[]
  manual: ManualEntry[]
  /** ativos com proventos maiores que o aplicado: provável erro nos dados importados */
  suspicious: AssetResult[]
}

export function analyze(params: {
  transactions: Transaction[]
  dividends: Dividend[]
  holdings: Holding[]
  fiHoldings: FiHolding[]
  assets: Map<string, AssetInfo>
  usdBrl: number
  today: string
}): Analysis {
  const { transactions, dividends, holdings, fiHoldings, assets, usdBrl, today } = params
  const byTicker = new Map(holdings.map((h) => [h.ticker, h]))

  const flows = new Map<string, { applied: number; received: number }>()
  for (const t of transactions) {
    const k = t.ticker.toUpperCase()
    const f = flows.get(k) || { applied: 0, received: 0 }
    const gross = Number(t.quantity) * Number(t.price)
    const fees = Number(t.fees || 0)
    if (t.type === 'buy') f.applied += gross + fees
    else if (t.type === 'conv_in') f.applied += gross
    else if (t.type === 'sell') f.received += gross - fees
    else if (t.type === 'conv_out') f.received += gross
    flows.set(k, f)
  }
  for (const h of holdings) if (!flows.has(h.ticker)) flows.set(h.ticker, { applied: 0, received: 0 })

  const divs = new Map<string, number>()
  const manual = new Map<string, ManualEntry>()
  for (const d of dividends) {
    if (d.date > today) continue
    const k = d.ticker.toUpperCase()
    const amount = Number(d.amount) || 0
    if (!flows.has(k) && isManualDividend(d)) {
      const m = manual.get(k) || { ticker: d.ticker, cls: dividendClass(d, assets), amount: 0 }
      m.amount += amount
      manual.set(k, m)
      continue
    }
    divs.set(k, (divs.get(k) || 0) + amount)
  }

  const rows: AssetResult[] = []
  for (const [t, f] of flows) {
    const c = classOf(t, assets)
    const fx = USD_CLASSES.has(c) ? usdBrl : 1
    const h = byTicker.get(t)
    const applied = f.applied * fx
    const received = f.received * fx
    const value = h?.value || 0
    const dv = divs.get(t) || 0
    const total = value + received + dv - applied
    rows.push({
      key: t, ticker: t, label: h?.name || assets.get(t)?.name || '', cls: c, open: !!h,
      applied, value, received, dividends: dv, total, withoutDividends: total - dv,
      totalPct: applied > 0 ? (total / applied) * 100 : 0,
      day: h && h.changePct != null ? h.value - h.value / (1 + h.changePct / 100) : null,
      dayPct: h?.changePct ?? null,
    })
  }
  // proventos de ativos que nunca tiveram transação registrada (não manuais)
  for (const [t, amount] of divs) {
    if (flows.has(t)) continue
    rows.push({
      key: 'div:' + t, ticker: t, label: '', cls: classOf(t, assets), open: false,
      applied: 0, value: 0, received: 0, dividends: amount, total: amount, withoutDividends: 0, totalPct: 0, day: null, dayPct: null,
    })
  }

  // renda fixa: o que vale hoje (ou o que foi resgatado) menos o aplicado
  for (const f of fiHoldings) {
    const applied = Number(f.amount) || 0
    const active = f.v.status === 'ativo'
    const value = active ? f.v.gross : 0
    const received = active ? 0 : f.v.gross
    const total = value + received - applied
    rows.push({
      key: 'fi:' + f.id, ticker: f.name, label: [f.kind, f.issuer].filter(Boolean).join(' · '),
      cls: /tesouro/i.test(`${f.kind} ${f.name}`) ? 'Tesouro' : 'Renda Fixa', open: active,
      applied, value, received, dividends: 0, total, withoutDividends: total,
      totalPct: applied > 0 ? (total / applied) * 100 : 0, day: null, dayPct: null,
    })
  }

  rows.sort((a, b) => b.total - a.total)
  return {
    rows,
    manual: [...manual.values()].sort((a, b) => b.amount - a.amount),
    suspicious: rows.filter((r) => r.dividends > 0 && r.dividends > Math.max(r.applied, 1)),
  }
}

export interface ClassResult {
  cls: string
  total: number
  dividends: number
  day: number
  applied: number
  /** aplicado − vendas e resgates: dinheiro que ainda está investido */
  net: number
}

export function byClass(rows: AssetResult[]): ClassResult[] {
  const m = new Map<string, ClassResult>()
  for (const r of rows) {
    const c = m.get(r.cls) || { cls: r.cls, total: 0, dividends: 0, day: 0, applied: 0, net: 0 }
    c.total += r.total
    c.dividends += r.dividends
    c.day += r.day || 0
    c.applied += r.applied
    c.net += r.applied - r.received
    m.set(r.cls, c)
  }
  return [...m.values()].sort((a, b) => b.total - a.total)
}
