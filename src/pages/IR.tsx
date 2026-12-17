import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { amortizationsOf, classOf, computeIR, computePositions } from '../lib/portfolio'
import { cls, fmtBRL, fmtNum, MONTHS } from '../lib/format'
import { valueFixedIncome } from '../lib/fixedIncome'
import { Card, Empty } from '../ui'

const GRUPO: Record<string, string> = {
  Ação: '03 - Participações societárias / 01 - Ações',
  FII: '07 - Fundos / 03 - Fundos de Investimento Imobiliário',
  Fiagro: '07 - Fundos / 02 - Fiagro',
  ETF: '07 - Fundos / 08 - Fundos de índice (ETF)',
  BDR: '04 - Aplicações e investimentos / 04 - BDR',
  Cripto: '08 - Criptoativos',
}

export default function IR() {
  const { all, assets, indices } = useStore()
  const { transactions, dividends, fixedIncome } = all
  const amortizations = useMemo(() => amortizationsOf(dividends), [dividends])
  const months = useMemo(() => computeIR(transactions, assets, amortizations), [transactions, assets, amortizations])
  const years = useMemo(() => {
    const s = new Set([...transactions.map((t) => t.date.slice(0, 4)), ...dividends.map((d) => d.date.slice(0, 4))])
    s.add(String(new Date().getFullYear() - 1))
    return [...s].sort().reverse()
  }, [transactions, dividends])
  const [year, setYear] = useState(String(new Date().getFullYear() - 1))
  const yMonths = months.filter((m) => m.month.startsWith(year))

  const bens = useMemo(() => {
    const end = `${year}-12-31`
    const prevEnd = `${Number(year) - 1}-12-31`
    const cur = computePositions(transactions, { until: end, amortizations }).positions
    const prev = new Map(computePositions(transactions, { until: prevEnd, amortizations }).positions.map((p) => [p.ticker, p]))
    const tickers = new Set([...cur.filter((p) => p.qty > 0).map((p) => p.ticker), ...[...prev.values()].filter((p) => p.qty > 0).map((p) => p.ticker)])
    const curMap = new Map(cur.map((p) => [p.ticker, p]))
    return [...tickers].sort().map((t) => ({
      ticker: t,
      cls: classOf(t, assets),
      qty: curMap.get(t)?.qty || 0,
      cost: curMap.get(t)?.cost || 0,
      prevCost: prev.get(t)?.cost || 0,
    }))
  }, [transactions, assets, year, amortizations])

  const rf = useMemo(() => {
    const end = `${year}-12-31`
    return fixedIncome
      .filter((f) => f.start_date <= end && !(f.redeemed_at && f.redeemed_at <= end) && !(f.maturity_date && f.maturity_date <= end))
      .map((f) => ({ f, v: valueFixedIncome({ ...f, current_value_override: null }, indices, end) }))
  }, [fixedIncome, indices, year])

  const rend = useMemo(() => {
    const r = { isento: new Map<string, number>(), jcp: new Map<string, number>() }
    for (const d of dividends.filter((d) => d.date.startsWith(year))) {
      const m = d.type === 'JCP' ? r.jcp : r.isento
      m.set(d.ticker, (m.get(d.ticker) || 0) + Number(d.amount))
    }
    return r
  }, [dividends, year])
  const sumMap = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0)
  const pendingDarf = months.filter((m) => m.darf >= 10)

  return (
    <>
      <div className="page-h">
        <h1>Imposto de renda</h1>
        <select value={year} onChange={(e) => setYear(e.target.value)}>
          {years.map((y) => <option key={y}>{y}</option>)}
        </select>
      </div>
      <div className="alert">
        Cálculo auxiliar para operações comuns (swing trade), pelo preço médio. Day trade, opções e custos de corretagem não informados não são
        considerados. Confira sempre com o informe da corretora antes de declarar ou pagar DARF.
      </div>

      <Card title={`Apuração mensal ${year}`}>
        {!yMonths.length ? <Empty>Nenhuma venda em {year}.</Empty> : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Mês</th><th className="num">Vendas ações</th><th className="num">Lucro ações</th><th className="num">Lucro BDR/ETF</th>
                  <th className="num">Lucro FII</th><th className="num">Prejuízo a compensar</th><th className="num">DARF (6015)</th>
                </tr>
              </thead>
              <tbody>
                {yMonths.map((m) => (
                  <tr key={m.month}>
                    <td>{MONTHS[Number(m.month.slice(5)) - 1]}/{m.month.slice(0, 4)}</td>
                    <td className="num">{fmtBRL(m.salesAcoes)}{m.salesAcoes > 0 && <div className="muted small">{m.exemptAcoes ? 'isento (≤ R$ 20 mil)' : 'tributável'}</div>}</td>
                    <td className={'num ' + cls(m.profitAcoes)}>{fmtBRL(m.profitAcoes)}</td>
                    <td className={'num ' + cls(m.profitOutros)}>{fmtBRL(m.profitOutros)}</td>
                    <td className={'num ' + cls(m.profitFii)}>{fmtBRL(m.profitFii)}</td>
                    <td className="num small">comum {fmtBRL(m.lossComum)}<br />FII {fmtBRL(m.lossFii)}</td>
                    <td className="num"><b>{fmtBRL(m.darf)}</b>{m.darf > 0 && m.darf < 10 && <div className="muted small">abaixo de R$10: acumula</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pendingDarf.length > 0 && <p className="small muted">DARF vence no último dia útil do mês seguinte à venda. Alíquotas: 15% (ações, BDR, ETF) e 20% (FII).</p>}
      </Card>

      <Card title={`Bens e direitos em 31/12/${year}`}>
        {!bens.length && !rf.length ? <Empty>Sem posições.</Empty> : (
          <div className="scroll">
            <table>
              <thead><tr><th>Ativo</th><th>Grupo / código</th><th className="num">Quantidade</th><th className="num">Situação em 31/12/{Number(year) - 1}</th><th className="num">Situação em 31/12/{year}</th></tr></thead>
              <tbody>
                {bens.map((b) => (
                  <tr key={b.ticker}>
                    <td><b>{b.ticker}</b></td>
                    <td className="small">{GRUPO[b.cls] || '—'}</td>
                    <td className="num">{fmtNum(b.qty)}</td>
                    <td className="num">{fmtBRL(b.prevCost)}</td>
                    <td className="num">{fmtBRL(b.cost)}</td>
                  </tr>
                ))}
                {rf.map(({ f, v }) => (
                  <tr key={f.id}>
                    <td><b>{f.name}</b></td>
                    <td className="small">04 - Aplicações e investimentos / {f.kind === 'Tesouro Direto' ? '02 - Títulos públicos' : '02 - Títulos de crédito (CDB, LCI, LCA...)'}</td>
                    <td className="num">—</td>
                    <td className="num muted small">informe da instituição</td>
                    <td className="num">{fmtBRL(v.gross)}<div className="muted small">estimado; use o informe</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="small muted">Ações e fundos são declarados pelo custo de aquisição (não pelo valor de mercado). Renda fixa: use o saldo do informe de rendimentos.</p>
      </Card>

      <div className="grid2">
        <Card title={`Rendimentos isentos ${year}`} actions={<b>{fmtBRL(sumMap(rend.isento))}</b>}>
          <p className="small muted">Dividendos (código 09) e rendimentos de FII (código 26).</p>
          <table><tbody>{[...rend.isento.entries()].sort().map(([t, v]) => <tr key={t}><td>{t}</td><td className="num">{fmtBRL(v)}</td></tr>)}</tbody></table>
        </Card>
        <Card title={`Tributação exclusiva ${year}`} actions={<b>{fmtBRL(sumMap(rend.jcp))}</b>}>
          <p className="small muted">Juros sobre capital próprio (código 10), valores líquidos.</p>
          <table><tbody>{[...rend.jcp.entries()].sort().map(([t, v]) => <tr key={t}><td>{t}</td><td className="num">{fmtBRL(v)}</td></tr>)}</tbody></table>
        </Card>
      </div>
    </>
  )
}
