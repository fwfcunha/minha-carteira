import { AssetLogo } from '../AssetLogo'
import { useMemo, useState } from 'react'
import { useStore, type FiHolding } from '../lib/store'
import { db } from '../lib/db'
import { cls, fmtBRL, fmtDate, fmtPct, parseNum, today } from '../lib/format'
import { EXEMPT_KINDS, FI_KINDS, INDEXER_LABEL } from '../lib/fixedIncome'
import type { FixedIncome, Indexer } from '../lib/types'
import { Card, Empty, Field, Modal } from '../ui'

const rateLabel = (f: FixedIncome) => {
  const r = String(f.rate).replace('.', ',')
  switch (f.indexer) {
    case 'PRE': return `${r}% a.a.`
    case 'CDI': return `${r}% do CDI`
    case 'CDI_SPREAD': return `CDI + ${r}% a.a.`
    case 'IPCA': return `IPCA + ${r}% a.a.`
    case 'SELIC': return `Selic + ${r}% a.a.`
  }
}

function FiForm({ initial, onDone }: { initial?: FixedIncome; onDone: () => void }) {
  const { reload } = useStore()
  const s = (v: unknown) => (v == null ? '' : String(v))
  const [f, setF] = useState({
    name: s(initial?.name), kind: initial?.kind || 'CDB', issuer: s(initial?.issuer), broker: s(initial?.broker),
    start_date: initial?.start_date || today(), maturity_date: s(initial?.maturity_date), amount: s(initial?.amount),
    indexer: (initial?.indexer || 'CDI') as Indexer, rate: s(initial?.rate ?? 100), tax_exempt: initial?.tax_exempt ?? false,
    current_value_override: s(initial?.current_value_override), redeemed_at: s(initial?.redeemed_at),
    redeemed_amount: s(initial?.redeemed_amount), notes: s(initial?.notes),
  })
  const [err, setErr] = useState<string | null>(null)
  const set = (k: string, v: any) => setF((p) => ({ ...p, [k]: v }))

  async function save() {
    const amount = parseNum(f.amount)
    if (!f.start_date || amount <= 0) return setErr('Informe data da aplicação e valor aplicado.')
    const row = {
      name: f.name.trim() || `${f.kind} ${f.issuer}`.trim(), kind: f.kind, issuer: f.issuer || null, broker: f.broker || null,
      start_date: f.start_date, maturity_date: f.maturity_date || null, amount, indexer: f.indexer, rate: parseNum(f.rate),
      tax_exempt: f.tax_exempt, current_value_override: f.current_value_override.trim() ? parseNum(f.current_value_override) : null,
      redeemed_at: f.redeemed_at || null, redeemed_amount: f.redeemed_amount.trim() ? parseNum(f.redeemed_amount) : null, notes: f.notes || null,
    }
    try {
      if (initial) await db.update('fixed_income', initial.id, row)
      else await db.insert('fixed_income', [row])
      await reload()
      onDone()
    } catch (e: any) {
      setErr(e.message)
    }
  }

  return (
    <>
      <div className="form grid-form">
        <Field label="Tipo">
          <select value={f.kind} onChange={(e) => { set('kind', e.target.value); set('tax_exempt', EXEMPT_KINDS.has(e.target.value)) }}>
            {FI_KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
        </Field>
        <Field label="Emissor"><input value={f.issuer} onChange={(e) => set('issuer', e.target.value)} placeholder="Banco Inter" /></Field>
        <Field label="Nome (opcional)"><input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="CDB Inter 2028" /></Field>
        <Field label="Corretora"><input value={f.broker} onChange={(e) => set('broker', e.target.value)} /></Field>
        <Field label="Data da aplicação"><input type="date" value={f.start_date} onChange={(e) => set('start_date', e.target.value)} /></Field>
        <Field label="Vencimento"><input type="date" value={f.maturity_date} onChange={(e) => set('maturity_date', e.target.value)} /></Field>
        <Field label="Valor aplicado (R$)"><input value={f.amount} onChange={(e) => set('amount', e.target.value)} inputMode="decimal" /></Field>
        <Field label="Indexador">
          <select value={f.indexer} onChange={(e) => set('indexer', e.target.value)}>
            {Object.entries(INDEXER_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label={f.indexer === 'CDI' ? '% do CDI' : f.indexer === 'PRE' ? 'Taxa (% a.a.)' : 'Taxa adicional (% a.a.)'}>
          <input value={f.rate} onChange={(e) => set('rate', e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="Isento de IR">
          <select value={f.tax_exempt ? '1' : '0'} onChange={(e) => set('tax_exempt', e.target.value === '1')}>
            <option value="0">Não</option><option value="1">Sim</option>
          </select>
        </Field>
        <Field label="Valor atual manual (R$)" hint="Opcional: substitui o cálculo (ex.: valor do extrato)">
          <input value={f.current_value_override} onChange={(e) => set('current_value_override', e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="Data do resgate"><input type="date" value={f.redeemed_at} onChange={(e) => set('redeemed_at', e.target.value)} /></Field>
        <Field label="Valor líquido resgatado (R$)"><input value={f.redeemed_amount} onChange={(e) => set('redeemed_amount', e.target.value)} inputMode="decimal" /></Field>
        <Field label="Observação"><input value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
      {err && <div className="alert err">{err}</div>}
      <div className="row gap end">
        <button className="primary" onClick={save}>{initial ? 'Salvar' : 'Adicionar aplicação'}</button>
      </div>
    </>
  )
}

export default function RendaFixa() {
  const { fiHoldings, indices, reload } = useStore()
  const [adding, setAdding] = useState(false)
  const [edit, setEdit] = useState<FixedIncome | null>(null)
  const active = useMemo(() => fiHoldings.filter((f) => f.v.status === 'ativo').sort((a, b) => (a.maturity_date || '9').localeCompare(b.maturity_date || '9')), [fiHoldings])
  const closed = fiHoldings.filter((f) => f.v.status !== 'ativo')
  const tot = active.reduce((a, f) => ({ amount: a.amount + Number(f.amount), gross: a.gross + f.v.gross, net: a.net + f.v.net }), { amount: 0, gross: 0, net: 0 })
  const lastCdi = indices.cdi[indices.cdi.length - 1]

  async function del(f: FixedIncome) {
    if (!confirm(`Excluir "${f.name}"?`)) return
    await db.remove('fixed_income', [f.id])
    await reload()
  }

  const table = (list: FiHolding[]) => (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Aplicação</th><th>Rentabilidade</th><th>Aplicação</th><th>Vencimento</th><th className="num">Aplicado</th>
            <th className="num">Bruto</th><th className="num">IR</th><th className="num">Líquido</th><th className="num">Rentab.</th><th></th>
          </tr>
        </thead>
        <tbody>
          {list.map((f) => (
            <tr key={f.id}>
              <td>
                <div className="tk" style={{ minWidth: 300 }}>
                  <AssetLogo ticker={f.id} cls="Renda Fixa" label={f.issuer || f.name} size={28} />
                  <div>
                    <b>{f.name}</b>
                    <div className="muted small">{f.kind}{f.issuer ? ' · ' + f.issuer : ''}{f.broker ? ' · ' + f.broker : ''}{f.tax_exempt ? ' · isento' : ''}</div>
                  </div>
                </div>
              </td>
              <td>{rateLabel(f)}{f.v.manual && <div className="muted small">valor manual</div>}</td>
              <td>{fmtDate(f.start_date)}</td>
              <td>{fmtDate(f.maturity_date)}{f.v.status !== 'ativo' && <div className="muted small">{f.v.status}</div>}</td>
              <td className="num">{fmtBRL(Number(f.amount))}</td>
              <td className="num">{fmtBRL(f.v.gross)}</td>
              <td className="num">{f.v.ir ? fmtBRL(f.v.ir) : '—'}{f.v.ir > 0 && <div className="muted small">{fmtPct(f.v.irRate)}</div>}</td>
              <td className="num">{fmtBRL(f.v.net)}</td>
              <td className={'num ' + cls(f.v.net - Number(f.amount))}>{fmtPct(((f.v.net - Number(f.amount)) / Number(f.amount)) * 100)}</td>
              <td className="nowrap">
                <button className="ghost" onClick={() => setEdit(f)}>✎</button>
                <button className="ghost" onClick={() => del(f)}>🗑</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <>
      <div className="page-h">
        <h1>Renda fixa</h1>
        <button className="primary" onClick={() => setAdding(true)}>+ Nova aplicação</button>
      </div>
      <p className="muted small">
        Valores estimados com o CDI/Selic diário e o IPCA mensal do Banco Central
        {lastCdi ? ` (último CDI: ${fmtDate(lastCdi[0])})` : ' — índices ainda não carregados; serão baixados pela automação diária do GitHub'}.
        IR pela tabela regressiva; IOF não considerado. Para Tesouro Direto, você pode informar o valor atual manualmente.
      </p>
      <div className="stats">
        <div className="stat"><span className="stat-l">Aplicado</span><strong className="stat-v">{fmtBRL(tot.amount)}</strong></div>
        <div className="stat"><span className="stat-l">Saldo bruto</span><strong className="stat-v">{fmtBRL(tot.gross)}</strong></div>
        <div className="stat"><span className="stat-l">Saldo líquido</span><strong className="stat-v">{fmtBRL(tot.net)}</strong></div>
        <div className="stat"><span className="stat-l">Rendimento líquido</span><strong className={'stat-v ' + cls(tot.net - tot.amount)}>{fmtBRL(tot.net - tot.amount)}</strong></div>
      </div>
      <Card title={`Ativas (${active.length})`}>{active.length ? table(active) : <Empty>Nenhuma aplicação cadastrada.</Empty>}</Card>
      {closed.length > 0 && <Card title={`Vencidas / resgatadas (${closed.length})`}>{table(closed)}</Card>}
      {adding && <Modal title="Nova aplicação de renda fixa" onClose={() => setAdding(false)}><FiForm onDone={() => setAdding(false)} /></Modal>}
      {edit && <Modal title="Editar aplicação" onClose={() => setEdit(null)}><FiForm initial={edit} onDone={() => setEdit(null)} /></Modal>}
    </>
  )
}
