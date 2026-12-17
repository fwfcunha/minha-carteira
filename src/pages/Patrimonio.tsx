import { findBank } from '../lib/banks'
import { AssetLogo } from '../AssetLogo'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, Treemap, XAxis, YAxis } from 'recharts'
import { useStore, type FiHolding, type Holding } from '../lib/store'
import { cls, fmtBRL, fmtDate, fmtK, fmtMoney, fmtNum, fmtPct, parseNum, today } from '../lib/format'
import { ASSET_CLASSES, type AssetClass } from '../lib/types'
import { db } from '../lib/db'
import { Card, CLASS_COLOR, classLabel, Empty, Field, Modal } from '../ui'

const tipBRL = (v: any) => fmtBRL(Number(v))

export default function Patrimonio() {
  const { summary, holdings, fiHoldings, snapshots, refreshQuotes, quotesLoading, quoteErrors, dividends, indices, usdBrl, usdBrlSource, wallet } = useStore()
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Holding | null>(null)
  const [treeMode, setTreeMode] = useState<'gain' | 'class'>('gain')

  useEffect(() => {
    refreshQuotes()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holdings.length])

  const rf = useMemo(() => fiHoldings.filter((f) => f.v.status === 'ativo').sort((a, b) => b.v.gross - a.v.gross), [fiHoldings])

  const categories = useMemo(() => {
    const m = new Map<string, Holding[]>()
    for (const h of holdings) {
      if (!m.has(h.cls)) m.set(h.cls, [])
      m.get(h.cls)!.push(h)
    }
    const out = [...m.entries()].map(([c, items]) => ({ c, items, value: items.reduce((s, h) => s + h.value, 0) }))
    const rfValue = rf.reduce((s, f) => s + f.v.gross, 0)
    if (rfValue > 0) out.push({ c: 'Renda Fixa', items: [], value: rfValue })
    out.sort((a, b) => b.value - a.value)
    if (summary.cash > 0) out.push({ c: 'Caixa', items: [], value: summary.cash })
    return out
  }, [holdings, rf, summary.cash])

  const unrealized = summary.total - summary.invested
  const t = today()
  const div12 = useMemo(() => {
    const from = new Date()
    from.setFullYear(from.getFullYear() - 1)
    const f = from.toISOString().slice(0, 10)
    return dividends.filter((d) => d.date > f && d.date <= t).reduce((s, d) => s + Number(d.amount), 0)
  }, [dividends, t])
  const dayChange = holdings.reduce((s, h) => s + (h.changePct != null ? h.value - h.value / (1 + h.changePct / 100) : 0), 0)

  const tree = useMemo(
    () =>
      [
        ...holdings.map((h) => ({ name: h.ticker, size: h.value, cls: h.cls, gain: h.gainPct })),
        ...rf.map((f) => ({
          name: f.kind + ' ' + (findBank(f.issuer)?.short || (f.issuer || '').split(' ')[0]),
          size: f.v.gross,
          cls: 'Renda Fixa',
          gain: Number(f.amount) > 0 ? ((f.v.gross - Number(f.amount)) / Number(f.amount)) * 100 : 0,
        })),
      ].filter((x) => x.size > 0),
    [holdings, rf],
  )

  if (!holdings.length && !fiHoldings.length)
    return (
      <>
        <h1>Patrimônio</h1>
        <Empty>
          Sua carteira está vazia. <Link to="/importar">Importe do Status Invest ou da B3</Link>, ou cadastre em{' '}
          <Link to="/lancamentos">Transações</Link> e <Link to="/renda-fixa">Renda fixa</Link>.
        </Empty>
      </>
    )

  const filtered = categories
    .map((g) => ({ ...g, items: q ? g.items.filter((h) => h.ticker.includes(q.toUpperCase()) || (h.name || '').toUpperCase().includes(q.toUpperCase())) : g.items }))
    .filter((g) => !q || g.items.length)

  return (
    <>
      <div className="page-h">
        <h1>Patrimônio</h1>
        <div className="row gap">
          <input placeholder="Buscar ativo…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button onClick={() => refreshQuotes(true)} disabled={quotesLoading}>
            {quotesLoading ? 'Atualizando cotações…' : '↻ Atualizar cotações'}
          </button>
        </div>
      </div>
      {fiHoldings.length > 0 && !indices.cdi.length && (
        <div className="alert">
          Os índices do Banco Central (CDI, Selic, IPCA) não carregaram, então a renda fixa aparece pelo valor aplicado, sem rendimento. Recarregue a página em
          alguns minutos.
        </div>
      )}
      {quoteErrors.length > 0 && (
        <div className="alert">Sem cotação automática para: {quoteErrors.join(', ')}. Para esses, o site usa o último preço importado ou o preço médio; você pode definir um preço manual no ✎ do ativo.</div>
      )}

      <Card>
        <div className="hero">
          <div>
            <div className="hero-l">Patrimônio total</div>
            <div className="hero-total">{fmtBRL(summary.total)}</div>
            {dayChange !== 0 && (
              <div className={'small ' + cls(dayChange)}>
                {fmtBRL(dayChange)} hoje ({fmtPct((dayChange / (summary.total - dayChange)) * 100)})
              </div>
            )}
          </div>
          <div className="hero-stats">
            <div>
              <span className="hero-l">Valor aplicado</span>
              <b>{fmtBRL(summary.invested)}</b>
            </div>
            <div>
              <span className="hero-l">Variação</span>
              <b className={cls(unrealized)}>
                {fmtBRL(unrealized)} <small>({fmtPct(summary.invested ? (unrealized / summary.invested) * 100 : 0)})</small>
              </b>
            </div>
            <div>
              <span className="hero-l">Proventos 12 meses</span>
              <b>{fmtBRL(div12)}</b>
            </div>
            {holdings.some((h) => h.currency === 'USD') && <div>
              <span className="hero-l">Dólar</span>
              <b>{fmtBRL(usdBrl)}</b>
              <span className="small muted">{usdBrlSource === 'cotação' ? 'cotação do dia' : usdBrlSource === 'importado' ? 'da importação' : 'valor padrão'}</span>
            </div>}
          </div>
        </div>
        <div className="catbar">
          {categories.map((g) => (
            <div key={g.c} title={`${classLabel(g.c)}: ${fmtPct((g.value / summary.total) * 100)}`} style={{ width: `${(g.value / summary.total) * 100}%`, background: CLASS_COLOR[g.c] }} />
          ))}
        </div>
        <div className="catlegend">
          {categories.map((g) => (
            <a key={g.c} href={'#cat-' + g.c} onClick={(e) => { e.preventDefault(); document.getElementById('cat-' + g.c)?.scrollIntoView({ behavior: 'smooth' }) }}>
              <i className="dot" style={{ background: CLASS_COLOR[g.c] }} />
              {classLabel(g.c)} <span>{fmtPct((g.value / summary.total) * 100)}</span>
            </a>
          ))}
        </div>
      </Card>

      <div className="grid2">
        <Card title="Evolução do patrimônio">
          {wallet ? (
            <Empty>A evolução é registrada para a carteira inteira. Escolha "Carteira inteira" no menu para ver o gráfico.</Empty>
          ) : snapshots.length < 2 ? (
            <Empty>O gráfico se forma com o uso: cada dia em que você abre o site, o patrimônio do dia é registrado.</Empty>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={snapshots.map((s) => ({ ...s, d: fmtDate(s.date) }))}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="d" fontSize={12} />
                <YAxis fontSize={12} tickFormatter={(v) => fmtK(v)} width={60} />
                <Tooltip formatter={tipBRL} />
                <Legend />
                <Area type="monotone" dataKey="total" name="Patrimônio" stroke="#38bdf8" fill="#38bdf833" />
                <Area type="monotone" dataKey="invested" name="Aplicado" stroke="#8b9bb4" fill="#8b9bb422" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </Card>
        <Card
          title="Mapa dos ativos"
          actions={
            <div className="seg">
              <button className={treeMode === 'gain' ? 'on' : ''} onClick={() => setTreeMode('gain')}>Lucro / prejuízo</button>
              <button className={treeMode === 'class' ? 'on' : ''} onClick={() => setTreeMode('class')}>Categoria</button>
            </div>
          }
        >
          <ResponsiveContainer width="100%" height={300}>
            <Treemap data={tree} dataKey="size" nameKey="name" isAnimationActive={false} content={<TreeCell total={summary.total} mode={treeMode} />}>
              <Tooltip formatter={(v: any) => `${fmtBRL(Number(v))} (${fmtPct((Number(v) / summary.total) * 100)})`} />
            </Treemap>
          </ResponsiveContainer>
        </Card>
      </div>

      {filtered.map((g) =>
        g.c === 'Caixa' ? (
          !q && <CashCard key={g.c} total={summary.total} />
        ) : g.c === 'Renda Fixa' ? (
          !q && <RfTable key={g.c} items={rf} value={g.value} total={summary.total} />
        ) : (
          <CategoryTable key={g.c} c={g.c} items={g.items} value={g.value} total={summary.total} onEdit={setEdit} />
        ),
      )}
      {edit && <EditAsset h={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

/** verde para lucro, vermelho para prejuízo; mais forte quanto maior o resultado (satura em ±30%) */
function gainColor(g: number) {
  const t = Math.min(1, Math.abs(g || 0) / 30)
  const mix = (a: number[], b: number[]) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * (0.35 + 0.65 * t))).join(',')})`
  const neutral = [71, 85, 105]
  return g >= 0 ? mix(neutral, [22, 163, 74]) : mix(neutral, [220, 38, 38])
}

function TreeCell(props: any) {
  const { x, y, width, height, name, size, cls: c, total, gain, mode } = props
  if (width <= 0 || height <= 0 || !name) return null
  const fill = mode === 'gain' ? gainColor(gain) : CLASS_COLOR[c] || '#64748b'
  const show = width > 46 && height > 26
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} fill={fill} fillOpacity={0.9} stroke="#0b1120" strokeWidth={2} rx={4} />
      {show && (
        <>
          <text x={x + 6} y={y + 16} fill={mode === 'gain' ? '#fff' : '#0b1120'} fontSize={12} fontWeight={700}>
            {String(name).slice(0, Math.floor(width / 7.5))}
          </text>
          {height > 40 && (
            <text x={x + 6} y={y + 31} fill={mode === 'gain' ? '#f1f5f9' : '#0b1120'} fontSize={11}>
              {mode === 'gain' ? `${gain >= 0 ? '+' : ''}${fmtPct(gain)}` : fmtPct((size / total) * 100)}
            </text>
          )}
        </>
      )}
    </g>
  )
}

function CategoryTable({ c, items, value, total, onEdit }: { c: string; items: Holding[]; value: number; total: number; onEdit: (h: Holding) => void }) {
  const cost = items.reduce((s, h) => s + h.cost, 0)
  const divs = items.reduce((s, h) => s + h.dividends, 0)
  return (
    <section id={'cat-' + c}>
      <Card
        title={
          <span>
            <i className="dot" style={{ background: CLASS_COLOR[c] }} />
            {classLabel(c)} · {fmtBRL(value)} <small className="muted">({fmtPct((value / total) * 100)} da carteira)</small>
          </span>
        }
        actions={
          <span className={cls(value - cost)}>
            {fmtBRL(value - cost)} ({fmtPct(cost ? ((value - cost) / cost) * 100 : 0)})
          </span>
        }
      >
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Ativo</th>
                <th className="num">Preço médio</th>
                <th className="num">Preço atual</th>
                <th className="num">Diferença</th>
                <th className="num">Quantidade</th>
                <th className="num">Patrimônio atual</th>
                <th className="num">Variação hoje</th>
                <th className="num">Variação total</th>
                <th className="num">Proventos</th>
                <th className="num">% na categoria</th>
                <th className="num">% na carteira</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map((h) => {
                const price = h.price ?? h.avg
                return (
                  <tr key={h.ticker}>
                    <td>
                      <div className="tk">
                        <AssetLogo ticker={h.ticker} cls={h.cls} label={h.name} />
                        <div>
                          <b>{h.name && h.ticker.includes('-') ? h.name : h.ticker}</b>
                          <div className="muted small">{h.ticker.includes('-') ? '' : h.name}</div>
                        </div>
                      </div>
                    </td>
                    <td className="num">{fmtMoney(h.avg, h.currency)}</td>
                    <td className="num">
                      {fmtMoney(h.price, h.currency)}
                      {h.priceSource !== 'cotação' && (
                        <div className="muted small">
                          {h.priceSource === 'manual' ? 'manual' : h.priceSource === 'importado' ? `importado ${h.priceDate ? fmtDate(h.priceDate).slice(0, 5) : ''}` : 'sem cotação'}
                        </div>
                      )}
                    </td>
                    <td className={'num ' + cls(price - h.avg)}>{fmtMoney(price - h.avg, h.currency)}</td>
                    <td className="num">{fmtNum(h.qty)}</td>
                    <td className="num">{fmtBRL(h.value)}</td>
                    <td className={'num ' + cls(h.changePct || 0)}>{h.changePct != null ? fmtPct(h.changePct) : '—'}</td>
                    <td className={'num ' + cls(h.gain)}>
                      {fmtBRL(h.gain)}
                      <div className="small">{fmtPct(h.gainPct)}</div>
                    </td>
                    <td className="num">
                      {fmtBRL(h.dividends)}
                      {h.cost > 0 && h.dividends > 0 && <div className="muted small">YoC {fmtPct((h.dividends / h.cost) * 100)}</div>}
                    </td>
                    <td className="num">{fmtPct((h.value / value) * 100)}</td>
                    <td className="num">{fmtPct((h.value / total) * 100)}</td>
                    <td>
                      <button className="ghost" title="Editar ativo" onClick={() => onEdit(h)}>✎</button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <td>{items.length} ativos</td>
                <td colSpan={4} />
                <td className="num">{fmtBRL(value)}</td>
                <td />
                <td className={'num ' + cls(value - cost)}>{fmtBRL(value - cost)}</td>
                <td className="num">{fmtBRL(divs)}</td>
                <td className="num">100%</td>
                <td className="num">{fmtPct((value / total) * 100)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
    </section>
  )
}

function RfTable({ items, value, total }: { items: FiHolding[]; value: number; total: number }) {
  const applied = items.reduce((s, f) => s + Number(f.amount), 0)
  return (
    <section id="cat-Renda Fixa">
      <Card
        title={
          <span>
            <i className="dot" style={{ background: CLASS_COLOR['Renda Fixa'] }} />
            {classLabel('Renda Fixa')} · {fmtBRL(value)} <small className="muted">({fmtPct((value / total) * 100)} da carteira)</small>
          </span>
        }
        actions={<Link to="/renda-fixa">ver detalhes →</Link>}
      >
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Ativo</th>
                <th>Corretora</th>
                <th>Início</th>
                <th>Vencimento</th>
                <th className="num">Aplicado</th>
                <th className="num">Valor bruto</th>
                <th className="num">Rentabilidade</th>
                <th className="num">% na categoria</th>
                <th className="num">% na carteira</th>
              </tr>
            </thead>
            <tbody>
              {items.map((f) => (
                <tr key={f.id}>
                  <td>
                    <div className="tk">
                    <AssetLogo ticker={f.id} cls="Renda Fixa" label={f.issuer || f.name} size={26} />
                    <b>{f.name}</b>
                    {f.tax_exempt && <span className="tag future">isento</span>}
                    </div>
                  </td>
                  <td className="small">{f.broker}</td>
                  <td>{fmtDate(f.start_date)}</td>
                  <td>{fmtDate(f.maturity_date)}</td>
                  <td className="num">{fmtBRL(Number(f.amount))}</td>
                  <td className="num">{fmtBRL(f.v.gross)}</td>
                  <td className={'num ' + cls(f.v.gross - Number(f.amount))}>
                    {fmtBRL(f.v.gross - Number(f.amount))}
                    <div className="small">{fmtPct(((f.v.gross - Number(f.amount)) / Number(f.amount)) * 100)}</div>
                  </td>
                  <td className="num">{fmtPct((f.v.gross / value) * 100)}</td>
                  <td className="num">{fmtPct((f.v.gross / total) * 100)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>{items.length} aplicações</td>
                <td colSpan={3} />
                <td className="num">{fmtBRL(applied)}</td>
                <td className="num">{fmtBRL(value)}</td>
                <td className={'num ' + cls(value - applied)}>{fmtBRL(value - applied)}</td>
                <td className="num">100%</td>
                <td className="num">{fmtPct((value / total) * 100)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
    </section>
  )
}

function EditAsset({ h, onClose }: { h: Holding; onClose: () => void }) {
  const { assets, reload } = useStore()
  const a = assets.get(h.ticker)
  const [c, setC] = useState<AssetClass>(h.cls)
  const [name, setName] = useState(a?.name || '')
  const [price, setPrice] = useState(a?.manual_price != null ? String(a.manual_price) : '')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    await db.upsert('assets', [
      { ticker: h.ticker, class: c, name: name || null, manual_price: price.trim() ? parseNum(price) : null, target_pct: a?.target_pct ?? null },
    ])
    await reload()
    onClose()
  }

  return (
    <Modal title={`Editar ${h.ticker}`} onClose={onClose}>
      <div className="form">
        <Field label="Classe">
          <select value={c} onChange={(e) => setC(e.target.value as AssetClass)}>
            {ASSET_CLASSES.map((x) => (
              <option key={x} value={x}>{classLabel(x)}</option>
            ))}
          </select>
        </Field>
        <Field label="Nome">
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={`Preço manual (${h.currency === 'USD' ? 'US$' : 'R$'})`} hint="Deixe vazio para usar a cotação automática ou o último preço importado">
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" />
        </Field>
      </div>
      <div className="row gap end">
        <button onClick={onClose}>Cancelar</button>
        <button className="primary" onClick={save} disabled={busy}>Salvar</button>
      </div>
    </Modal>
  )
}

function CashCard({ total }: { total: number }) {
  const { settings, reload } = useStore()
  const [v, setV] = useState('')
  const [editing, setEditing] = useState(false)
  const cash = Number(settings.cash) || 0
  async function save() {
    const n = parseNum(v)
    if (!Number.isFinite(n) || n < 0) return
    await db.upsert('settings', [{ cash: n, cash_date: today() }])
    await reload()
    setEditing(false)
  }
  return (
    <section id="cat-Caixa">
      <Card
        title={
          <span className="row gap">
            <i className="dot" style={{ background: CLASS_COLOR.Caixa }} />
            Caixa · {fmtBRL(cash)} <small className="muted">({fmtPct((cash / total) * 100)} da carteira)</small>
          </span>
        }
        actions={!editing && <button onClick={() => { setV(String(cash).replace('.', ',')); setEditing(true) }}>Alterar saldo</button>}
      >
        {editing ? (
          <div className="row gap">
            <input value={v} onChange={(e) => setV(e.target.value)} inputMode="decimal" autoFocus style={{ maxWidth: 180 }} />
            <button className="primary" onClick={save}>Salvar</button>
            <button onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        ) : (
          <p className="small muted">
            Dinheiro parado na corretora{settings.cash_date ? `, atualizado em ${fmtDate(settings.cash_date)}` : ''}. Vem da importação do Status Invest ou você altera aqui.
          </p>
        )}
      </Card>
    </section>
  )
}
