import * as XLSX from 'xlsx'
import type { Dividend, DividendType, Transaction } from './types'
import { parseNum } from './format'

export type NewTx = Omit<Transaction, 'id'>
export type NewDiv = Omit<Dividend, 'id'>

export interface ImportResult {
  kind: 'movimentacao' | 'negociacao' | 'desconhecido'
  fileName: string
  transactions: NewTx[]
  dividends: NewDiv[]
  ignored: { line: number; reason: string; text: string }[]
}

const norm = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

function parseDate(v: unknown): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v)
    if (d) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`
  }
  const s = String(v ?? '').trim()
  let m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  if (m) return `${m[3]}-${m[2]}-${m[1]}`
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  return null
}

/** Extrai o código de negociação de "PETR4 - PETROLEO BRASILEIRO S.A." ou "PETR4F" */
export function extractTicker(produto: unknown): string | null {
  const first = String(produto ?? '').split(' - ')[0].trim().toUpperCase()
  const m = first.match(/^([A-Z0-9]{4}\d{1,2})F?$/)
  return m ? m[1] : null
}

function readRows(buf: ArrayBuffer): Record<string, unknown>[] {
  const wb = XLSX.read(buf, { type: 'array', cellDates: true })
  const ws = wb.Sheets[wb.SheetNames[0]]
  const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '' })
  // encontra a linha de cabeçalho
  const hIdx = raw.findIndex((r) => r.some((c) => ['data', 'data do negocio'].includes(norm(c))))
  if (hIdx < 0) return []
  const headers = raw[hIdx].map(norm)
  return raw.slice(hIdx + 1).map((r) => {
    const o: Record<string, unknown> = {}
    headers.forEach((h, i) => (o[h] = r[i]))
    return o
  })
}

function keyer() {
  const seen = new Map<string, number>()
  return (base: string) => {
    const n = (seen.get(base) || 0) + 1
    seen.set(base, n)
    return `${base}|${n}`
  }
}

export async function parseB3File(file: File, tradesFromMovimentacao: boolean): Promise<ImportResult> {
  const rows = readRows(await file.arrayBuffer())
  const res: ImportResult = { kind: 'desconhecido', fileName: file.name, transactions: [], dividends: [], ignored: [] }
  if (!rows.length) return res
  const cols = Object.keys(rows[0])
  const key = keyer()

  if (cols.includes('codigo de negociacao')) {
    res.kind = 'negociacao'
    rows.forEach((r, i) => {
      const date = parseDate(r['data do negocio'])
      const tipo = norm(r['tipo de movimentacao'])
      const ticker = extractTicker(r['codigo de negociacao'])
      const qty = parseNum(r['quantidade'])
      const price = parseNum(r['preco'])
      const inst = String(r['instituicao'] || '').trim()
      if (!date && !ticker) return
      const mercado = norm(r['mercado'])
      if (!date || !ticker || !qty || (tipo !== 'compra' && tipo !== 'venda')) {
        res.ignored.push({ line: i + 1, reason: 'linha não reconhecida', text: Object.values(r).join(' | ') })
        return
      }
      if (mercado.includes('opc') || mercado.includes('termo') || mercado.includes('futuro')) {
        res.ignored.push({ line: i + 1, reason: `mercado "${r['mercado']}" não suportado`, text: Object.values(r).join(' | ') })
        return
      }
      res.transactions.push({
        date, ticker, type: tipo === 'compra' ? 'buy' : 'sell', quantity: qty, price, fees: 0, broker: inst, source: 'b3-negociacao',
        import_key: key(`neg|${date}|${tipo}|${ticker}|${qty}|${price}|${inst}`),
      })
    })
    return res
  }

  if (cols.includes('movimentacao') && cols.includes('produto')) {
    res.kind = 'movimentacao'
    rows.forEach((r, i) => {
      const date = parseDate(r['data'])
      const mov = norm(r['movimentacao'])
      const es = norm(r['entrada/saida'])
      const credit = es.startsWith('cred')
      const ticker = extractTicker(r['produto'])
      const qty = parseNum(r['quantidade'])
      const unit = parseNum(r['preco unitario'])
      const valor = parseNum(r['valor da operacao'])
      const inst = String(r['instituicao'] || '').trim()
      const text = Object.values(r).join(' | ')
      if (!date && !mov) return
      const ign = (reason: string) => res.ignored.push({ line: i + 1, reason, text })
      if (!date) return ign('data inválida')
      if (!ticker) return ign('produto sem código de bolsa (renda fixa/Tesouro: lance em Renda Fixa)')
      const base = `mov|${date}|${mov}|${es}|${ticker}|${qty}|${valor}|${inst}`

      const div = (type: DividendType) => {
        if (!credit) return ign('lançamento de débito de provento ignorado')
        if (!valor) return ign('provento sem valor (ainda não pago?)')
        res.dividends.push({ date, ticker, type, amount: valor, broker: inst, source: 'b3-movimentacao', import_key: key(base) })
      }
      const tx = (t: NewTx['type'], price: number) =>
        res.transactions.push({ date, ticker, type: t, quantity: qty, price, fees: 0, broker: inst, source: 'b3-movimentacao', import_key: key(base) })

      if (mov === 'transferencia - liquidacao' || mov === 'compra' || mov === 'venda') {
        if (!tradesFromMovimentacao) return ign('compra/venda ignorada (use o arquivo de Negociação)')
        if (!qty) return ign('sem quantidade')
        const price = unit || (qty ? valor / qty : 0)
        return tx(credit ? 'buy' : 'sell', price)
      }
      if (mov.startsWith('dividendo')) return div('Dividendo')
      if (mov.includes('juros sobre capital')) return div('JCP')
      if (mov.startsWith('rendimento')) return div('Rendimento')
      if (mov.startsWith('amortizacao')) return div('Amortização')
      if (mov.startsWith('reembolso') || mov.startsWith('restituicao')) return div('Outro')
      if (mov === 'desdobro' || mov.startsWith('bonificacao')) {
        if (!credit || !qty) return ign('evento sem quantidade creditada')
        return tx('bonus', mov === 'desdobro' ? 0 : unit)
      }
      if (mov.startsWith('leilao de fracao')) {
        if (!qty || !valor) return ign('leilão sem valor')
        return tx('sell', valor / qty)
      }
      if (mov.startsWith('grupamento')) return ign('grupamento: lance manualmente em Lançamentos informando o fator')
      ign(`movimentação "${r['movimentacao']}" não altera a carteira`)
    })
    return res
  }
  return res
}
