import { AssetLogo } from '../AssetLogo'
import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useStore } from '../lib/store'
import { cls, fmtBRL, fmtMoney, fmtDate, fmtPct, MONTHS, today } from '../lib/format'
import { cdiAccum } from '../lib/fixedIncome'
import { Card, CLASS_COLOR, classLabel, Empty, PALETTE, Stat } from '../ui'

const tipBRL = (v: any) => fmtBRL(Number(v))

export default function Composicao() {
  const { summary, holdings, fiHoldings, dividends, transactions, fixedIncome, indices, refreshQuotes } = useStore()

  useEffect(() => {
    refreshQuotes()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holdings.length])

  const byClass = useMemo(() => {
    const m = new Map<string, number>()
    for (const h of holdings) m.set(h.cls, (m.get(h.cls) || 0) + h.value)
    const rf = fiHoldings.filter((f) => f.v.status === 'ativo').reduce((s, f) => s + f.v.gross, 0)
    if (rf > 0) m.set('Renda Fixa', rf)
    return [...m.entries()].map(([c, value]) => ({ c, name: classLabel(c), value })).sort((a, b) => b.value - a.value)
  }, [holdings, fiHoldings])
  const byAsset = useMemo(() => {
    const top = holdings.slice(0, 14).map((h) => ({ name: h.ticker.includes('-') ? h.name || h.ticker : h.ticker, value: h.value }))
    const rest = holdings.slice(14).reduce((s, h) => s + h.value, 0)
    return rest > 0 ? [...top, { name: 'Demais', value: rest }] : top
  }, [holdings])

  const divMonthly = useMemo(() => {
    const now = new Date()
    const out: { m: string; key: string; valor: number }[] = []
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      out.push({ key, m: `${MONTHS[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`, valor: 0 })
    }
    const t = today()
    for (const d of dividends) {
      if (d.date > t) continue
      const r = out.find((o) => o.key === d.date.slice(0, 7))
      if (r) r.valor += Number(d.amount)
    }
    return out
  }, [dividends])
  const div12 = divMonthly.reduce((s, r) => s + r.valor, 0)

  const unrealized = summary.total - summary.invested
  const totalGain = unrealized + summary.dividends + summary.realized
  const firstDate = useMemo(() => {
    const ds = [...transactions.map((t) => t.date), ...fixedIncome.map((f) => f.start_date)].sort()
    return ds[0]
  }, [transactions, fixedIncome])
  const cdi = firstDate && indices.cdi.length ? cdiAccum(indices, firstDate, today()) : null

  const movers = holdings.filter((h) => h.changePct != null).sort((a, b) => (b.changePct || 0) - (a.changePct || 0))

  if (!holdings.length && !fiHoldings.length)
    return (
      <>
        <h1>Composição</h1>
        <Empty>
          Sua carteira está vazia. Comece <Link to="/importar">importando os extratos da B3</Link>, ou cadastre em{' '}
          <Link to="/lancamentos">Lançamentos</Link> e <Link to="/renda-fixa">Renda fixa</Link>.
        </Empty>
      </>
    )

  return (
    <>
      <h1>Composição</h1>
      <div className="stats">
        <Stat label="Patrimônio" value={fmtBRL(summary.total)} sub={`Renda variável ${fmtBRL(summary.variable)} · Renda fixa ${fmtBRL(summary.fixed)}`} />
        <Stat label="Valor aplicado" value={fmtBRL(summary.invested)} sub="custo das posições abertas" />
        <Stat label="Valorização" value={fmtBRL(unrealized)} tone={cls(unrealized)} sub={fmtPct(summary.invested ? (unrealized / summary.invested) * 100 : 0)} />
        <Stat
          label="Lucro total"
          value={fmtBRL(totalGain)}
          tone={cls(totalGain)}
          sub={`valorização + proventos ${fmtBRL(summary.dividends)} + vendas ${fmtBRL(summary.realized)}`}
        />
        <Stat label="Proventos 12 meses" value={fmtBRL(div12)} sub={`média ${fmtBRL(div12 / 12)}/mês`} />
        {cdi != null && <Stat label="CDI no período" value={fmtPct(cdi)} sub={`desde ${fmtDate(firstDate)}`} />}
      </div>

      <div className="grid2">
        <Card title="Por categoria">
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={byClass} dataKey="value" nameKey="name" innerRadius={60} outerRadius={100} paddingAngle={2}>
                {byClass.map((e) => (
                  <Cell key={e.c} fill={CLASS_COLOR[e.c] || '#64748b'} stroke="#121a2c" />
                ))}
              </Pie>
              <Tooltip formatter={(v: any) => `${fmtBRL(Number(v))} (${fmtPct((Number(v) / summary.total) * 100)})`} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Proventos recebidos (12 meses)">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={divMonthly}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="m" fontSize={12} />
              <YAxis fontSize={12} tickFormatter={(v) => `R$${Math.round(v)}`} width={60} />
              <Tooltip formatter={tipBRL} />
              <Bar dataKey="valor" name="Proventos" fill="#34d399" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card title="Por ativo">
        <ResponsiveContainer width="100%" height={320}>
          <PieChart>
            <Pie data={byAsset} dataKey="value" nameKey="name" innerRadius={70} outerRadius={120} paddingAngle={1}>
              {byAsset.map((e, i) => (
                <Cell key={e.name} fill={PALETTE[i % PALETTE.length]} stroke="#121a2c" />
              ))}
            </Pie>
            <Tooltip formatter={(v: any) => `${fmtBRL(Number(v))} (${fmtPct((Number(v) / summary.total) * 100)})`} />
            <Legend layout="vertical" align="right" verticalAlign="middle" />
          </PieChart>
        </ResponsiveContainer>
      </Card>

      {movers.length > 0 && (
        <div className="grid2">
          <Card title="Maiores altas do dia">
            <MoverList items={movers.slice(0, 5)} />
          </Card>
          <Card title="Maiores baixas do dia">
            <MoverList items={[...movers].reverse().slice(0, 5)} />
          </Card>
        </div>
      )}
    </>
  )
}

function MoverList({ items }: { items: { ticker: string; cls: string; name?: string | null; changePct?: number; price: number | null; currency: 'BRL' | 'USD' }[] }) {
  return (
    <table>
      <tbody>
        {items.map((h) => (
          <tr key={h.ticker}>
            <td><div className="tk"><AssetLogo ticker={h.ticker} cls={h.cls} label={h.name} size={24} /><b>{h.ticker}</b></div></td>
            <td className="num">{fmtMoney(h.price, h.currency)}</td>
            <td className={'num ' + cls(h.changePct || 0)}>{fmtPct(h.changePct)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
