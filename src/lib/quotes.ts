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

/** Cotação do dólar (USD→BRL) pela brapi; guardada no cache com a chave USDBRL */
export async function fetchUsdBrl(token: string | null | undefined): Promise<Quote | null> {
  const cache = cachedQuotes()
  const c = cache.USDBRL
  if (c && Date.now() - c.time < TTL) return c
  try {
    const tk = token ? `&token=${encodeURIComponent(token)}` : ''
    const r = await fetch(`https://brapi.dev/api/v2/currency?currency=USD-BRL${tk}`)
    if (!r.ok) return c || null
    const j = await r.json()
    const v = j?.currency?.[0]
    const price = Number(v?.bidPrice ?? v?.regularMarketPrice)
    if (!(price > 0)) return c || null
    const q: Quote = { price, changePct: Number(v?.percentageChange) || undefined, name: 'Dólar', time: Date.now() }
    cache.USDBRL = q
    localStorage.setItem(KEY, JSON.stringify(cache))
    return q
  } catch {
    return c || null
  }
}

/** Busca cotações na brapi.dev, uma por vez (limite do plano gratuito), com cache local de 20 min */
export async function fetchQuotes(
  items: { ticker: string; crypto: boolean }[],
  token: string | null | undefined,
  force = false,
  onUpdate?: (q: Record<string, Quote>) => void,
) {
  const cache = cachedQuotes()
  const errors: string[] = []
  for (const { ticker, crypto } of items) {
    const c = cache[ticker]
    if (!force && c && Date.now() - c.time < TTL) continue
    try {
      const q = await fetchOne(ticker, token, crypto)
      if (q) {
        cache[ticker] = q
        localStorage.setItem(KEY, JSON.stringify(cache))
        onUpdate?.({ ...cache })
      } else errors.push(ticker)
    } catch {
      errors.push(ticker)
    }
  }
  return { quotes: cache, errors }
}
