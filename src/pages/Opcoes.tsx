import { useEffect, useMemo, useState } from 'react'
import { AssetLogo } from '../AssetLogo'
import { useStore } from '../lib/store'
import { fmtBRL, fmtDate, fmtNum, fmtPct, parseNum, today } from '../lib/format'
import { bestPick, evaluate, loadOptions, type CallPick, type OptionsData } from '../lib/options'
import { Card, Empty, Stat } from '../ui'

const LOT = 100
const PREFS = 'mc_options_prefs'

function loadPrefs() {
  try {
    return { minDistance: '3', minTrades: '5', aboveAvg: true, ...JSON.parse(localStorage.getItem(PREFS) || '{}') }
  } catch {
    return { minDistance: '3', minTrades: '5', aboveAvg: true }
  }
}

export default function Opcoes() {
  // opções valem para a carteira inteira, seja qual for a subcarteira escolhida no menu
  const { all } = useStore()
  const holdings = all.holdings
  const [data, setData] = useState<OptionsData | null | undefined>(undefined)
  const [prefs, setPrefs] = useState(loadPrefs)
  const [expiry, setExpiry] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})

  useEffect(() => {
    loadOptions().then(setData)
  }, [])
  useEffect(() => {
    localStorage.setItem(PREFS, JSON.stringify(prefs))
  }, [prefs])

  const t = today()

  // ativos da carteira que têm calls negociadas na B3
  const mine = useMemo(() => (data ? holdings.filter((h) => data.calls[h.ticker]?.length) : []), [data, holdings])

  // vencimentos disponíveis nos meus ativos; o padrão é o vencimento mensal mais próximo que ainda não passou
  const expiries = useMemo(() => {
    const m = new Map<string, boolean>()
    for (const h of mine) for (const c of data!.calls[h.ticker]) if (c.expiry >= t) m.set(c.expiry, (m.get(c.expiry) ?? true) && c.weekly)
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, weekly]) => ({ d, weekly }))
  }, [mine, data, t])
  const exp = expiry && expiries.some((e) => e.d === expiry) ? expiry : expiries.find((e) => !e.weekly)?.d || expiries[0]?.d || ''

  const rows = useMemo(() => {
    if (!data || !exp) return []
    const filters = { minDistance: parseNum(prefs.minDistance), minTrades: parseNum(prefs.minTrades), aboveAvg: !!prefs.aboveAvg }
    return mine
      .map((h) => {
        const spot = h.priceSource === 'cotação' && h.price ? h.price : data.spot[h.ticker] || h.price || h.avg
        const lots = Math.floor(h.qty / LOT)
        const picks = evaluate(
          data.calls[h.ticker].filter((c) => c.expiry === exp && c.strike >= spot * 0.97),
          spot,
          h.avg,
          t,
          filters,
        )
        const best = bestPick(picks)
        return { h, spot, lots, picks, best, total: best ? best.premium * lots * LOT : 0 }
      })
      .sort((a, b) => b.total - a.total || b.h.value - a.h.value)
  }, [data, mine, exp, prefs, t])

  const withLots = rows.filter((r) => r.lots > 0)
  const totalPremium = withLots.reduce((s, r) => s + r.total, 0)
  const covered = withLots.filter((r) => r.best).reduce((s, r) => s + r.lots * LOT * r.spot, 0)
  const noOptions = data ? holdings.filter((h) => (h.cls === 'Ação' || h.cls === 'ETF' || h.cls === 'BDR') && !data.calls[h.ticker]?.length) : []

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Opções</h1>
          <span className="muted small">
            Venda coberta de opções de compra (calls) das ações que você tem
            {data && <> · preços do pregão de {fmtDate(data.date)}</>}
          </span>
        </div>
        {expiries.length > 0 && (
          <div className="row gap">
            <label className="row gap">
              Vencimento
              <select value={exp} onChange={(e) => setExpiry(e.target.value)}>
                {expiries.map((e) => (
                  <option key={e.d} value={e.d}>
                    {fmtDate(e.d)}
                    {e.weekly ? ' (semanal)' : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>

      {data === undefined ? (
        <Empty>Carregando as opções…</Empty>
      ) : data === null ? (
        <Empty>Ainda não há dados de opções publicados. Eles são baixados da B3 todo dia útil de manhã; tente de novo mais tarde.</Empty>
      ) : !mine.length ? (
        <Empty>Nenhuma ação da carteira tem opções negociadas na B3 neste momento.</Empty>
      ) : (
        <>
          <div className="stats">
            <Stat label={`Prêmio possível em ${fmtDate(exp)}`} value={fmtBRL(totalPremium)} sub="vendendo a melhor call de cada ação" tone={totalPremium > 0 ? 'pos' : ''} />
            <Stat label="Rendimento sobre o valor coberto" value={fmtPct(covered ? (totalPremium / covered) * 100 : 0)} sub={`${fmtBRL(covered)} em ações cobertas`} />
            <Stat label="Ações com opções" value={String(rows.length)} sub={`${withLots.length} com lote de ${LOT} ou mais`} />
          </div>

          <Card title="Como escolho a melhor">
            <div className="row gap" style={{ gap: 18 }}>
              <label className="row gap">
                Strike pelo menos
                <input value={prefs.minDistance} onChange={(e) => setPrefs({ ...prefs, minDistance: e.target.value })} inputMode="decimal" style={{ width: 60 }} />% acima do preço atual
              </label>
              <label className="row gap">
                Pelo menos
                <input value={prefs.minTrades} onChange={(e) => setPrefs({ ...prefs, minTrades: e.target.value })} inputMode="numeric" style={{ width: 60 }} />
                negócios no pregão
              </label>
              <label className="row gap">
                <input type="checkbox" checked={!!prefs.aboveAvg} onChange={(e) => setPrefs({ ...prefs, aboveAvg: e.target.checked })} />
                Só strikes acima do meu preço médio
              </label>
            </div>
            <p className="small muted" style={{ marginBottom: 0 }}>
              Entre as calls que passam nesses filtros, a melhor é a de maior prêmio. O prêmio é a melhor oferta de compra no fechamento (sem oferta, o último negócio).
              Se a ação passar do strike no vencimento, ela é vendida pelo strike: o ganho nesse caso aparece em “Se exercida”. Confira o preço no home broker antes de enviar a ordem.
            </p>
          </Card>

          {rows.map((r) => (
            <Card
              key={r.h.ticker}
              title={
                <span className="tk">
                  <AssetLogo ticker={r.h.ticker} cls={r.h.cls} label={r.h.name} /> {r.h.ticker}
                </span>
              }
              actions={
                <span className="small muted">
                  {fmtNum(r.h.qty)} ações · {r.lots} lote(s) · preço {fmtBRL(r.spot)} · seu médio {fmtBRL(r.h.avg)}
                </span>
              }
            >
              {r.lots === 0 ? (
                <p className="muted small">Você tem menos de {LOT} ações: não dá para cobrir um contrato inteiro.</p>
              ) : r.best ? (
                <div className="verdict verdict-pos" style={{ marginBottom: 12 }}>
                  <span className="small muted">Melhor para vender</span>
                  <span className="verdict-t">
                    {r.lots} × {r.best.code} a {fmtBRL(r.best.premium)} = <span className="pos">{fmtBRL(r.total)}</span>
                  </span>
                  <span className="small">
                    Strike {fmtBRL(r.best.strike)} ({fmtPct(r.best.distance)} acima) · prêmio de {fmtPct(r.best.yieldPct)} em {r.best.days} dias · se exercida, ganho de {fmtPct(r.best.exercisedPct)} sobre o preço atual
                  </span>
                </div>
              ) : (
                <p className="muted small">
                  Nenhuma call deste vencimento passa nos filtros
                  {prefs.aboveAvg && r.picks.some((p) => p.why === 'strike abaixo do seu preço médio') ? ': os strikes com liquidez estão abaixo do seu preço médio' : ''}.
                </p>
              )}
              {r.picks.length > 0 && (
                <>
                  <button className="linkbtn" onClick={() => setOpen({ ...open, [r.h.ticker]: !open[r.h.ticker] })}>
                    {open[r.h.ticker] ? 'Esconder' : 'Ver'} as {r.picks.length} calls deste vencimento
                  </button>
                  {open[r.h.ticker] && <CallsTable picks={r.picks} best={r.best} lots={r.lots} />}
                </>
              )}
            </Card>
          ))}

          {noOptions.length > 0 && (
            <p className="small muted">Sem opções negociadas no último pregão: {noOptions.map((h) => h.ticker).join(', ')}.</p>
          )}
        </>
      )}
    </>
  )
}

function CallsTable({ picks, best, lots }: { picks: CallPick[]; best: CallPick | null; lots: number }) {
  return (
    <div className="scroll" style={{ marginTop: 10 }}>
      <table>
        <thead>
          <tr>
            <th>Código</th>
            <th className="num">Strike</th>
            <th className="num">Acima do preço</th>
            <th className="num">Prêmio</th>
            <th className="num">Último</th>
            <th className="num">Negócios</th>
            <th className="num">Prêmio %</th>
            <th className="num">Se exercida</th>
            <th className="num">Total ({lots} lote(s))</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {picks.map((p) => (
            <tr key={p.code} className={p === best ? 'best-row' : p.ok ? '' : 'muted'}>
              <td>{p.code}</td>
              <td className="num">{fmtBRL(p.strike)}</td>
              <td className="num">{fmtPct(p.distance)}</td>
              <td className="num">{fmtBRL(p.premium)}</td>
              <td className="num">{fmtBRL(p.close)}</td>
              <td className="num">{p.trades}</td>
              <td className="num">{fmtPct(p.yieldPct)}</td>
              <td className="num">{fmtPct(p.exercisedPct)}</td>
              <td className="num">{fmtBRL(p.premium * lots * LOT)}</td>
              <td className="small">{p === best ? <span className="tag pos">melhor</span> : p.why}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
