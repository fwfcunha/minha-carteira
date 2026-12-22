import { classOf } from './portfolio'
import { fmtBRL, fmtDate, fmtPct } from './format'
import type { FiHolding, Holding } from './store'
import type { AssetInfo, Dividend, Settings, Transaction } from './types'
import type { AssetResult } from './analysis'
import { classLabel } from '../ui'

export type InsightKind = 'risco' | 'sugestao' | 'oportunidade' | 'info'

export interface Insight {
  id: string
  kind: InsightKind
  /** 3 = olhar hoje, 2 = importante, 1 = para acompanhar */
  level: 1 | 2 | 3
  title: string
  text: string
  ticker?: string
  /** link para ler mais (notícia, página do site) */
  link?: { href: string; label: string; external?: boolean }
}

export interface NewsItem {
  /** título, resumo, link, fonte, data ISO */
  t: string
  d: string
  u: string
  s: string
  at: string
}

export interface NewsHit extends NewsItem {
  tickers: string[]
  tone: 'risco' | 'positivo' | 'neutro'
}

// ---------------------------------------------------------------- notícias

const RISK_WORDS = [
  'recuperação judicial', 'recuperacao judicial', 'falência', 'rebaix', 'downgrade', 'prejuízo', 'despenc', 'desab', 'tomba', 'derrete',
  'afunda', 'investigaç', 'cvm abre', 'cvm investiga', 'polícia federal', 'fraude', 'rombo', 'multa', 'processo', 'renúncia', 'renuncia',
  'deixa o cargo', 'corta dividend', 'corte de dividend', 'suspende dividend', 'reduz dividend', 'reduz proventos', 'inadimpl', 'vacância',
  'calote', 'default', 'alavancagem', 'dívida', 'divida', 'reestrutura', 'greve', 'acidente', 'rompimento', 'vende participação',
  'follow-on', 'diluiç', 'emissão de cotas', 'balanço fraco', 'resultado fraco', 'abaixo do esperado', 'guidance', 'cut', 'lawsuit',
  'probe', 'plunge', 'slump', 'bankrupt', 'sec ', 'recall',
]
const GOOD_WORDS = [
  'recompra', 'dividendos', 'jcp', 'juros sobre capital', 'lucro recorde', 'lucro sobe', 'dispara', 'salta', 'eleva recomendação',
  'upgrade', 'acima do esperado', 'aprova pagamento', 'bonificação', 'proventos extraordinários', 'beat', 'raises',
]

/** Nomes de empresa que aparecem nas manchetes (raiz do ticker → nomes) */
const ALIASES: Record<string, string[]> = {
  PETR: ['Petrobras'], VALE: ['Vale'], ITUB: ['Itaú Unibanco', 'Itaú'], ITSA: ['Itaúsa'], BBDC: ['Bradesco'], BBAS: ['Banco do Brasil'],
  SANB: ['Santander Brasil'], BPAC: ['BTG Pactual', 'BTG'], ABEV: ['Ambev'], WEGE: ['WEG'], B3SA: ['B3 '], ELET: ['Eletrobras', 'Axia'],
  SUZB: ['Suzano'], KLBN: ['Klabin'], GGBR: ['Gerdau'], GOAU: ['Gerdau'], CSNA: ['CSN'], USIM: ['Usiminas'], JBSS: ['JBS'], BRFS: ['BRF'],
  MRFG: ['Marfrig'], RENT: ['Localiza'], RADL: ['Raia Drogasil', 'RD Saúde'], LREN: ['Lojas Renner', 'Renner'], MGLU: ['Magazine Luiza', 'Magalu'],
  VIIA: ['Casas Bahia'], BHIA: ['Casas Bahia'], AMER: ['Americanas'], PRIO: ['PetroRio', 'Prio'], RRRP: ['3R Petroleum', 'Brava'], BRAV: ['Brava Energia'],
  RECV: ['PetroRecôncavo'], UGPA: ['Ultrapar'], CSAN: ['Cosan'], RAIZ: ['Raízen'], VBBR: ['Vibra'], EQTL: ['Equatorial'], CMIG: ['Cemig'],
  CPLE: ['Copel'], TAEE: ['Taesa'], TRPL: ['ISA CTEEP', 'Cteep'], ISAE: ['ISA Energia'], EGIE: ['Engie'], SBSP: ['Sabesp'], SAPR: ['Sanepar'],
  CSMG: ['Copasa'], CPFE: ['CPFL'], ENGI: ['Energisa'], NEOE: ['Neoenergia'], AURE: ['Auren'], ALUP: ['Alupar'], HYPE: ['Hypera'],
  FLRY: ['Fleury'], RDOR: ["Rede D'Or"], HAPV: ['Hapvida'], QUAL: ['Qualicorp'], EMBR: ['Embraer'], AZUL: ['Azul'], GOLL: ['Gol'],
  CCRO: ['CCR', 'Motiva'], MOTV: ['Motiva'], ECOR: ['Ecorodovias'], RAIL: ['Rumo'], TIMS: ['TIM'], VIVT: ['Vivo', 'Telefônica Brasil'],
  BBSE: ['BB Seguridade'], CXSE: ['Caixa Seguridade'], PSSA: ['Porto Seguro'], IRBR: ['IRB'], CIEL: ['Cielo'], TOTS: ['Totvs'],
  CYRE: ['Cyrela'], MRVE: ['MRV'], EZTC: ['EZTec'], DIRR: ['Direcional'], MULT: ['Multiplan'], IGTI: ['Iguatemi'], ALOS: ['Allos'],
  SLCE: ['SLC Agrícola'], SMTO: ['São Martinho'], BEEF: ['Minerva'], CMIN: ['CSN Mineração'], BRAP: ['Bradespar'], UNIP: ['Unipar'],
  BRKM: ['Braskem'], CXSE3: ['Caixa Seguridade'], ROMI: ['Romi'], TUPY: ['Tupy'], POMO: ['Marcopolo'], RAPT: ['Randon'], LEVE: ['Mahle'],
  KEPL: ['Kepler Weber'], VULC: ['Vulcabras'], GRND: ['Grendene'], ARZZ: ['Arezzo'], AZZA: ['Azzas'], SOMA: ['Grupo Soma'], NTCO: ['Natura'],
  PETZ: ['Petz'], ASAI: ['Assaí'], CRFB: ['Carrefour Brasil'], PCAR: ['GPA', 'Pão de Açúcar'], SMFT: ['Smart Fit'], YDUQ: ['Yduqs'],
  COGN: ['Cogna'], ODPV: ['Odontoprev'], BMGB: ['Banco BMG'], BPAN: ['Banco Pan'], ABCB: ['ABC Brasil'], INBR: ['Inter&Co', 'Banco Inter'],
  ROXO: ['Nubank'], NU: ['Nubank'], STNE: ['Stone'], PAGS: ['PagBank', 'PagSeguro'],
}

/** Palavras que não identificam uma empresa sozinhas */
const STOP = new Set([
  'banco', 'brasil', 'brasileira', 'companhia', 'cia', 'grupo', 'fundo', 'investimento', 'imobiliario', 'imobiliário', 'energia',
  'participações', 'participacoes', 'holding', 'the', 'inc', 'corp', 'corporation', 'company', 'trust', 'group', 'common', 'stock', 'class',
  'shares', 'ishares', 'vanguard', 'spdr', 'invesco', 'global', 'international', 'american', 'national', 'first', 'united', 'realty', 'capital',
  'properties', 'renda', 'real', 'estate', 'agro', 'fiagro', 'credito', 'crédito', 'logistica', 'logística', 'shopping', 'kinea', 'xp', 'btg',
  'itau', 'itaú', 'hedge', 'vinci', 'rbr', 'tg', 'mxrf', 'maxi', 'cshg', 'hglg', 'general', 'new', 'york', 'service', 'services',
  'income', 'energy', 'health', 'healthcare', 'financial', 'bank', 'bancorp', 'technologies', 'technology', 'systems', 'holdings',
  'partners', 'resources', 'therapeutics', 'pharmaceuticals', 'industries', 'enterprises', 'brands', 'communications', 'solutions',
  'main', 'digital', 'data', 'power', 'water', 'gold', 'silver', 'oil', 'gas', 'select', 'sector', 'fund', 'index', 'etf', 'total', 'market',
])

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// PETROBRAS vira Petrobras; nomes com grafia própria (AT&T, McDonald's) ficam como estão
const title = (w: string) => (w === w.toUpperCase() && /^[\p{L}]{5,}$/u.test(w) ? w[0] + w.slice(1).toLowerCase() : w)

/** Nome curto da empresa para procurar nas manchetes: "Petrobras", "Realty Income"; vazio se for genérico demais */
export function companyName(name: string): string {
  const words = name
    .replace(/\b(S\.?A\.?|ON|PN|PNA|PNB|UNT|N[12M]|NM|ED|EJ|ADR|INC\.?|CORP\.?|LTD\.?|PLC|CO\.?)(?![\p{L}\d])/giu, ' ')
    .split(/[\s,./()]+/)
    .filter((w) => w && !/^\d+$/.test(w))
  const [a, b] = words
  if (!a) return ''
  const generic = (w: string) => STOP.has(w.toLowerCase())
  if (a.length >= 4 && !generic(a)) return title(a)
  // primeiro nome genérico (Realty, Banco): usa as duas primeiras palavras juntas
  if (b && b.length >= 3 && !/^(de|do|da|dos|das|of|and|the)$/i.test(b)) return `${title(a)} ${title(b)}`
  return ''
}

/** Termos que identificam um ativo numa manchete */
export function newsTerms(ticker: string, cls: string, name?: string | null): string[] {
  const t = ticker.toUpperCase()
  const terms = new Set<string>([t])
  const root = t.slice(0, 4)
  if (/^[A-Z0-9]{4}\d{1,2}$/.test(t)) for (const a of ALIASES[root] || []) terms.add(a)
  if (ALIASES[t]) for (const a of ALIASES[t]) terms.add(a)
  // ações e stocks: nome da empresa (FIIs e fundos têm nomes de gestora em comum, então só pelo ticker)
  if (name && ['Ação', 'Stock', 'BDR', 'REIT'].includes(cls)) {
    const n = companyName(name)
    if (n) terms.add(n)
  }
  return [...terms]
}

function toneOf(text: string): NewsHit['tone'] {
  const s = text.toLowerCase()
  if (RISK_WORDS.some((w) => s.includes(w))) return 'risco'
  if (GOOD_WORDS.some((w) => s.includes(w))) return 'positivo'
  return 'neutro'
}

/**
 * Ticker na manchete. Os da B3 têm número (PETR4) e não se confundem com palavras.
 * Os dos EUA (O, T, KO, MAIN) só contam entre parênteses, com $ ou com a bolsa: "(O)", "$O", "NYSE: O".
 */
export function tickerPattern(t: string): string {
  const x = esc(t)
  if (/\d/.test(t) && t.length >= 5) return `\\b${x}\\b`
  return `\\(${x}\\)|\\$${x}\\b|(?:NYSE|Nasdaq|NASDAQ|NYSEARCA|AMEX)\\s*:\\s*${x}\\b`
}

/** Nome da empresa como palavra inteira, com a mesma grafia de maiúsculas */
const namePattern = (n: string) => `(?<![\\p{L}\\d])${esc(n.trim())}(?![\\p{L}\\d])`

/** Manchetes que citam ativos da carteira */
export function matchNews(items: NewsItem[], holdings: Holding[]): NewsHit[] {
  const matchers = holdings.map((h) => {
    const terms = newsTerms(h.ticker, h.cls, h.name)
    const re = new RegExp(terms.map((x) => (x === h.ticker.toUpperCase() ? tickerPattern(x) : namePattern(x))).join('|'), 'u')
    return { ticker: h.ticker, re }
  })
  const out: NewsHit[] = []
  for (const n of items) {
    const text = `${n.t} ${n.d}`
    const tickers = matchers.filter((m) => m.re.test(text)).map((m) => m.ticker)
    if (tickers.length) out.push({ ...n, tickers, tone: toneOf(n.t + ' ' + n.d) })
  }
  return out
}

export async function loadNews(): Promise<{ updatedAt: string | null; items: NewsItem[] }> {
  try {
    const r = await fetch('./data/news.json', { cache: 'no-cache' })
    if (!r.ok) return { updatedAt: null, items: [] }
    const j = await r.json()
    return { updatedAt: j?.updatedAt || null, items: Array.isArray(j?.items) ? j.items : [] }
  } catch {
    return { updatedAt: null, items: [] }
  }
}

// ---------------------------------------------------------------- regras da carteira

const addDays = (d: string, n: number) => {
  const x = new Date(d + 'T12:00:00Z')
  x.setUTCDate(x.getUTCDate() + n)
  return x.toISOString().slice(0, 10)
}
const daysUntil = (from: string, to: string) => Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000)

export function buildInsights(p: {
  holdings: Holding[]
  fiHoldings: FiHolding[]
  rows: AssetResult[]
  transactions: Transaction[]
  dividends: Dividend[]
  assets: Map<string, AssetInfo>
  settings: Settings
  cash: number
  today: string
  news: NewsHit[]
}): Insight[] {
  const { holdings, fiHoldings, rows, transactions, dividends, assets, settings, cash, today, news } = p
  const out: Insight[] = []
  const byTicker = new Map(rows.map((r) => [r.ticker, r]))
  const activeFi = fiHoldings.filter((f) => f.v.status === 'ativo')
  const total = holdings.reduce((s, h) => s + h.value, 0) + activeFi.reduce((s, f) => s + f.v.gross, 0) + cash
  if (total <= 0) return out
  const weight = (v: number) => (v / total) * 100

  // 1. notícias com tom de risco sobre ativos da carteira
  const riskNews = new Map<string, NewsHit[]>()
  for (const n of news) if (n.tone === 'risco') for (const t of n.tickers) riskNews.set(t, [...(riskNews.get(t) || []), n])
  for (const [t, list] of riskNews) {
    const n = list[0]
    const h = holdings.find((x) => x.ticker === t)
    out.push({
      id: 'news:' + t,
      kind: 'risco',
      level: h && weight(h.value) >= 3 ? 3 : 2,
      ticker: t,
      title: `${t}: notícia de risco`,
      text: `“${n.t}” (${n.s}, ${fmtDate(n.at)}).${list.length > 1 ? ` Mais ${list.length - 1} notícia${list.length > 2 ? 's' : ''} de risco sobre o ativo.` : ''} Leia antes de aportar mais${h ? ` — ${fmtPct(weight(h.value))} da carteira` : ''}.`,
      link: { href: n.u, label: 'Ler notícia', external: true },
    })
  }

  // 2. movimentos fortes hoje
  for (const h of holdings) {
    const c = h.changePct
    if (c == null || !isFinite(c)) continue
    const w = weight(h.value)
    if (c <= -5 || (c <= -3 && w >= 3)) {
      out.push({
        id: 'drop:' + h.ticker, kind: 'risco', level: c <= -7 || w >= 5 ? 3 : 2, ticker: h.ticker,
        title: `${h.ticker} caiu ${fmtPct(c)} hoje`,
        text: `Queda forte num ativo que é ${fmtPct(w)} da carteira. Veja se saiu fato relevante, resultado ou notícia antes de decidir; se a tese continua de pé, pode ser ponto de compra.`,
        link: { href: `https://news.google.com/search?q=${encodeURIComponent(h.ticker)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`, label: 'Buscar notícias', external: true },
      })
    } else if (c >= 5) {
      out.push({
        id: 'jump:' + h.ticker, kind: 'oportunidade', level: 2, ticker: h.ticker,
        title: `${h.ticker} subiu ${fmtPct(c)} hoje`,
        text: `Alta forte no dia. Se o ativo já está acima do seu preço-alvo, dá para realizar parte do lucro ou vender uma opção de compra (call) coberta para ganhar um prêmio extra.`,
      })
    }
  }

  // 3. concentração
  for (const h of holdings) {
    const w = weight(h.value)
    if (w >= 15)
      out.push({
        id: 'conc:' + h.ticker, kind: 'risco', level: w >= 25 ? 3 : 2, ticker: h.ticker,
        title: `${h.ticker} é ${fmtPct(w)} da carteira`,
        text: `Um só ativo com esse peso deixa a carteira exposta a uma notícia ruim dele. Considere direcionar os próximos aportes para outros ativos ou reduzir a posição aos poucos.`,
        link: { href: '#/rebalancear', label: 'Rebalancear' },
      })
  }

  // 4. metas por categoria (definidas em Rebalancear)
  const targets = settings.targets || {}
  if (Object.keys(targets).length) {
    const classValues = new Map<string, number>()
    for (const h of holdings) classValues.set(h.cls, (classValues.get(h.cls) || 0) + h.value)
    classValues.set('Renda Fixa', activeFi.reduce((s, f) => s + f.v.gross, 0))
    const base = [...classValues.values()].reduce((a, b) => a + b, 0)
    for (const [c, tg] of Object.entries(targets)) {
      const now = base > 0 ? ((classValues.get(c) || 0) / base) * 100 : 0
      const diff = now - Number(tg)
      if (Math.abs(diff) >= 5)
        out.push({
          id: 'target:' + c, kind: 'sugestao', level: Math.abs(diff) >= 10 ? 2 : 1,
          title: `${classLabel(c)} ${diff > 0 ? 'acima' : 'abaixo'} da meta`,
          text: `Hoje ${fmtPct(now)} da carteira, meta de ${fmtPct(Number(tg))}. ${diff > 0 ? 'Evite novos aportes aqui até voltar à meta.' : 'Bom candidato para o próximo aporte.'}`,
          link: { href: '#/rebalancear', label: 'Rebalancear' },
        })
    }
  }

  // 5. ativos com grande valorização: realizar parte ou vender call
  for (const h of holdings) {
    const r = byTicker.get(h.ticker)
    if (!r || h.cost <= 0) continue
    const w = weight(h.value)
    if (h.gainPct >= 80 && w >= 4)
      out.push({
        id: 'gain:' + h.ticker, kind: 'sugestao', level: 1, ticker: h.ticker,
        title: `${h.ticker} já subiu ${fmtPct(h.gainPct)} sobre o seu preço médio`,
        text: `A posição cresceu e pesa ${fmtPct(w)} da carteira. Se ela passou do tamanho que você quer, realize parte do lucro; se quer mantê-la, vender calls cobertas fora do dinheiro gera renda extra.`,
      })
  }

  // 6. ativos no prejuízo forte (sem contar proventos)
  for (const h of holdings) {
    const r = byTicker.get(h.ticker)
    if (!r || r.applied <= 0 || h.cost <= 0) continue
    if (h.gainPct <= -30 && weight(h.value) >= 1)
      out.push({
        id: 'loss:' + h.ticker, kind: 'risco', level: h.gainPct <= -50 ? 2 : 1, ticker: h.ticker,
        title: `${h.ticker} está ${fmtPct(h.gainPct)} abaixo do preço médio`,
        text: `${r.total >= 0 ? `Os proventos (${fmtBRL(r.dividends)}) ainda deixam o ativo no lucro, mas o preço` : 'Mesmo com proventos o ativo dá prejuízo, e o preço'} caiu bastante. Reveja se a tese ainda vale: se não vale, vender realiza o prejuízo, que abate imposto de lucros futuros.`,
      })
  }

  // 7. isenção de R$ 20 mil em vendas de ações no mês
  const month = today.slice(0, 7)
  const salesAcoes = transactions
    .filter((t) => t.type === 'sell' && t.date.startsWith(month) && classOf(t.ticker.toUpperCase(), assets) === 'Ação')
    .reduce((s, t) => s + Number(t.quantity) * Number(t.price), 0)
  const profitable = holdings.filter((h) => h.cls === 'Ação' && h.gain > 0).sort((a, b) => b.gain - a.gain)
  if (profitable.length && salesAcoes < 20000) {
    const room = 20000 - salesAcoes
    const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10)
    const left = daysUntil(today, lastDay)
    if (left <= 10)
      out.push({
        id: 'isencao', kind: 'oportunidade', level: 1,
        title: `Ainda cabem ${fmtBRL(room)} em vendas de ações sem imposto este mês`,
        text: `Vendas de ações até R$ 20 mil por mês são isentas de IR sobre o lucro. Faltam ${left} dia${left === 1 ? '' : 's'} para o mês virar: se for realizar lucro (ex.: ${profitable.slice(0, 3).map((h) => h.ticker).join(', ')}), faça dentro do limite.`,
        link: { href: '#/ir', label: 'Ver IR' },
      })
  } else if (salesAcoes > 20000) {
    out.push({
      id: 'isencao-passou', kind: 'info', level: 2,
      title: `Vendas de ações no mês: ${fmtBRL(salesAcoes)}`,
      text: 'Passou do limite de R$ 20 mil: o lucro das vendas de ações deste mês paga 15% de IR (DARF até o último dia útil do mês que vem).',
      link: { href: '#/ir', label: 'Ver IR' },
    })
  }

  // 8. proventos de FII/Fiagro em queda (últimos 3 meses x 3 anteriores)
  const fiiTickers = new Set(holdings.filter((h) => h.cls === 'FII' || h.cls === 'Fiagro').map((h) => h.ticker))
  const d3 = addDays(today, -91)
  const d6 = addDays(today, -182)
  const recent = new Map<string, number>()
  const before = new Map<string, number>()
  for (const d of dividends) {
    const t = d.ticker.toUpperCase()
    if (!fiiTickers.has(t) || d.type === 'Amortização' || d.date > today) continue
    if (d.date > d3) recent.set(t, (recent.get(t) || 0) + Number(d.amount))
    else if (d.date > d6) before.set(t, (before.get(t) || 0) + Number(d.amount))
  }
  for (const t of fiiTickers) {
    const a = recent.get(t) || 0
    const b = before.get(t) || 0
    // compara por cota, para compras novas não parecerem aumento
    const firstRecent = transactions.some((x) => x.ticker.toUpperCase() === t && x.type === 'buy' && x.date > d6)
    if (b > 0 && a < b * 0.8 && !firstRecent)
      out.push({
        id: 'fii:' + t, kind: 'risco', level: a === 0 ? 2 : 1, ticker: t,
        title: `${t}: rendimentos ${a === 0 ? 'parados' : 'em queda'}`,
        text: `Nos últimos 3 meses você recebeu ${fmtBRL(a)}, contra ${fmtBRL(b)} nos 3 meses anteriores (${fmtPct(((a - b) / b) * 100)}). Veja o relatório gerencial: vacância, inadimplência ou fim de renda garantida costumam explicar.`,
      })
  }

  // 9. renda fixa vencendo
  for (const f of activeFi) {
    if (!f.maturity_date) continue
    const n = daysUntil(today, f.maturity_date)
    if (n >= 0 && n <= 30)
      out.push({
        id: 'fi:' + f.id, kind: 'info', level: n <= 7 ? 2 : 1,
        title: `${f.name} vence ${n === 0 ? 'hoje' : `em ${n} dia${n === 1 ? '' : 's'}`}`,
        text: `Cerca de ${fmtBRL(f.v.net)} líquidos voltam para a conta em ${fmtDate(f.maturity_date)}. Planeje onde reaplicar para o dinheiro não ficar parado.`,
        link: { href: '#/renda-fixa', label: 'Renda fixa' },
      })
  }

  // 10. dinheiro parado
  if (cash > 0 && weight(cash) >= 5)
    out.push({
      id: 'cash', kind: 'sugestao', level: 1,
      title: `${fmtBRL(cash)} parados em caixa`,
      text: `É ${fmtPct(weight(cash))} da carteira. Se não for reserva para uma compra próxima, aplicar num título pós-fixado com liquidez diária já rende o CDI.`,
    })

  // 11. preços desatualizados
  const stale = holdings.filter((h) => h.priceSource === 'custo' || (h.priceSource === 'importado' && h.priceDate && daysUntil(h.priceDate, today) > 7))
  if (stale.length)
    out.push({
      id: 'stale', kind: 'info', level: 1,
      title: `${stale.length} ativo${stale.length > 1 ? 's' : ''} sem cotação atualizada`,
      text: `${stale.slice(0, 6).map((h) => h.ticker).join(', ')}${stale.length > 6 ? '…' : ''}: o valor de hoje usa o último preço importado ou o preço médio, então o lucro deles pode estar diferente.`,
    })

  const rank: Record<InsightKind, number> = { risco: 0, oportunidade: 1, sugestao: 2, info: 3 }
  return out.sort((a, b) => b.level - a.level || rank[a.kind] - rank[b.kind])
}
