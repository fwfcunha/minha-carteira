// Baixa o arquivo diário de cotações da B3 (COTAHIST, público e gratuito) do último pregão
// e grava em public/data/options.json as opções de compra (calls) que vencem nos próximos ~70 dias,
// agrupadas pelo ativo-objeto. São dados de mercado públicos: nada da carteira vai para o repositório.
import { mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const OUT = 'public/data/options.json'
const DAYS_AHEAD = 70

const pad = (n) => String(n).padStart(2, '0')
const num = (s, dec = 2) => Number(s) / 10 ** dec
const isoDate = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`

async function download(d) {
  const name = `COTAHIST_D${pad(d.getUTCDate())}${pad(d.getUTCMonth() + 1)}${d.getUTCFullYear()}.ZIP`
  const url = `https://bvmf.bmfbovespa.com.br/InstDados/SerHist/${name}`
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(90000) })
      if (r.status === 404) return null
      if (r.ok) {
        const buf = Buffer.from(await r.arrayBuffer())
        // a B3 devolve uma página HTML (e não 404) quando o arquivo do dia ainda não existe
        if (buf.subarray(0, 2).toString() !== 'PK') return null
        const file = join(tmpdir(), name)
        await writeFile(file, buf)
        return execFileSync('unzip', ['-p', file], { maxBuffer: 512 * 1024 * 1024 }).toString('latin1')
      }
      console.warn(url, r.status)
    } catch (e) {
      console.warn(url, e.message)
    }
    await new Promise((res) => setTimeout(res, 4000 * (i + 1)))
  }
  return null
}

/** Layout do COTAHIST (posições começando em 1), conforme o manual da B3 */
function parse(line) {
  const f = (a, b) => line.slice(a - 1, b)
  const fat = Number(f(211, 217)) || 1
  return {
    date: isoDate(f(3, 10)),
    bdi: f(11, 12),
    code: f(13, 24).trim(),
    market: f(25, 27),
    spec: f(40, 49).trim().replace(/\s+/g, ' '),
    close: num(f(109, 121)) / fat,
    bid: num(f(122, 134)) / fat,
    ask: num(f(135, 147)) / fat,
    trades: Number(f(148, 152)),
    volume: num(f(171, 188)),
    strike: num(f(189, 201)),
    expiry: isoDate(f(203, 210)),
  }
}

async function main() {
  let text = null
  const d = new Date()
  for (let i = 0; i < 10 && !text; i++, d.setUTCDate(d.getUTCDate() - 1)) {
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue
    text = await download(d)
  }
  if (!text) throw new Error('nenhum arquivo COTAHIST nos últimos 10 dias')

  const rows = text.split(/\r?\n/).filter((l) => l.startsWith('01')).map(parse)
  const date = rows[0]?.date
  const limit = new Date(Date.parse(date) + DAYS_AHEAD * 864e5).toISOString().slice(0, 10)

  // ativo à vista (ação no lote padrão ou ETF) por raiz do código + especificação: é assim que a opção aponta o ativo-objeto
  const stocks = new Map()
  for (const r of rows) {
    if (r.market !== '010' || (r.bdi !== '02' && r.bdi !== '14')) continue
    stocks.set(r.code.slice(0, 4) + '|' + r.spec, r)
  }

  const calls = {}
  const spot = {}
  let n = 0
  for (const r of rows) {
    if (r.market !== '070' || r.expiry < date || r.expiry > limit) continue
    const st = stocks.get(r.code.slice(0, 4) + '|' + r.spec)
    if (!st) continue
    spot[st.code] = st.close
    ;(calls[st.code] ||= []).push([r.code, r.strike, r.expiry, r.close, r.bid, r.ask, r.trades, Math.round(r.volume)])
    n++
  }
  if (n < 500) throw new Error('poucas opções: ' + n)
  for (const k of Object.keys(calls)) calls[k].sort((a, b) => a[2].localeCompare(b[2]) || a[1] - b[1])

  await mkdir('public/data', { recursive: true })
  await writeFile(OUT, JSON.stringify({ updatedAt: new Date().toISOString(), date, spot, calls }))
  console.log('opções de compra:', n, 'ativos:', Object.keys(calls).length, 'pregão:', date)
}

try {
  await main()
} catch (e) {
  console.warn('B3 indisponível (' + e.message + '); reaproveitando as opções já publicadas')
  const prev = process.env.PAGES_URL && (await fetch(process.env.PAGES_URL + 'data/options.json').catch(() => null))
  if (!prev || !prev.ok) throw e
  await mkdir('public/data', { recursive: true })
  await writeFile(OUT, await prev.text())
}
