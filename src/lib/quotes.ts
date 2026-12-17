import type { Quote } from './types'

const KEY = 'mc_quotes'
const TTL = 20 * 60 * 1000

export function cachedQuotes(): Record<string, Quote> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}

async function fetchOne(ticker: string, token: string | null | undefined, crypto: boolean): Promise<Quote | null> {
  const tk = token ? `token=${encodeURIComponent(token)}` : ''
  const url = crypto
    ? `https://brapi.dev/api/v2/crypto?coin=${encodeURIComponent(ticker)}&currency=BRL${tk ? '&' + tk : ''}`
    : `https://brapi.dev/api/quote/${encodeURIComponent(ticker)}${tk ? '?' + tk : ''}`
  const r = await fetch(url)
  if (!r.ok) return null
  const j = await r.json()
  const q = crypto ? j?.coins?.[0] : j?.results?.[0]
  if (!q || typeof q.regularMarketPrice !== 'number') return null
  return {
    price: q.regularMarketPrice,
    changePct: q.regularMarketChangePercent,
    name: q.longName || q.shortName || q.coinName,
    time: Date.now(),
  }
}

function save(cache: Record<string, Quote>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    /* sem espaço: segue só em memória */
  }
}

/** Dólar (USD→BRL): AwesomeAPI (grátis, sem token); brapi como reserva */
export async function fetchUsdBrl(token: string | null | undefined): Promise<Quote | null> {
  const cache = cachedQuotes()
  const c = cache.USDBRL
  if (c && Date.now() - c.time < TTL) return c
  let q: Quote | null = null
  try {
    const r = await fetch('https://economia.awesomeapi.com.br/json/last/USD-BRL')
    const v = r.ok ? (await r.json())?.USDBRL : null
    const price = Number(v?.bid)
    if (price > 0) q = { price, changePct: Number(v?.pctChange) || undefined, name: 'Dólar', time: Date.now() }
  } catch {
    /* tenta a brapi */
  }
  if (!q && token) {
    try {
      const r = await fetch(`https://brapi.dev/api/v2/currency?currency=USD-BRL&token=${encodeURIComponent(token)}`)
      const v = r.ok ? (await r.json())?.currency?.[0] : null
      const price = Number(v?.bidPrice ?? v?.regularMarketPrice)
      if (price > 0) q = { price, changePct: Number(v?.percentageChange) || undefined, name: 'Dólar', time: Date.now() }
    } catch {
      /* fica com o cache */
    }
  }
  if (!q) return c || null
  cache.USDBRL = q
  save(cache)
  return q
}

/** Lista completa da B3 (ações, FIIs, BDRs, ETFs) numa só consulta; não exige token */
async function fetchB3List(token: string | null | undefined): Promise<Map<string, Quote>> {
  const out = new Map<string, Quote>()
  const tk = token ? `&token=${encodeURIComponent(token)}` : ''
  for (let page = 1, pages = 1; page <= pages && page <= 5; page++) {
    const r = await fetch(`https://brapi.dev/api/quote/list?limit=10000&page=${page}${tk}`)
    if (!r.ok) break
    const j = await r.json()
    pages = Number(j?.totalPages) || 1
    for (const s of j?.stocks || []) {
      if (s?.stock && typeof s.close === 'number' && s.close > 0)
        out.set(String(s.stock).toUpperCase(), { price: s.close, changePct: typeof s.change === 'number' ? s.change : undefined, name: s.name, time: Date.now() })
    }
  }
  return out
}

/** Ações e ETFs dos EUA: arquivo publicado junto com o site, atualizado pelo GitHub Actions (fonte: Nasdaq) */
async function fetchUsList(): Promise<Map<string, Quote>> {
  const out = new Map<string, Quote>()
  const r = await fetch('./data/us-quotes.json', { cache: 'no-cache' })
  if (!r.ok) return out
  const j = await r.json()
  const time = Date.parse(j?.updatedAt) || Date.now()
  for (const [k, v] of Object.entries<any>(j?.q || {})) out.set(k, { price: v[0], changePct: v[1], time })
  return out
}

export type QuoteItem = { ticker: string; market: 'b3' | 'us' | 'crypto' }

/** Busca cotações com cache local de 20 min. B3 e EUA vêm em lote, sem token; cripto e o que faltar vão ativo por ativo (com token). */
export async function fetchQuotes(
  items: QuoteItem[],
  token: string | null | undefined,
  force = false,
  onUpdate?: (q: Record<string, Quote>) => void,
) {
  const cache = cachedQuotes()
  const fresh = (t: string) => !force && cache[t] && Date.now() - cache[t].time < TTL
  const pending = items.filter((i) => !fresh(i.ticker))
  const missing: QuoteItem[] = []

  const b3 = pending.filter((i) => i.market === 'b3')
  if (b3.length) {
    const list = await fetchB3List(token).catch(() => new Map<string, Quote>())
    for (const i of b3) {
      const q = list.get(i.ticker)
      if (q) cache[i.ticker] = q
      else missing.push(i)
    }
  }
  const us = pending.filter((i) => i.market === 'us')
  if (us.length) {
    const list = await fetchUsList().catch(() => new Map<string, Quote>())
    for (const i of us) {
      const q = list.get(i.ticker)
      // o arquivo é atualizado uma vez por dia; guarda com a hora de agora para não reler a cada tela
      if (q) cache[i.ticker] = { ...q, time: Date.now() }
      else missing.push(i)
    }
  }
  save(cache)
  onUpdate?.({ ...cache })

  const errors: string[] = []
  for (const i of [...missing, ...pending.filter((p) => p.market === 'crypto')]) {
    if (!token) {
      errors.push(i.ticker)
      continue
    }
    try {
      const q = await fetchOne(i.ticker, token, i.market === 'crypto')
      if (q) {
        cache[i.ticker] = q
        save(cache)
        onUpdate?.({ ...cache })
      } else errors.push(i.ticker)
    } catch {
      errors.push(i.ticker)
    }
  }
  return { quotes: cache, errors }
}
