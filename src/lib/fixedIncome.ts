import type { FixedIncome } from './types'

export interface Indices {
  updatedAt?: string
  cdi: [string, number][] // [YYYY-MM-DD, % ao dia]
  selic: [string, number][]
  ipca: [string, number][] // [YYYY-MM, % no mês]
}

export const EMPTY_INDICES: Indices = { cdi: [], selic: [], ipca: [] }

export const INDEXER_LABEL: Record<string, string> = {
  PRE: 'Prefixado',
  CDI: '% do CDI',
  CDI_SPREAD: 'CDI + taxa',
  IPCA: 'IPCA + taxa',
  SELIC: 'Selic + taxa',
}

export const FI_KINDS = ['CDB', 'LCI', 'LCA', 'LCD', 'LC', 'RDB', 'Tesouro Direto', 'Debênture', 'CRI', 'CRA', 'Poupança', 'Fundo', 'Previdência', 'Outro']
export const EXEMPT_KINDS = new Set(['LCI', 'LCA', 'LCD', 'CRI', 'CRA', 'Poupança'])

function weekdaysBetween(fromExcl: string, toExcl: string) {
  // dias úteis aproximados (seg-sex) entre duas datas, sem incluir as pontas
  let n = 0
  const d = new Date(fromExcl + 'T12:00:00Z')
  const end = new Date(toExcl + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + 1)
  while (d < end) {
    const wd = d.getUTCDay()
    if (wd !== 0 && wd !== 6) n++
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return n
}

/** fator acumulado de uma série diária (% a.d.) em [start, end) com multiplicador; extrapola dias sem dado */
function dailyFactor(series: [string, number][], start: string, end: string, mult: number) {
  let f = 1
  let du = 0
  for (const [d, r] of series) {
    if (d < start) continue
    if (d >= end) break
    f *= 1 + (r / 100) * mult
    du++
  }
  const last = series[series.length - 1]
  if (last && last[0] < end) {
    // série desatualizada: usa a última taxa conhecida para os dias úteis faltantes
    const from = last[0] >= start ? last[0] : addDays(start, -1)
    const missing = weekdaysBetween(from, end)
    for (let i = 0; i < missing; i++) f *= 1 + (last[1] / 100) * mult
    du += missing
  }
  return { f, du }
}

function addDays(d: string, n: number) {
  const x = new Date(d + 'T12:00:00Z')
  x.setUTCDate(x.getUTCDate() + n)
  return x.toISOString().slice(0, 10)
}

export function daysBetween(a: string, b: string) {
  return Math.round((new Date(b + 'T12:00:00Z').getTime() - new Date(a + 'T12:00:00Z').getTime()) / 86400000)
}

export function irRate(days: number) {
  if (days <= 180) return 22.5
  if (days <= 360) return 20
  if (days <= 720) return 17.5
  return 15
}

export interface FiValue {
  gross: number
  net: number
  profit: number
  ir: number
  irRate: number
  du: number
  status: 'ativo' | 'vencido' | 'resgatado'
  manual: boolean
}

export function valueFixedIncome(fi: FixedIncome, idx: Indices, asOf: string): FiValue {
  const v = modelValue(fi, idx, asOf)
  // calibra pelo valor que o Status Invest informou na importação: parte dele e aplica só a variação do índice desde então
  const rv = Number(fi.ref_value)
  if (v.status === 'ativo' && !v.manual && rv > 0 && fi.ref_date && fi.ref_date <= asOf && fi.ref_date >= fi.start_date) {
    const atRef = modelValue(fi, idx, fi.ref_date).gross
    const gross = atRef > 0 ? rv * (v.gross / atRef) : rv
    return withTax(fi, gross, v.status, v.du, false, asOf)
  }
  return v
}

function withTax(fi: FixedIncome, gross: number, status: FiValue['status'], du: number, manual: boolean, end: string): FiValue {
  const amount = Number(fi.amount)
  const profit = gross - amount
  const ir = fi.tax_exempt ? 0 : irRate(daysBetween(fi.start_date, end))
  const irValue = Math.max(0, profit) * (ir / 100)
  return { gross, net: gross - irValue, profit, ir: irValue, irRate: ir, du, status, manual }
}

function modelValue(fi: FixedIncome, idx: Indices, asOf: string): FiValue {
  const amount = Number(fi.amount)
  const rate = Number(fi.rate) || 0
  let end = asOf
  let status: FiValue['status'] = 'ativo'
  if (fi.redeemed_at && fi.redeemed_at <= asOf) {
    end = fi.redeemed_at
    status = 'resgatado'
  } else if (fi.maturity_date && fi.maturity_date < asOf) {
    // no dia do vencimento a aplicação ainda conta como ativa (o resgate cai no fim do dia)
    end = fi.maturity_date
    status = 'vencido'
  }
  const start = fi.start_date
  let gross = amount
  let du = 0
  const manual = fi.current_value_override != null && status === 'ativo'

  if (status === 'resgatado' && fi.redeemed_amount != null) {
    gross = Number(fi.redeemed_amount)
  } else if (manual) {
    gross = Number(fi.current_value_override)
  } else {
    const base = dailyFactor(idx.cdi, start, end, 1)
    du = base.du
    switch (fi.indexer) {
      case 'PRE':
        gross = amount * Math.pow(1 + rate / 100, du / 252)
        break
      case 'CDI':
        gross = amount * dailyFactor(idx.cdi, start, end, rate / 100).f
        break
      case 'CDI_SPREAD':
        gross = amount * base.f * Math.pow(1 + rate / 100, du / 252)
        break
      case 'SELIC': {
        const s = idx.selic.length ? dailyFactor(idx.selic, start, end, 1).f : base.f
        gross = amount * s * Math.pow(1 + rate / 100, du / 252)
        break
      }
      case 'IPCA': {
        // IPCA mensal: considera os meses fechados a partir do mês da aplicação (aproximação sem pró-rata)
        let f = 1
        const sm = start.slice(0, 7)
        const em = end.slice(0, 7)
        for (const [m, v] of idx.ipca) if (m >= sm && m < em) f *= 1 + v / 100
        gross = amount * f * Math.pow(1 + rate / 100, du / 252)
        break
      }
    }
  }
  const profit = gross - amount
  const days = daysBetween(start, end)
  const ir = fi.tax_exempt ? 0 : irRate(days)
  const irValue = status === 'resgatado' && fi.redeemed_amount != null ? 0 : Math.max(0, profit) * (ir / 100)
  return { gross, net: gross - irValue, profit, ir: irValue, irRate: ir, du, status, manual }
}

/** CDI acumulado (%) entre duas datas */
export function cdiAccum(idx: Indices, start: string, end: string) {
  return (dailyFactor(idx.cdi, start, end, 1).f - 1) * 100
}

let cache: Promise<Indices> | null = null
const IDX_KEY = 'mc_indices'
/** Índices do BC publicados com o site; guarda a última cópia boa no navegador para nunca ficar sem eles */
export function loadIndices(): Promise<Indices> {
  if (!cache)
    cache = fetch('./data/indices.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((j: Indices | null) => {
        if (j && j.cdi?.length > 100) {
          try {
            localStorage.setItem(IDX_KEY, JSON.stringify(j))
          } catch {
            /* sem espaço */
          }
          return j
        }
        try {
          const saved = JSON.parse(localStorage.getItem(IDX_KEY) || 'null')
          if (saved?.cdi?.length) return saved as Indices
        } catch {
          /* ignora */
        }
        return EMPTY_INDICES
      })
  return cache
}
