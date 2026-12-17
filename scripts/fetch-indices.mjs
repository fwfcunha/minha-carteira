// Baixa CDI (série 12), Selic (série 11) e IPCA (série 433) da API SGS do Banco Central
// e grava em public/data/indices.json. Executado pela automação do GitHub antes de cada publicação.
import { writeFile, mkdir } from 'node:fs/promises'

const BASE = 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.'
const START_YEAR = Number(process.env.INDICES_START_YEAR || 2010)

const fmt = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
const iso = (s) => s.split('/').reverse().join('-')

async function get(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' } })
      if (r.ok) return await r.json()
      console.warn('HTTP', r.status, url)
    } catch (e) {
      console.warn('falha', e.message, url)
    }
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)))
  }
  throw new Error('não foi possível baixar ' + url)
}

// séries diárias: a API limita consultas a 10 anos, então busca em blocos
async function daily(code) {
  const out = []
  const now = new Date()
  for (let y = START_YEAR; y <= now.getFullYear(); y += 5) {
    const ini = new Date(y, 0, 1)
    const fim = new Date(Math.min(new Date(y + 4, 11, 31).getTime(), now.getTime()))
    const data = await get(`${BASE}${code}/dados?formato=json&dataInicial=${fmt(ini)}&dataFinal=${fmt(fim)}`)
    for (const r of data) out.push([iso(r.data), Number(r.valor)])
  }
  return out.sort((a, b) => a[0].localeCompare(b[0]))
}

const [cdi, selic, ipcaRaw] = await Promise.all([
  daily(12),
  daily(11),
  get(`${BASE}433/dados?formato=json&dataInicial=01/01/${START_YEAR}&dataFinal=${fmt(new Date())}`),
])
const ipca = ipcaRaw.map((r) => [iso(r.data).slice(0, 7), Number(r.valor)])

await mkdir('public/data', { recursive: true })
await writeFile('public/data/indices.json', JSON.stringify({ updatedAt: new Date().toISOString(), cdi, selic, ipca }))
console.log(`CDI ${cdi.length} dias (até ${cdi.at(-1)?.[0]}), Selic ${selic.length}, IPCA ${ipca.length} meses`)
