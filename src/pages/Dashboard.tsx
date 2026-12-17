import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useStore } from '../lib/store'
import { cls, fmtBRL, fmtDate, fmtPct, MONTHS, today } from '../lib/format'
import { cdiAccum } from '../lib/fixedIncome'
import { Card, CLASS_COLOR, Empty, Stat } from '../ui'

const tipBRL = (v: any) => fmtBRL(Number(v))

export default function Dashboard() {
  const { summary, holdings, fiHoldings, dividends, snapshots, transactions, fixedIncome, indices, refreshQuotes, quotesLoading, quoteErrors, settings } = useStore()

  useEffect(() => {
    refreshQuotes()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holdings.length])

  const byClass = useMemo(() => {
    const m = new Map<string, number>()
    for (const h of holdings) m.set(h.cls, (m.get(h.cls) || 0) + h.value)
    const rf = fiHoldings.filter((f) => f.v.status === 'ativo').reduce((s, f) => s + f.v.net, 0)
    if (rf > 0) m.set('Renda Fixa', rf)
    return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
  }, [holdings, fiHoldings])

  const divMonthly = useMemo(() => {
    const now = new Date()
    const out: { m: string; key: string; valor: number }[] = []
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      out.push({ key, m: `${MONTHS[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`, valor: 0 })
    }
    for (const d of dividends) {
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
        <h1>Início</h1>
        <Empty>
          Sua carteira está vazia. Comece <Link to="/importar">importando os extratos da B3</Link>, ou cadastre em{' '}
          <Link to="/lancamentos">Lançamentos</Link> e <Link to="/renda-fixa">Renda fixa</Link>.
        </Empty>
      </>
    )

  return (
    <>
      <div className="page-h">
        <h1>Início</h1>
        <button onClick={() => refreshQuotes(true)} disabled={quotesLoading}>
          {quotesLoading ? 'Atualizando cotações…' : '↻ Atualizar cotações'}
        </button>
      </div>
      {!settings.brapi_token && (
        <div className="alert">
          Sem token da brapi.dev, só algumas cotações funcionam. Cadastre um token gratuito em <Link to="/config">Configurações</Link>.
        </div>
      )}
      {quoteErrors.length > 0 && (
        <div className="alert">
          Sem cotação para: {quoteErrors.join(', ')}. Usando o preço médio. Você pode definir um preço manual na <Link to="/carteira">Carteira</Link>.
        </div>
      )}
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
        <Card title="Composição">
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={byClass} dataKey="value" nameKey="name" innerRadius={60} outerRadius={100} paddingAngle={2}>
                {byClass.map((e) => (
                  <Cell key={e.name} fill={CLASS_COLOR[e.name] || '#64748b'} />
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
              <Bar dataKey="valor" name="Proventos" fill="#16a34a" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card title="Evolução do patrimônio">
        {snapshots.length < 2 ? (
          <Empty>O gráfico se forma com o uso: a cada dia em que você abre o site, o patrimônio do dia é registrado.</Empty>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={snapshots.map((s) => ({ ...s, d: fmtDate(s.date) }))}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="d" fontSize={12} />
              <YAxis fontSize={12} tickFormatter={(v) => `${Math.round(v / 1000)}k`} width={50} />
              <Tooltip formatter={tipBRL} />
              <Legend />
              <Area type="monotone" dataKey="total" name="Patrimônio" stroke="#2563eb" fill="#2563eb33" />
              <Area type="monotone" dataKey="invested" name="Aplicado" stroke="#64748b" fill="#64748b22" />
            </AreaChart>
          </ResponsiveContainer>
        )}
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

function MoverList({ items }: { items: { ticker: string; changePct?: number; price: number | null }[] }) {
  return (
    <table>
      <tbody>
        {items.map((h) => (
          <tr key={h.ticker}>
            <td><b>{h.ticker}</b></td>
            <td className="num">{fmtBRL(h.price)}</td>
            <td className={'num ' + cls(h.changePct || 0)}>{fmtPct(h.changePct)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
