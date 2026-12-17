import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore, type Holding } from '../lib/store'
import { cls, fmtBRL, fmtNum, fmtPct, parseNum } from '../lib/format'
import { ASSET_CLASSES, type AssetClass } from '../lib/types'
import { db } from '../lib/db'
import { Card, CLASS_COLOR, Empty, Field, Modal } from '../ui'

export default function Carteira() {
  const { holdings, summary, refreshQuotes, quotesLoading, fiHoldings } = useStore()
  const [edit, setEdit] = useState<Holding | null>(null)
  const [q, setQ] = useState('')

  useEffect(() => {
    refreshQuotes()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const groups = useMemo(() => {
    const m = new Map<string, Holding[]>()
    for (const h of holdings) {
      if (q && !h.ticker.includes(q.toUpperCase())) continue
      if (!m.has(h.cls)) m.set(h.cls, [])
      m.get(h.cls)!.push(h)
    }
    return [...m.entries()].sort((a, b) => sum(b[1]) - sum(a[1]))
  }, [holdings, q])

  const rf = fiHoldings.filter((f) => f.v.status === 'ativo')

  return (
    <>
      <div className="page-h">
        <h1>Carteira</h1>
        <div className="row gap">
          <input placeholder="Filtrar ativo…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button onClick={() => refreshQuotes(true)} disabled={quotesLoading}>{quotesLoading ? 'Atualizando…' : '↻ Cotações'}</button>
        </div>
      </div>
      {!holdings.length && <Empty>Nenhuma posição em renda variável. <Link to="/importar">Importe da B3</Link> ou faça um lançamento.</Empty>}
      {groups.map(([c, items]) => {
        const total = sum(items)
        const cost = items.reduce((s, h) => s + h.cost, 0)
        return (
          <Card
            key={c}
            title={
              <span>
                <i className="dot" style={{ background: CLASS_COLOR[c] }} /> {c} · {fmtBRL(total)}{' '}
                <small className="muted">({fmtPct((total / summary.total) * 100)} do patrimônio)</small>
              </span>
            }
            actions={<span className={cls(total - cost)}>{fmtPct(cost ? ((total - cost) / cost) * 100 : 0)}</span>}
          >
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Ativo</th>
                    <th className="num">Qtd.</th>
                    <th className="num">Preço médio</th>
                    <th className="num">Preço atual</th>
                    <th className="num">Dia</th>
                    <th className="num">Saldo</th>
                    <th className="num">Rentab.</th>
                    <th className="num">Proventos</th>
                    <th className="num">% classe</th>
                    <th className="num">% carteira</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((h) => (
                    <tr key={h.ticker}>
                      <td>
                        <b>{h.ticker}</b>
                        <div className="muted small">{h.name}</div>
                      </td>
                      <td className="num">{fmtNum(h.qty)}</td>
                      <td className="num">{fmtBRL(h.avg)}</td>
                      <td className="num">
                        {fmtBRL(h.price)}
                        {h.priceSource !== 'cotação' && <div className="muted small">{h.priceSource === 'manual' ? 'manual' : 'sem cotação'}</div>}
                      </td>
                      <td className={'num ' + cls(h.changePct || 0)}>{h.changePct != null ? fmtPct(h.changePct) : '—'}</td>
                      <td className="num">{fmtBRL(h.value)}</td>
                      <td className={'num ' + cls(h.gain)}>
                        {fmtPct(h.gainPct)}
                        <div className="small">{fmtBRL(h.gain)}</div>
                      </td>
                      <td className="num">
                        {fmtBRL(h.dividends)}
                        {h.cost > 0 && h.dividends > 0 && <div className="muted small">YoC {fmtPct((h.dividends / h.cost) * 100)}</div>}
                      </td>
                      <td className="num">{fmtPct((h.value / total) * 100)}</td>
                      <td className="num">{fmtPct((h.value / summary.total) * 100)}</td>
                      <td>
                        <button className="ghost" title="Editar ativo" onClick={() => setEdit(h)}>✎</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      })}
      {rf.length > 0 && (
        <Card
          title={
            <span>
              <i className="dot" style={{ background: CLASS_COLOR['Renda Fixa'] }} /> Renda fixa · {fmtBRL(summary.fixed)}
            </span>
          }
          actions={<Link to="/renda-fixa">ver detalhes →</Link>}
        >
          <p className="muted">{rf.length} aplicações ativas (valor líquido estimado de IR).</p>
        </Card>
      )}
      {edit && <EditAsset h={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

const sum = (xs: Holding[]) => xs.reduce((s, h) => s + h.value, 0)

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
            {ASSET_CLASSES.map((x) => <option key={x}>{x}</option>)}
          </select>
        </Field>
        <Field label="Nome">
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Preço manual (R$)" hint="Deixe vazio para usar a cotação automática">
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
