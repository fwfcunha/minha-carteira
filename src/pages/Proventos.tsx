import { AssetLogo } from '../AssetLogo'
import { classOf } from '../lib/portfolio'
import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useStore } from '../lib/store'
import { db } from '../lib/db'
import { fmtBRL, fmtDate, MONTHS, parseNum, today } from '../lib/format'
import type { DividendType } from '../lib/types'
import { Card, Empty, Field } from '../ui'

const TYPES: DividendType[] = ['Dividendo', 'JCP', 'Rendimento', 'Amortização', 'Outro']
const COLORS: Record<string, string> = { Dividendo: '#38bdf8', JCP: '#fbbf24', Rendimento: '#34d399', Amortização: '#a78bfa', Outro: '#94a3b8' }

export default function Proventos() {
  const { dividends, reload, holdings, assets } = useStore()
  const years = useMemo(() => [...new Set(dividends.map((d) => d.date.slice(0, 4)))].sort().reverse(), [dividends])
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [f, setF] = useState({ date: today(), ticker: '', type: 'Dividendo' as DividendType, amount: '' })
  const [q, setQ] = useState('')

  const inYear = dividends.filter((d) => d.date.startsWith(year))
  const monthly = useMemo(() => {
    const rows = MONTHS.map((m) => ({ m, ...Object.fromEntries(TYPES.map((t) => [t, 0])) })) as any[]
    for (const d of inYear) rows[Number(d.date.slice(5, 7)) - 1][d.type] += Number(d.amount)
    return rows
  }, [inYear])
  const yearly = useMemo(() => {
    const m = new Map<string, number>()
    for (const d of dividends) m.set(d.date.slice(0, 4), (m.get(d.date.slice(0, 4)) || 0) + Number(d.amount))
    return [...m.entries()].sort().map(([ano, valor]) => ({ ano, valor }))
  }, [dividends])
  const byTicker = useMemo(() => {
    const m = new Map<string, number>()
    for (const d of inYear) m.set(d.ticker, (m.get(d.ticker) || 0) + Number(d.amount))
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [inYear])
  const totalYear = inYear.reduce((s, d) => s + Number(d.amount), 0)
  const td = today()
  const future = dividends.filter((d) => d.date > td)
  const futureTotal = future.reduce((s, d) => s + Number(d.amount), 0)
  const list = dividends.filter((d) => !q || d.ticker.includes(q.toUpperCase())).sort((a, b) => b.date.localeCompare(a.date))

  async function add() {
    const amount = parseNum(f.amount)
    if (!f.ticker || amount <= 0) return
    await db.insert('dividends', [{ ...f, ticker: f.ticker.trim().toUpperCase(), amount, source: 'manual' }])
    setF({ ...f, ticker: '', amount: '' })
    await reload()
  }
  async function del(id: string) {
    if (!confirm('Excluir este provento?')) return
    await db.remove('dividends', [id])
    await reload()
  }

  return (
    <>
      <div className="page-h">
        <h1>Proventos</h1>
        <select value={year} onChange={(e) => setYear(e.target.value)}>
          {[...new Set([String(new Date().getFullYear()), ...years])].map((y) => <option key={y}>{y}</option>)}
        </select>
      </div>
      <div className="stats">
        <div className="stat"><span className="stat-l">Total em {year}</span><strong className="stat-v">{fmtBRL(totalYear)}</strong></div>
        <div className="stat"><span className="stat-l">Média mensal</span><strong className="stat-v">{fmtBRL(totalYear / 12)}</strong></div>
        <div className="stat"><span className="stat-l">Total histórico</span><strong className="stat-v">{fmtBRL(dividends.filter((d) => d.date <= td).reduce((s, d) => s + Number(d.amount), 0))}</strong></div>
        {futureTotal > 0 && <div className="stat"><span className="stat-l">A receber</span><strong className="stat-v pos">{fmtBRL(futureTotal)}</strong><span className="stat-s">{future.length} pagamentos anunciados</span></div>}
      </div>
      <div className="grid2">
        <Card title={`Por mês em ${year}`}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={monthly}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="m" fontSize={12} />
              <YAxis fontSize={12} width={60} tickFormatter={(v) => `R$${Math.round(v)}`} />
              <Tooltip formatter={(v: any) => fmtBRL(Number(v))} />
              <Legend />
              {TYPES.map((t) => <Bar key={t} dataKey={t} stackId="a" fill={COLORS[t]} />)}
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Por ano">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={yearly}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="ano" fontSize={12} />
              <YAxis fontSize={12} width={60} tickFormatter={(v) => `R$${Math.round(v)}`} />
              <Tooltip formatter={(v: any) => fmtBRL(Number(v))} />
              <Bar dataKey="valor" name="Proventos" fill="#16a34a" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>
      <div className="grid2">
        <Card title={`Por ativo em ${year}`}>
          {!byTicker.length ? <Empty>Nada recebido neste ano.</Empty> : (
            <table>
              <tbody>
                {byTicker.map(([t, v]) => {
                  const h = holdings.find((x) => x.ticker === t)
                  return (
                    <tr key={t}>
                      <td><b>{t}</b></td>
                      <td className="num">{fmtBRL(v)}</td>
                      <td className="num muted small">{h && h.cost > 0 ? `YoC ${((v / h.cost) * 100).toFixed(2).replace('.', ',')}%` : ''}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="Lançar provento manualmente">
          <div className="form grid-form">
            <Field label="Data de pagamento"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
            <Field label="Ativo"><input value={f.ticker} onChange={(e) => setF({ ...f, ticker: e.target.value })} /></Field>
            <Field label="Tipo">
              <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as DividendType })}>
                {TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Valor líquido (R$)"><input value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} inputMode="decimal" /></Field>
          </div>
          <div className="row end"><button className="primary" onClick={add}>Adicionar</button></div>
        </Card>
      </div>
      <Card title={`Histórico (${list.length})`} actions={<input placeholder="Ativo" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 100 }} />}>
        {!list.length ? <Empty>Nenhum provento. Importe do Status Invest ou o extrato de Movimentação da B3.</Empty> : (
          <div className="scroll">
            <table>
              <thead><tr><th>Data</th><th>Ativo</th><th>Tipo</th><th className="num">Valor</th><th>Corretora</th><th></th></tr></thead>
              <tbody>
                {list.slice(0, 500).map((d) => (
                  <tr key={d.id}>
                    <td>{fmtDate(d.date)}{d.date > td && <span className="tag future" style={{ marginLeft: 6 }}>a receber</span>}</td>
                    <td><div className="tk"><AssetLogo ticker={d.ticker} cls={classOf(d.ticker, assets)} label={assets.get(d.ticker)?.name} size={24} /><b>{d.ticker}</b></div></td>
                    <td><span className="tag" style={{ background: COLORS[d.type] + '22', color: COLORS[d.type] }}>{d.type}</span></td>
                    <td className="num">{fmtBRL(Number(d.amount))}</td>
                    <td className="small">{d.broker}</td>
                    <td><button className="ghost" onClick={() => del(d.id)}>🗑</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
