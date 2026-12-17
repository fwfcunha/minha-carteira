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

/** Calcula posições pelo preço médio (método da Receita) até uma data (inclusive) */
export function computePositions(txs: Transaction[], until?: string) {
  const pos = new Map<string, Position>()
  const sales: Sale[] = []
  for (const tx of sortTx(txs)) {
    if (until && tx.date > until) break
    const t = tx.ticker.toUpperCase()
    let p = pos.get(t)
    if (!p) {
      p = { ticker: t, qty: 0, cost: 0, avg: 0, realized: 0, firstDate: tx.date }
      pos.set(t, p)
    }
    const q = Number(tx.quantity) || 0
    const price = Number(tx.price) || 0
    const fees = Number(tx.fees) || 0
    switch (tx.type) {
      case 'buy':
      case 'conv_in': {
        if (p.qty <= 1e-9) p.firstDate = tx.date
        // se havia venda a descoberto (venda maior que a posição registrada), a compra primeiro zera essa diferença
        const cover = p.qty < 0 ? Math.min(q, -p.qty) : 0
        p.qty += q
        p.cost += q > 0 ? ((q - cover) / q) * (q * price + fees) : 0
        break
      }
      case 'sell': {
        const avg = p.qty > 0 ? p.cost / p.qty : 0
        const sold = Math.min(q, Math.max(p.qty, 0))
        const basis = avg * sold
        const value = q * price
        const profit = value - fees - basis
        p.realized += profit
        p.cost -= basis
        p.qty -= q
        if (p.qty <= 1e-9) p.cost = 0
        if (Math.abs(p.qty) <= 1e-9) p.qty = 0
        sales.push({ date: tx.date, ticker: t, qty: q, value, costBasis: basis, profit })
        break
      }
      case 'conv_out': {
        // conversão/incorporação: o ativo sai pelo custo, sem lucro ou prejuízo
        const avg = p.qty > 0 ? p.cost / p.qty : 0
        p.cost -= avg * Math.min(q, Math.max(p.qty, 0))
        p.qty -= q
        if (p.qty <= 1e-9) {
          p.qty = 0
          p.cost = 0
        }
        break
      }
      case 'split':
        if (q > 0) p.qty *= q
        break
      case 'inplit':
        if (q > 0) p.qty /= q
        break
      case 'bonus':
        p.qty += q
        p.cost += q * price
        break
    }
    p.avg = p.qty > 1e-9 ? p.cost / p.qty : 0
  }
  return { positions: [...pos.values()], sales }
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

export function computeIR(txs: Transaction[], assets: Map<string, AssetInfo>): IrMonth[] {
  const { sales } = computePositions(txs)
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
