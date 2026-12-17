// Baixa o último preço de todas as ações e ETFs listados nos EUA (screener público da Nasdaq)
// e grava public/data/us-quotes.json. São dados de mercado públicos: nada da carteira vai para o repositório.
import { mkdir, writeFile } from 'node:fs/promises'

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
  Origin: 'https://www.nasdaq.com',
  Referer: 'https://www.nasdaq.com/',
}
const num = (s) => Number(String(s ?? '').replace(/[$,%\s]/g, ''))

async function get(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(60000) })
      if (r.ok) return await r.json()
      console.warn(url, r.status)
    } catch (e) {
      console.warn(url, e.message)
    }
    await new Promise((r) => setTimeout(r, 3000 * (i + 1)))
  }
  throw new Error('falhou: ' + url)
}

await mkdir('public/data', { recursive: true })
async function reuse(err) {
  console.warn('Nasdaq indisponível (' + err.message + '); reaproveitando as cotações já publicadas')
  const prev = process.env.PAGES_URL && (await fetch(process.env.PAGES_URL + 'data/us-quotes.json').catch(() => null))
  if (!prev || !prev.ok) throw err
  await writeFile('public/data/us-quotes.json', await prev.text())
}
try {
const q = {}
const stocks = await get('https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=25000&download=true')
for (const r of stocks?.data?.rows || []) {
  const p = num(r.lastsale)
  if (r.symbol && p > 0) q[r.symbol.trim().replace('/', '.')] = [p, Math.round(num(r.pctchange) * 100) / 100]
}
const etfs = await get('https://api.nasdaq.com/api/screener/etf?tableonly=true&limit=25000&download=true')
for (const r of etfs?.data?.data?.rows || etfs?.data?.rows || []) {
  const p = num(r.lastSalePrice)
  if (r.symbol && p > 0) q[r.symbol.trim()] = [p, Math.round(num(r.percentageChange) * 100) / 100]
}
const n = Object.keys(q).length
if (n < 1000) throw new Error('poucas cotações: ' + n)
await writeFile('public/data/us-quotes.json', JSON.stringify({ updatedAt: new Date().toISOString(), q }))
console.log('cotações dos EUA:', n)
} catch (e) {
  await reuse(e)
}
