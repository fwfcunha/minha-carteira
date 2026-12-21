import { useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, Cell, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { useStore } from '../lib/store'
import { analyze, byClass, type AssetResult } from '../lib/analysis'
import { cls, fmtBRL, fmtDate, fmtPct, today } from '../lib/format'
import { Card, CLASS_COLOR, classLabel, Empty } from '../ui'
import { AssetLogo } from '../AssetLogo'
import { buildInsights, loadNews, matchNews, type Insight, type NewsHit, type NewsItem } from '../lib/insights'

type SortKey = 'ticker' | 'applied' | 'received' | 'net' | 'value' | 'withoutDividends' | 'dividends' | 'total' | 'totalPct' | 'day'
type Sort = { key: SortKey; dir: 'asc' | 'desc' }

const sortValue = (r: AssetResult, k: SortKey): number | string | null =>
  k === 'ticker' ? r.ticker.toUpperCase() : k === 'net' ? r.applied - r.received : (r[k] as number | null)

function compare(a: AssetResult, b: AssetResult, s: Sort) {
  const x = sortValue(a, s.key)
  const y = sortValue(b, s.key)
  // sem valor (ex.: sem cotação do dia) vai sempre para o fim
  if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1
  const c = typeof x === 'string' ? x.localeCompare(String(y), 'pt-BR') : x - (y as number)
  return s.dir === 'asc' ? c : -c
}

/** Ordem dos tipos de investimento na página */
const CLASS_ORDER = ['Ação', 'FII', 'Fiagro', 'Fundo', 'Tesouro', 'Stock', 'ETF Exterior', 'BDR', 'REIT', 'Renda Fixa', 'ETF', 'Cripto', 'Outro']
const classOrder = (c: string) => {
  const i = CLASS_ORDER.indexOf(c)
  return i < 0 ? CLASS_ORDER.length : i
}

const COLUMNS: [SortKey, string][] = [
  ['ticker', 'Ativo'],
  ['applied', 'Aplicado'],
  ['received', 'Vendas e resgates'],
  ['net', 'Aplicado líquido'],
  ['value', 'Valor hoje'],
  ['withoutDividends', 'Valorização'],
  ['dividends', 'Proventos'],
  ['total', 'Lucro'],
  ['totalPct', '%'],
  ['day', 'Hoje'],
]

const POS = 'var(--pos)'
const NEG = 'var(--neg)'

export default function Analise() {
  const { transactions, dividends, holdings, fiHoldings, assets, usdBrl, refreshQuotes, quotesLoading, snapshots, summary, wallet, settings } = useStore()
  const [sort, setSort] = useState<Sort>({ key: 'total', dir: 'desc' })
  // 1º clique numa coluna: do menor para o maior; clique de novo: do maior para o menor
  const clickSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))
  const [onlyOpen, setOnlyOpen] = useState(false)
  const [chartCls, setChartCls] = useState('')
  const t = today()
  const [news, setNews] = useState<{ updatedAt: string | null; items: NewsItem[] }>({ updatedAt: null, items: [] })
  useEffect(() => {
    loadNews().then(setNews)
  }, [])

  useEffect(() => {
    refreshQuotes()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holdings.length])

  const { rows: allRows, manual, suspicious } = useMemo(
    () => analyze({ transactions, dividends, holdings, fiHoldings, assets, usdBrl, today: t }),
    [transactions, dividends, holdings, fiHoldings, assets, usdBrl, t],
  )
  // ativos com proventos maiores que o aplicado ficam fora das somas até os dados serem conferidos
  const rows = useMemo(() => allRows.filter((r) => !suspicious.includes(r)), [allRows, suspicious])
  const manualTotal = manual.reduce((s, m) => s + m.amount, 0)
  const suspiciousTotal = suspicious.reduce((s, r) => s + r.total, 0)
  const newsHits = useMemo(() => matchNews(news.items, holdings), [news.items, holdings])
  const insights = useMemo(
    () => buildInsights({ holdings, fiHoldings, rows, transactions, dividends, assets, settings, cash: summary.cash, today: t, news: newsHits }),
    [holdings, fiHoldings, rows, transactions, dividends, assets, settings, summary.cash, t, newsHits],
  )
  const classes = useMemo(() => byClass(rows).sort((a, b) => classOrder(a.cls) - classOrder(b.cls)), [rows])

  const total = rows.reduce((s, r) => s + r.total, 0)
  const divTotal = rows.reduce((s, r) => s + r.dividends, 0)
  const applied = rows.reduce((s, r) => s + r.applied, 0)
  const received = rows.reduce((s, r) => s + r.received, 0)
  // aplicado líquido: o que saiu do bolso e ainda está investido (resgates reaplicados não contam duas vezes)
  const net = applied - received
  const withDay = rows.filter((r) => r.day != null)
  const day = withDay.reduce((s, r) => s + (r.day || 0), 0)
  const dayBase = withDay.reduce((s, r) => s + r.value - (r.day || 0), 0)

  // comparação com o último retrato salvo antes de hoje (inclui renda fixa e caixa)
  const prev = [...snapshots].reverse().find((s) => s.date < t)
  const sinceSnap = prev ? summary.total - prev.total - (summary.invested - prev.invested) : null

  const winners = rows.filter((r) => r.total > 0).slice(0, 8)
  const losers = rows.filter((r) => r.total < 0).sort((a, b) => a.total - b.total).slice(0, 8)
  const saved = rows.filter((r) => r.withoutDividends < 0 && r.total >= 0 && r.dividends > 0).sort((a, b) => a.withoutDividends - b.withoutDividends)
  const dayUp = withDay.filter((r) => (r.day || 0) > 0).sort((a, b) => (b.day || 0) - (a.day || 0)).slice(0, 5)
  const dayDown = withDay.filter((r) => (r.day || 0) < 0).sort((a, b) => (a.day || 0) - (b.day || 0)).slice(0, 5)

  const groups = useMemo(() => {
    const list = onlyOpen ? rows.filter((r) => r.open) : rows
    const m = new Map<string, AssetResult[]>()
    for (const r of list) {
      if (!m.has(r.cls)) m.set(r.cls, [])
      m.get(r.cls)!.push(r)
    }
    return [...m.entries()]
      .sort((a, b) => classOrder(a[0]) - classOrder(b[0]))
      .map(([c, items]) => ({
        cls: c,
        items: [...items].sort((a, b) => compare(a, b, sort)),
        total: items.reduce((s, r) => s + r.total, 0),
        // valorização e desvalorização de preço (já com as vendas), sem os proventos
        gains: items.reduce((s, r) => s + Math.max(r.withoutDividends, 0), 0),
        losses: items.reduce((s, r) => s + Math.min(r.withoutDividends, 0), 0),
        dividends: items.reduce((s, r) => s + r.dividends, 0),
      }))
  }, [rows, sort, onlyOpen])

  if (!rows.length)
    return (
      <>
        <h1>Análise diária</h1>
        <Empty>
          Ainda não há ativos para analisar. <Link to="/importar">Importe sua carteira</Link> ou cadastre em <Link to="/lancamentos">Transações</Link>.
        </Empty>
      </>
    )

  // todos os ativos já comprados (ou do tipo escolhido), do maior lucro ao maior prejuízo
  const chartTypes = [...new Set(rows.map((r) => r.cls))].sort((a, b) => classOrder(a) - classOrder(b))
  const chart = rows.filter((r) => !chartCls || r.cls === chartCls).map((r) => ({
    name: r.ticker.length > 18 ? r.ticker.slice(0, 17) + '…' : r.ticker,
    sem: r.withoutDividends,
    prov: r.dividends,
    total: r.total,
    open: r.open,
  }))

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Análise diária</h1>
          <div className="small muted">
            {fmtDate(t)} · lucro de cada ativo = valor de hoje + vendas recebidas + proventos − tudo o que foi aplicado
          </div>
        </div>
        <button onClick={() => refreshQuotes(true)} disabled={quotesLoading}>
          {quotesLoading ? 'Atualizando cotações…' : '↻ Atualizar cotações'}
        </button>
      </div>

      <Card>
        <div className={'verdict ' + (total >= 0 ? 'verdict-pos' : 'verdict-neg')}>
          <div className="verdict-t">
            {total >= 0 ? 'Você está ganhando dinheiro' : 'Você está perdendo dinheiro'}
            {wallet ? ` na subcarteira ${wallet.name}` : ''}
          </div>
          <div>
            Lucro de <b className={cls(total)}>{fmtBRL(total)}</b>
            {net > 0 && <> ({fmtPct((total / net) * 100)})</>} sobre <b>{fmtBRL(net)}</b> de dinheiro seu investido hoje. Desse lucro,{' '}
            <b>{fmtBRL(divTotal)}</b> vieram de proventos.
            <div className="small muted" style={{ marginTop: 4 }}>
              Dinheiro investido = {fmtBRL(applied)} em compras e aplicações − {fmtBRL(received)} de vendas e resgates (que você reaplicou ou
              retirou).
            </div>
            {divTotal > 0 && total - divTotal < 0 && total >= 0 && <> Sem os proventos, a carteira estaria no prejuízo.</>}
          </div>
        </div>
        <div className="stats" style={{ marginTop: 14, marginBottom: 0 }}>
          <div className="stat">
            <span className="stat-l">Hoje (cotações do dia)</span>
            <strong className={'stat-v ' + cls(day)}>{withDay.length ? fmtBRL(day) : '—'}</strong>
            <span className="stat-s">
              {withDay.length ? `${dayBase > 0 ? fmtPct((day / dayBase) * 100) : '—'} na renda variável` : quotesLoading ? 'buscando cotações…' : 'sem cotação do dia ainda'}
            </span>
          </div>
          {sinceSnap != null && !wallet && (
            <div className="stat">
              <span className="stat-l">Desde {fmtDate(prev!.date)}</span>
              <strong className={'stat-v ' + cls(sinceSnap)}>{fmtBRL(sinceSnap)}</strong>
              <span className="stat-s">patrimônio total, sem contar aportes</span>
            </div>
          )}
          <div className="stat">
            <span className="stat-l">Valorização − desvalorização</span>
            <strong className={'stat-v ' + cls(total - divTotal)}>{fmtBRL(total - divTotal)}</strong>
            <span className="stat-s">preço e vendas, sem os proventos</span>
          </div>
          <div className="stat">
            <span className="stat-l">Proventos recebidos</span>
            <strong className="stat-v pos">{fmtBRL(divTotal)}</strong>
            <span className="stat-s">dividendos, JCP, rendimentos, juros e amortizações</span>
          </div>
          <div className="stat">
            <span className="stat-l">No lucro / no prejuízo</span>
            <strong className="stat-v">
              <span className="pos">{rows.filter((r) => r.total > 0).length}</span> / <span className="neg">{rows.filter((r) => r.total < 0).length}</span>
            </strong>
            <span className="stat-s">ativos, contando proventos</span>
          </div>
        </div>
      </Card>

      {suspicious.length > 0 && (
        <div className="alert">
          <b>Confira estes dados:</b> {suspicious.map((r) => `${r.ticker} (${fmtBRL(r.dividends)} de proventos para ${fmtBRL(r.applied)} aplicados)`).join(', ')}.
          Proventos maiores que o valor aplicado costumam indicar quantidade errada nas transações ou proventos importados a mais. Por isso
          {suspicious.length > 1 ? ' esses ativos ficaram' : ' esse ativo ficou'} fora do lucro ({fmtBRL(suspiciousTotal)}).
        </div>
      )}

      <DailyInsights insights={insights} news={newsHits} newsUpdatedAt={news.updatedAt} />

      <div className="grid2">
        <Card title="Onde você mais ganha">
          <RankList items={winners} empty="Nenhum ativo no lucro." />
        </Card>
        <Card title="Onde você mais perde">
          <RankList items={losers} empty="Nenhum ativo no prejuízo, mesmo contando só os proventos. 🎉" />
        </Card>
      </div>

      <Card
        title={`Todos os ativos que você já comprou (${chart.length}): ganho, perda e proventos`}
        actions={
          <select value={chartCls} onChange={(e) => setChartCls(e.target.value)}>
            <option value="">Todos os tipos</option>
            {chartTypes.map((c) => (
              <option key={c} value={c}>{classLabel(c)}</option>
            ))}
          </select>
        }
      >
        <div style={{ height: Math.max(220, chart.length * 24 + 40) }}>
          <ResponsiveContainer>
            <BarChart data={chart} layout="vertical" stackOffset="sign" margin={{ left: 10, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
              <XAxis type="number" tickFormatter={(v) => fmtBRL(v).replace(',00', '')} />
              <YAxis
                type="category"
                dataKey="name"
                width={164}
                interval={0}
                tick={(p: any) => <OwnedTick {...p} open={chart[p.index]?.open} />}
              />
              <Tooltip
                formatter={(v: any, n: any) => [fmtBRL(Number(v)), n === 'sem' ? 'Ganho ou perda (preço e vendas)' : 'Proventos']}
                labelFormatter={(l: any, p: any) => `${l} · lucro ${fmtBRL(p?.[0]?.payload?.total)}`}
              />
              <Bar dataKey="sem" stackId="a" name="sem">
                {chart.map((d, i) => (
                  <Cell key={i} fill={d.sem >= 0 ? '#38bdf8' : NEG} />
                ))}
              </Bar>
              <Bar dataKey="prov" stackId="a" name="prov" fill="#fbbf24" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="catlegend small">
          <span><span className="dot" style={{ background: '#38bdf8' }} />Preço e vendas (ganho)</span>
          <span><span className="dot" style={{ background: NEG }} />Preço e vendas (perda)</span>
          <span><span className="dot" style={{ background: '#fbbf24' }} />Proventos</span>
          <span><span className="dot" style={{ background: OWNED }} />Ainda tenho</span>
          <span><span className="dot ring" style={{ borderColor: SOLD }} />Já vendi ou resgatei</span>
        </div>
      </Card>

      {saved.length > 0 && (
        <Card title="Salvos pelos proventos">
          <p className="small muted">Estes ativos estão abaixo do preço que você pagou, mas os proventos já cobriram a queda.</p>
          <table>
            <thead>
              <tr><th>Ativo</th><th className="num">Desvalorização</th><th className="num">Proventos</th><th className="num">Lucro</th></tr>
            </thead>
            <tbody>
              {saved.map((r) => (
                <tr key={r.key}>
                  <td><Ticker r={r} /></td>
                  <td className="num neg">{fmtBRL(r.withoutDividends)}</td>
                  <td className="num pos">{fmtBRL(r.dividends)}</td>
                  <td className="num pos">{fmtBRL(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <div className="grid2">
        <Card title="Hoje: o que mais subiu (em R$)">
          <DayList items={dayUp} empty={quotesLoading ? 'Buscando cotações…' : 'Nenhuma alta hoje.'} />
        </Card>
        <Card title="Hoje: o que mais caiu (em R$)">
          <DayList items={dayDown} empty={quotesLoading ? 'Buscando cotações…' : 'Nenhuma queda hoje.'} />
        </Card>
      </div>

      {manual.length > 0 && (
        <Card title={`Lançamentos manuais fora do lucro (${fmtBRL(manualTotal)})`}>
          <p className="small muted">
            Proventos lançados à mão no Status Invest sem um ativo ou título cadastrado (aluguéis, empréstimos, vendas anotadas como provento, juros de
            CDB). Como não há valor aplicado para descontar, eles não entram no lucro acima.
          </p>
          <div className="scroll">
            <table>
              <tbody>
                {manual.map((m) => (
                  <tr key={m.ticker}>
                    <td>{m.ticker}</td>
                    <td className="num">{fmtBRL(m.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card title="Por categoria">
        <div className="scroll">
          <table>
            <thead>
              <tr><th>Categoria</th><th className="num">Aplicado líquido</th><th className="num">Proventos</th><th className="num">Lucro</th><th className="num">%</th><th className="num">Hoje</th></tr>
            </thead>
            <tbody>
              {classes.map((c) => (
                <tr key={c.cls}>
                  <td><span className="dot" style={{ background: CLASS_COLOR[c.cls] || '#94a3b8' }} />{classLabel(c.cls)}</td>
                  <td className="num">{fmtBRL(c.net)}</td>
                  <td className="num">{fmtBRL(c.dividends)}</td>
                  <td className={'num ' + cls(c.total)}>{fmtBRL(c.total)}</td>
                  <td className={'num ' + cls(c.total)}>{c.applied > 0 ? fmtPct((c.total / c.applied) * 100) : '—'}</td>
                  <td className={'num ' + cls(c.day)}>{c.day ? fmtBRL(c.day) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="page-h" style={{ marginTop: 8 }}>
        <h2 style={{ margin: 0 }}>Por tipo de investimento</h2>
        <div className="row gap">
          <label className="wcheck small"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> Só os que tenho hoje</label>
          <span className="small muted">Clique no nome de uma coluna para ordenar</span>
        </div>
      </div>
      {groups.map((g) => (
        <Card
          key={g.cls}
          title={
            <span>
              <span className="dot" style={{ background: CLASS_COLOR[g.cls] || '#94a3b8' }} />
              {classLabel(g.cls)} <span className="small muted">({g.items.length})</span>
            </span>
          }
          actions={
            <div className="group-sum small">
              <span>Valorização <b className="pos">{fmtBRL(g.gains)}</b></span>
              <span>Desvalorização <b className={g.losses < 0 ? 'neg' : ''}>{fmtBRL(g.losses)}</b></span>
              <span>Proventos <b>{fmtBRL(g.dividends)}</b></span>
              <span>= Lucro <b className={cls(g.total)}>{fmtBRL(g.total)}</b></span>
            </div>
          }
        >
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {COLUMNS.map(([k, label]) => (
                    <th key={k} className={'sortable' + (k === 'ticker' ? '' : ' num')} onClick={() => clickSort(k)}>
                      {label}
                      <span className="sort-ind">{sort.key === k ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {g.items.map((r) => (
                  <tr key={r.key}>
                    <td><Ticker r={r} /></td>
                    <td className="num">{r.applied ? fmtBRL(r.applied) : '—'}</td>
                    <td className="num">{r.received ? fmtBRL(r.received) : '—'}</td>
                    <td className="num">{r.applied || r.received ? fmtBRL(r.applied - r.received) : '—'}</td>
                    <td className="num">{r.open ? fmtBRL(r.value) : '—'}</td>
                    <td className={'num ' + cls(r.withoutDividends)}>{fmtBRL(r.withoutDividends)}</td>
                    <td className="num">{r.dividends ? fmtBRL(r.dividends) : '—'}</td>
                    <td className={'num ' + cls(r.total)}><b>{fmtBRL(r.total)}</b></td>
                    <td className={'num ' + cls(r.total)}>{r.applied ? fmtPct(r.totalPct) : '—'}</td>
                    <td className={'num ' + cls(r.day || 0)}>{r.day != null ? `${fmtBRL(r.day)} (${fmtPct(r.dayPct)})` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ))}
      <p className="small muted">
        Aplicado líquido = compras e taxas − dinheiro recebido nas vendas e resgates. Valorização = valor de hoje − aplicado líquido (negativa quando o
        ativo desvalorizou). Lucro = valorização + proventos. Renda fixa usa o valor bruto de hoje. % do ativo é sobre o total que já foi aplicado
        nele.
      </p>
    </>
  )
}

const KIND_LABEL: Record<Insight['kind'], string> = { risco: 'Risco', oportunidade: 'Oportunidade', sugestao: 'Sugestão', info: 'Atenção' }

/** Insights, sugestões e riscos do dia, montados com os dados da carteira e as manchetes do mercado */
function DailyInsights({ insights, news, newsUpdatedAt }: { insights: Insight[]; news: NewsHit[]; newsUpdatedAt: string | null }) {
  const [all, setAll] = useState(false)
  const shown = all ? insights : insights.slice(0, 8)
  const counts = insights.reduce<Record<string, number>>((m, i) => ((m[i.kind] = (m[i.kind] || 0) + 1), m), {})
  return (
    <Card
      title="O que olhar na carteira hoje"
      actions={
        <div className="group-sum small">
          {(['risco', 'oportunidade', 'sugestao', 'info'] as const).filter((k) => counts[k]).map((k) => (
            <span key={k}><span className={'ins-tag ins-' + k}>{KIND_LABEL[k]}</span> {counts[k]}</span>
          ))}
        </div>
      }
    >
      {!insights.length ? (
        <Empty>Nada fora do normal hoje: sem quedas fortes, concentração exagerada ou notícias de risco sobre os seus ativos.</Empty>
      ) : (
        <div className="ins-list">
          {shown.map((i) => (
            <div key={i.id} className={'ins ins-l' + i.level}>
              <span className={'ins-tag ins-' + i.kind}>{KIND_LABEL[i.kind]}</span>
              <div className="ins-body">
                <b>{i.title}</b>
                <div className="small">{i.text}</div>
              </div>
              {i.link &&
                (i.link.external ? (
                  <a className="small" href={i.link.href} target="_blank" rel="noreferrer">{i.link.label} ↗</a>
                ) : (
                  <Link className="small" to={i.link.href.replace(/^#/, '')}>{i.link.label} →</Link>
                ))}
            </div>
          ))}
          {insights.length > 8 && (
            <button className="link small" onClick={() => setAll(!all)}>{all ? 'Mostrar menos' : `Ver todos (${insights.length})`}</button>
          )}
        </div>
      )}

      <h3 className="ins-h">Notícias que citam seus ativos</h3>
      {!news.length ? (
        <p className="small muted">
          {newsUpdatedAt
            ? `Nenhuma manchete dos últimos dias cita os ativos que você tem (atualizado em ${fmtDate(newsUpdatedAt)}).`
            : 'As manchetes aparecem depois da próxima atualização automática do site.'}
        </p>
      ) : (
        <div className="ins-news">
          {news.slice(0, 10).map((n) => (
            <a key={n.u} href={n.u} target="_blank" rel="noreferrer" className="ins-n">
              <span className={'ins-tag ins-' + (n.tone === 'risco' ? 'risco' : n.tone === 'positivo' ? 'oportunidade' : 'neutro')}>
                {n.tickers.slice(0, 3).join(', ')}
              </span>
              <span className="ins-body">
                {n.t}
                <span className="small muted">{n.s} · {fmtDate(n.at)}</span>
              </span>
            </a>
          ))}
        </div>
      )}
      <p className="small muted" style={{ marginBottom: 0 }}>
        Sugestões automáticas a partir dos seus dados e de manchetes públicas (atualizadas algumas vezes por dia). Não são recomendação de
        investimento: confira a notícia e a sua estratégia antes de comprar ou vender.
      </p>
    </Card>
  )
}

function Ticker({ r }: { r: AssetResult }) {
  return (
    <div className="tk">
      <AssetLogo ticker={r.ticker} cls={r.cls} label={r.label} />
      <div>
        <b>{r.ticker}</b>
        <div className="small muted">
          {classLabel(r.cls)}
          {!r.open ? (r.key.startsWith('fi:') ? ' · resgatado' : r.applied ? ' · vendido' : ' · só proventos') : ''}
        </div>
      </div>
    </div>
  )
}

const OWNED = '#22c55e'
const SOLD = '#94a3b8'

/** Nome do ativo no gráfico com a marcação: bolinha verde = ainda tenho, círculo vazio = já vendi */
function OwnedTick({ x, y, payload, open }: { x: number; y: number; payload: { value: string }; open?: boolean }) {
  return (
    <g transform={`translate(${x},${y})`}>
      <text x={-16} y={0} dy={4} textAnchor="end" fontSize={12} className="recharts-text">
        {payload.value}
      </text>
      {open ? <circle cx={-7} cy={0} r={4} fill={OWNED} /> : <circle cx={-7} cy={0} r={3.5} fill="none" stroke={SOLD} strokeWidth={1.5} />}
    </g>
  )
}

function RankList({ items, empty }: { items: AssetResult[]; empty: string }) {
  if (!items.length) return <Empty>{empty}</Empty>
  const max = Math.max(...items.map((r) => Math.abs(r.total)))
  return (
    <div className="rank">
      {items.map((r) => (
        <div key={r.key} className="rank-row">
          <Ticker r={r} />
          <div className="rank-bar">
            <div style={{ width: `${(Math.abs(r.total) / max) * 100}%`, background: r.total >= 0 ? POS : NEG }} />
          </div>
          <div className="num">
            <b className={cls(r.total)}>{fmtBRL(r.total)}</b>
            <div className="small muted">{r.dividends > 0 ? `${fmtBRL(r.dividends)} de proventos` : 'sem proventos'}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

function DayList({ items, empty }: { items: AssetResult[]; empty: string }) {
  if (!items.length) return <Empty>{empty}</Empty>
  return (
    <table>
      <tbody>
        {items.map((r) => (
          <tr key={r.key}>
            <td><Ticker r={r} /></td>
            <td className={'num ' + cls(r.day || 0)}>{fmtBRL(r.day)}</td>
            <td className={'num ' + cls(r.day || 0)}>{fmtPct(r.dayPct)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
