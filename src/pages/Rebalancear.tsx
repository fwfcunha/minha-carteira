import { AssetLogo } from '../AssetLogo'
import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { db } from '../lib/db'
import { cls, fmtBRL, fmtPct, parseNum } from '../lib/format'
import { ALL_CLASSES } from '../lib/types'
import { Card, CLASS_COLOR, Empty } from '../ui'

/** distribui o aporte entre itens abaixo da meta, proporcional à distância até a meta */
function suggest(items: { key: string; value: number; target: number }[], aporte: number) {
  const total = items.reduce((s, i) => s + i.value, 0) + aporte
  const gaps = items.map((i) => ({ key: i.key, gap: Math.max(0, (total * i.target) / 100 - i.value) }))
  const sumGap = gaps.reduce((s, g) => s + g.gap, 0)
  const out = new Map<string, number>()
  for (const g of gaps) out.set(g.key, sumGap > 0 ? (g.gap / sumGap) * Math.min(aporte, sumGap) : 0)
  return out
}

export default function Rebalancear() {
  const { holdings, fiHoldings, settings, assets, reload } = useStore()
  const [targets, setTargets] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(settings.targets || {}).map(([k, v]) => [k, String(v)])),
  )
  const [assetTargets, setAssetTargets] = useState<Record<string, string>>(() =>
    Object.fromEntries([...assets.values()].filter((a) => a.target_pct != null).map((a) => [a.ticker, String(a.target_pct)])),
  )
  const [aporte, setAporte] = useState('1000')
  const [saved, setSaved] = useState(false)

  const classValues = useMemo(() => {
    const m = new Map<string, number>()
    for (const h of holdings) m.set(h.cls, (m.get(h.cls) || 0) + h.value)
    m.set('Renda Fixa', fiHoldings.filter((f) => f.v.status === 'ativo').reduce((s, f) => s + f.v.gross, 0))
    return m
  }, [holdings, fiHoldings])
  const total = [...classValues.values()].reduce((a, b) => a + b, 0)
  const classes = ALL_CLASSES.filter((c) => (classValues.get(c) || 0) > 0 || parseNum(targets[c]) > 0)
  const sumTargets = classes.reduce((s, c) => s + parseNum(targets[c]), 0)
  const ap = parseNum(aporte)
  const classSug = suggest(classes.map((c) => ({ key: c, value: classValues.get(c) || 0, target: parseNum(targets[c]) })), ap)

  async function save() {
    const t = Object.fromEntries(Object.entries(targets).filter(([, v]) => v.trim()).map(([k, v]) => [k, parseNum(v)]))
    await db.upsert('settings', [{ brapi_token: settings.brapi_token ?? null, targets: t }])
    const rows = holdings.map((h) => {
      const a = assets.get(h.ticker)
      const v = assetTargets[h.ticker]
      return { ticker: h.ticker, class: a?.class ?? null, name: a?.name ?? null, manual_price: a?.manual_price ?? null, target_pct: v && v.trim() ? parseNum(v) : null }
    })
    await db.upsert('assets', rows)
    await reload()
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <>
      <div className="page-h">
        <h1>Metas</h1>
        <div className="row gap">
          <label className="row gap">Aporte: <input value={aporte} onChange={(e) => setAporte(e.target.value)} inputMode="decimal" style={{ width: 120 }} /></label>
          <button className="primary" onClick={save}>{saved ? 'Salvo ✓' : 'Salvar metas'}</button>
        </div>
      </div>
      {!total ? <Empty>Sem patrimônio para rebalancear.</Empty> : (
        <>
          <Card title="Metas por classe" actions={<span className={Math.abs(sumTargets - 100) < 0.01 ? 'pos' : 'neg'}>Soma das metas: {fmtPct(sumTargets)}</span>}>
            <div className="scroll">
              <table>
                <thead><tr><th>Classe</th><th className="num">Atual</th><th className="num">% atual</th><th className="num">% meta</th><th className="num">Diferença</th><th className="num">Sugestão de aporte</th></tr></thead>
                <tbody>
                  {classes.map((c) => {
                    const v = classValues.get(c) || 0
                    const cur = (v / total) * 100
                    const tg = parseNum(targets[c])
                    return (
                      <tr key={c}>
                        <td><i className="dot" style={{ background: CLASS_COLOR[c] }} /> {c}</td>
                        <td className="num">{fmtBRL(v)}</td>
                        <td className="num">{fmtPct(cur)}</td>
                        <td className="num"><input className="pct" value={targets[c] || ''} onChange={(e) => setTargets({ ...targets, [c]: e.target.value })} placeholder="0" /></td>
                        <td className={'num ' + cls(tg - cur)}>{targets[c] ? fmtPct(tg - cur) : '—'}</td>
                        <td className="num"><b>{fmtBRL(classSug.get(c))}</b></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          {classes.filter((c) => c !== 'Renda Fixa' && holdings.some((h) => h.cls === c)).map((c) => {
            const items = holdings.filter((h) => h.cls === c)
            const cv = items.reduce((s, h) => s + h.value, 0)
            const sug = suggest(items.map((h) => ({ key: h.ticker, value: h.value, target: parseNum(assetTargets[h.ticker]) })), classSug.get(c) || 0)
            const st = items.reduce((s, h) => s + parseNum(assetTargets[h.ticker]), 0)
            return (
              <Card key={c} title={`${c}: metas dentro da classe`} actions={<span className="small muted">soma {fmtPct(st)} · aporte da classe {fmtBRL(classSug.get(c))}</span>}>
                <div className="scroll">
                  <table>
                    <thead><tr><th>Ativo</th><th className="num">Saldo</th><th className="num">% na classe</th><th className="num">% meta</th><th className="num">Aportar</th><th className="num">≈ cotas</th></tr></thead>
                    <tbody>
                      {items.map((h) => {
                        const s = sug.get(h.ticker) || 0
                        const price = h.price ?? h.avg
                        return (
                          <tr key={h.ticker}>
                            <td><div className="tk"><AssetLogo ticker={h.ticker} cls={h.cls} label={h.name} size={24} /><b>{h.ticker}</b></div></td>
                            <td className="num">{fmtBRL(h.value)}</td>
                            <td className="num">{fmtPct((h.value / cv) * 100)}</td>
                            <td className="num"><input className="pct" value={assetTargets[h.ticker] || ''} onChange={(e) => setAssetTargets({ ...assetTargets, [h.ticker]: e.target.value })} placeholder="0" /></td>
                            <td className="num">{s ? fmtBRL(s) : '—'}</td>
                            <td className="num">{s && price ? Math.floor(s / price) : '—'}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )
          })}
        </>
      )}
    </>
  )
}
