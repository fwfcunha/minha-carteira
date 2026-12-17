const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const num = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 8 })
const pct = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const fmtBRL = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : brl.format(v))
const usd = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD' })
export const fmtMoney = (v: number | null | undefined, cur: 'BRL' | 'USD' = 'BRL') =>
  v == null || !isFinite(v) ? '—' : cur === 'USD' ? usd.format(v) : brl.format(v)
export const fmtK = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1).replace('.', ',')} mi` : `${Math.round(v / 1000)} mil`)
export const fmtNum = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : num.format(v))
export const fmtPct = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : pct.format(v) + '%')
export const fmtDate = (d: string | null | undefined) => {
  if (!d) return '—'
  const [y, m, day] = d.slice(0, 10).split('-')
  return `${day}/${m}/${y}`
}
export const today = () => new Date().toISOString().slice(0, 10)
export const cls = (v: number) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '')

/** Converte "1.234,56" ou "1234.56" ou número em number */
export function parseNum(v: unknown): number {
  if (typeof v === 'number') return v
  if (v == null) return 0
  let s = String(v).trim().replace(/R\$\s?/g, '').replace(/\s/g, '')
  if (s === '' || s === '-') return 0
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  const n = Number(s)
  return isNaN(n) ? 0 : n
}

export const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
