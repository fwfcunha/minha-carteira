// Baixa manchetes recentes do mercado (Google Notícias e feeds RSS de sites de finanças)
// e grava public/data/news.json. O site cruza essas manchetes com os ativos da carteira no navegador:
// nada da carteira vai para o repositório.
import { mkdir, writeFile } from 'node:fs/promises'

const GN = (q, lang = 'pt') =>
  lang === 'pt'
    ? `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:3d')}&hl=pt-BR&gl=BR&ceid=BR:pt-419`
    : `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:3d')}&hl=en-US&gl=US&ceid=US:en`

const FEEDS = [
  // mercado em geral
  'https://www.infomoney.com.br/feed/',
  'https://www.moneytimes.com.br/feed/',
  'https://br.investing.com/rss/news_25.rss',
  GN('ações B3'),
  GN('Ibovespa empresas'),
  GN('fundos imobiliários FII'),
  // assuntos que costumam trazer risco ou oportunidade
  GN('fato relevante'),
  GN('recuperação judicial'),
  GN('rebaixa recomendação ação'),
  GN('rebaixamento rating empresa'),
  GN('corta dividendos'),
  GN('anuncia dividendos JCP'),
  GN('FII inadimplência vacância'),
  GN('CVM investigação companhia'),
  GN('resultado trimestral prejuízo'),
  GN('recompra de ações'),
  GN('stock downgrade', 'en'),
  GN('REIT dividend cut', 'en'),
]

const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))
  return m ? decode(m[1]) : ''
}

export function parseRss(xml, fallbackSource) {
  const out = []
  for (const m of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const it = m[0]
    let title = tag(it, 'title')
    const link = tag(it, 'link')
    const date = Date.parse(tag(it, 'pubDate') || tag(it, 'dc:date'))
    let source = tag(it, 'source') || fallbackSource
    // Google Notícias põe " - Fonte" no fim do título
    const dash = title.lastIndexOf(' - ')
    if (dash > 0 && source && title.slice(dash + 3).trim() === source) title = title.slice(0, dash)
    const desc = tag(it, 'description').slice(0, 300)
    if (title && link && date) out.push({ t: title, d: desc.startsWith(title) ? '' : desc, u: link, s: source, at: new Date(date).toISOString() })
  }
  return out
}

async function get(url) {
  const r = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; minha-carteira/1.0; +https://github.com)', Accept: 'application/rss+xml, application/xml, text/xml' },
    signal: AbortSignal.timeout(30000),
  })
  if (!r.ok) throw new Error(String(r.status))
  return r.text()
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await mkdir('public/data', { recursive: true })
  const since = Date.now() - 4 * 86400000
  const seen = new Set()
  const items = []
  for (const url of FEEDS) {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '')
      const got = parseRss(await get(url), host)
      for (const n of got) {
        const k = n.t.toLowerCase().replace(/\W+/g, ' ').trim()
        if (Date.parse(n.at) < since || seen.has(k)) continue
        seen.add(k)
        items.push(n)
      }
      console.log(url, got.length)
    } catch (e) {
      console.warn('falhou:', url, e.message)
    }
  }
  if (items.length < 10) {
    console.warn('poucas notícias (' + items.length + '); reaproveitando as já publicadas')
    const prev = process.env.PAGES_URL && (await fetch(process.env.PAGES_URL + 'data/news.json').catch(() => null))
    if (prev && prev.ok) {
      await writeFile('public/data/news.json', await prev.text())
      process.exit(0)
    }
  }
  items.sort((a, b) => b.at.localeCompare(a.at))
  await writeFile('public/data/news.json', JSON.stringify({ updatedAt: new Date().toISOString(), items: items.slice(0, 1500) }))
  console.log('notícias:', items.length)
}
