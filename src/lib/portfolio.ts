import type { AssetClass, AssetInfo, Transaction } from './types'

const KNOWN_ETFS = new Set([
  'BOVA11', 'BOVV11', 'BOVX11', 'BOVB11', 'IVVB11', 'SMAL11', 'SMAC11', 'HASH11', 'QBTC11', 'BITH11', 'ETHE11',
  'GOLD11', 'SPXI11', 'NASD11', 'XINA11', 'EURP11', 'ACWI11', 'DIVO11', 'FIND11', 'MATB11', 'ECOO11', 'BBSD11',
  'PIBB11', 'BRAX11', 'IMAB11', 'IRFM11', 'B5P211', 'FIXA11', 'IB5M11', 'LFTS11', 'DEBB11', 'NTNS11', 'TEPP11',
  'WRLD11', 'USDB11', 'XFIX11', 'NDIV11', 'GOVE11', 'BOVS11', 'META11', 'SPXB11', 'TECK11', 'DNAI11', 'JOGO11',
  'NFTS11', 'WEB311', 'SOLH11', 'QETH11', 'DEFI11', 'BITI11', 'ALUG11', 'AGRI11', 'BDIV11', 'B5MB11', 'DIVD11',
])
const UNITS = new Set([
  'TAEE11', 'SANB11', 'KLBN11', 'BPAC11', 'ENGI11', 'ALUP11', 'SAPR11', 'TIET11', 'IGTI11', 'SULA11', 'BIDI11',
  'ITSA11', 'CPLE11', 'BRBI11', 'PPLA11', 'RNEW11', 'AZEV11', 'ENEV11', 'SKYT11', 'ALUP11', 'BPAN11', 'INBR11',
])

export function guessClass(ticker: string): AssetClass {
  const t = ticker.toUpperCase()
  if (KNOWN_ETFS.has(t)) return 'ETF'
  if (UNITS.has(t)) return 'Ação'
  if (/^[A-Z0-9]{4}(32|33|34|35|39)$/.test(t)) return 'BDR'
  if (/^[A-Z]{4}11$/.test(t)) return 'FII'
  if (/^[A-Z0-9]{4}([3-8])$/.test(t)) return 'Ação'
  if (/^[A-Z]{4}(12|13|14|15)$/.test(t)) return 'FII'
  return 'Outro'
}

export function classOf(ticker: string, assets: Map<string, AssetInfo>): AssetClass {
  return (assets.get(ticker)?.class as AssetClass) || guessClass(ticker)
}

export interface Position {
  ticker: string
  qty: number
  cost: number // custo total remanescente (inclui taxas)
  avg: number
  realized: number
  firstDate: string
}

export interface Sale {
  date: string
  ticker: string
  qty: number
  value: number // valor bruto da venda
  costBasis: number
  profit: number // valor - taxas - custo
}

const ORDER: Record<string, number> = { buy: 0, conv_in: 0, bonus: 1, split: 2, inplit: 3, conv_out: 4, sell: 4 }

export function sortTx(txs: Transaction[]) {
  return [...txs].sort((a, b) => a.date.localeCompare(b.date) || ORDER[a.type] - ORDER[b.type])
}

export interface PositionOptions {
  /** data limite (inclusive) */
  until?: string
  /**
   * Preço médio separado por corretora e somado no fim (como o Status Invest faz).
   * Uma transferência entre corretoras (venda numa, compra na outra) passa a valer pelo preço da transferência.
   */
  perBroker?: boolean
  /** Amortizações (FII, redução de capital) reduzem o custo da posição */
  amortizations?: { date: string; ticker: string; amount: number; broker?: string | null }[]
}

interface Lot {
  qty: number
  cost: number
}

/** Calcula posições pelo preço médio (método da Receita) até uma data (inclusive) */
export function computePositions(txs: Transaction[], opts: PositionOptions | string = {}) {
  const o: PositionOptions = typeof opts === 'string' ? { until: opts } : opts
  const { until, perBroker = false } = o
  const pos = new Map<string, Position>()
  const lots = new Map<string, Map<string, Lot>>()
  const sales: Sale[] = []

  type Ev = { date: string; ord: number; tx?: Transaction; am?: { ticker: string; amount: number; broker?: string | null } }
  const evs: Ev[] = sortTx(txs).map((tx, i) => ({ date: tx.date, ord: i, tx }))
  for (const a of o.amortizations || []) evs.push({ date: a.date, ord: 1e9, am: a })
  evs.sort((a, b) => a.date.localeCompare(b.date) || a.ord - b.ord)

  const getPos = (t: string, date: string) => {
    let p = pos.get(t)
    if (!p) {
      p = { ticker: t, qty: 0, cost: 0, avg: 0, realized: 0, firstDate: date }
      pos.set(t, p)
    }
    return p
  }
  const getLot = (t: string, broker?: string | null) => {
    const key = perBroker ? (broker || '').trim().toUpperCase() : ''
    let m = lots.get(t)
    if (!m) lots.set(t, (m = new Map()))
    let l = m.get(key)
    if (!l) m.set(key, (l = { qty: 0, cost: 0 }))
    return l
  }
  const sync = (p: Position) => {
    let q = 0
    let c = 0
    for (const l of lots.get(p.ticker)?.values() || []) {
      q += l.qty
      if (l.qty > 1e-9) c += l.cost
    }
    p.qty = Math.abs(q) <= 1e-9 ? 0 : q
    p.cost = p.qty > 1e-9 ? c : 0
    p.avg = p.qty > 1e-9 ? p.cost / p.qty : 0
  }

  for (const ev of evs) {
    if (until && ev.date > until) break
    if (ev.am) {
      // amortização: devolve capital e reduz o custo (na corretora que recebeu; se não houver posição lá, nas demais)
      const t = ev.am.ticker.toUpperCase()
      const p = pos.get(t)
      const m = lots.get(t)
      if (!p || !m || p.qty <= 1e-9) continue
      let targets = [...m.values()].filter((l) => l.qty > 1e-9)
      const own = perBroker ? m.get((ev.am.broker || '').trim().toUpperCase()) : undefined
      if (own && own.qty > 1e-9) targets = [own]
      const tq = targets.reduce((s, l) => s + l.qty, 0)
      for (const l of targets) l.cost = Math.max(0, l.cost - (Number(ev.am.amount) || 0) * (l.qty / tq))
      sync(p)
      continue
    }
    const tx = ev.tx!
    const t = tx.ticker.toUpperCase()
    const p = getPos(t, tx.date)
    const l = getLot(t, tx.broker)
    const q = Number(tx.quantity) || 0
    const price = Number(tx.price) || 0
    const fees = Number(tx.fees) || 0
    switch (tx.type) {
      case 'buy':
      case 'conv_in': {
        if (p.qty <= 1e-9) p.firstDate = tx.date
        // se havia venda a descoberto (venda maior que a posição registrada), a compra primeiro zera essa diferença
        const cover = l.qty < 0 ? Math.min(q, -l.qty) : 0
        l.qty += q
        l.cost += q > 0 ? ((q - cover) / q) * (q * price + fees) : 0
        break
      }
      case 'sell': {
        const avg = l.qty > 0 ? l.cost / l.qty : 0
        const sold = Math.min(q, Math.max(l.qty, 0))
        const basis = avg * sold
        const value = q * price
        const profit = value - fees - basis
        p.realized += profit
        l.cost -= basis
        l.qty -= q
        if (l.qty <= 1e-9) l.cost = 0
        if (Math.abs(l.qty) <= 1e-9) l.qty = 0
        sales.push({ date: tx.date, ticker: t, qty: q, value, costBasis: basis, profit })
        break
      }
      case 'conv_out': {
        // conversão/incorporação: o ativo sai pelo custo, sem lucro ou prejuízo
        const avg = l.qty > 0 ? l.cost / l.qty : 0
        l.cost -= avg * Math.min(q, Math.max(l.qty, 0))
        l.qty -= q
        if (l.qty <= 1e-9) {
          l.qty = 0
          l.cost = 0
        }
        break
      }
      case 'split':
        if (q > 0) for (const x of lots.get(t)!.values()) x.qty *= q
        break
      case 'inplit':
        if (q > 0) for (const x of lots.get(t)!.values()) x.qty /= q
        break
      case 'bonus':
        l.qty += q
        l.cost += q * price
        break
    }
    sync(p)
  }
  return { positions: [...pos.values()], sales }
}

/** Amortizações a partir da lista de proventos (só as já pagas) */
export function amortizationsOf(divs: { date: string; ticker: string; type: string; amount: number; broker?: string | null }[]) {
  const today = new Date().toISOString().slice(0, 10)
  return divs.filter((d) => d.type === 'Amortização' && d.date <= today)
}

export const TX_LABEL: Record<string, string> = {
  buy: 'Compra',
  sell: 'Venda',
  split: 'Desdobramento',
  inplit: 'Grupamento',
  bonus: 'Bonificação',
  conv_in: 'Conversão (entrada)',
  conv_out: 'Conversão (saída)',
}

/** Classes que entram na apuração mensal de IR (Tesouro e fundos têm IR retido na fonte; exterior tem apuração anual) */
const IR_CLASSES = new Set(['Ação', 'FII', 'Fiagro', 'ETF', 'BDR', 'Outro'])

// ---------------- Imposto de Renda (renda variável, operações comuns) ----------------
export interface IrMonth {
  month: string // YYYY-MM
  salesAcoes: number
  profitAcoes: number
  exemptAcoes: boolean
  profitOutros: number // BDR, ETF, Exterior e demais (15%, sem isenção)
  profitFii: number // FII/Fiagro (20%)
  baseComum: number
  baseFii: number
  lossComum: number // prejuízo acumulado após o mês
  lossFii: number
  darfComum: number
  darfFii: number
  darf: number
}

export function computeIR(
  txs: Transaction[],
  assets: Map<string, AssetInfo>,
  amortizations: PositionOptions['amortizations'] = [],
): IrMonth[] {
  const { sales } = computePositions(txs, { amortizations })
  const byMonth = new Map<string, IrMonth>()
  for (const s of sales) {
    if (!IR_CLASSES.has(classOf(s.ticker, assets))) continue
    const m = s.date.slice(0, 7)
    let r = byMonth.get(m)
    if (!r) {
      r = { month: m, salesAcoes: 0, profitAcoes: 0, exemptAcoes: true, profitOutros: 0, profitFii: 0, baseComum: 0, baseFii: 0, lossComum: 0, lossFii: 0, darfComum: 0, darfFii: 0, darf: 0 }
      byMonth.set(m, r)
    }
    const c = classOf(s.ticker, assets)
    if (c === 'Ação') {
      r.salesAcoes += s.value
      r.profitAcoes += s.profit
    } else if (c === 'FII' || c === 'Fiagro') r.profitFii += s.profit
    else r.profitOutros += s.profit
  }
  const months = [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month))
  let lossC = 0
  let lossF = 0
  for (const r of months) {
    r.exemptAcoes = r.salesAcoes <= 20000
    let base = (r.exemptAcoes ? Math.min(r.profitAcoes, 0) : r.profitAcoes) + r.profitOutros
    if (base > 0) {
      const used = Math.min(base, lossC)
      base -= used
      lossC -= used
    } else {
      lossC += -base
      base = 0
    }
    r.baseComum = base
    r.lossComum = lossC
    r.darfComum = base * 0.15

    let bf = r.profitFii
    if (bf > 0) {
      const used = Math.min(bf, lossF)
      bf -= used
      lossF -= used
    } else {
      lossF += -bf
      bf = 0
    }
    r.baseFii = bf
    r.lossFii = lossF
    r.darfFii = bf * 0.2
    r.darf = r.darfComum + r.darfFii
  }
  return months
}
