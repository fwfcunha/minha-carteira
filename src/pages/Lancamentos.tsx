import { AssetLogo } from '../AssetLogo'
import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { db } from '../lib/db'
import { fmtBRL, fmtDate, fmtMoney, fmtNum, parseNum, today } from '../lib/format'
import { classOf, TX_LABEL } from '../lib/portfolio'
import { USD_CLASSES } from '../lib/types'
import type { Transaction, TxType } from '../lib/types'
import { Card, Empty, Field, Modal } from '../ui'

const blank = () => ({ date: today(), ticker: '', type: 'buy' as TxType, quantity: '', price: '', fees: '', broker: '', notes: '' })

export function TxForm({ initial, onDone }: { initial?: Transaction; onDone: () => void }) {
  const { reload } = useStore()
  const [f, setF] = useState(
    initial
      ? { ...initial, quantity: String(initial.quantity), price: String(initial.price), fees: String(initial.fees || ''), broker: initial.broker || '', notes: initial.notes || '' }
      : blank(),
  )
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }))
  const isFactor = f.type === 'split' || f.type === 'inplit'

  async function save() {
    const ticker = f.ticker.trim().toUpperCase()
    const quantity = parseNum(f.quantity)
    if (!ticker || !f.date || quantity <= 0) return setErr('Preencha data, ativo e quantidade.')
    const row = {
      date: f.date, ticker, type: f.type, quantity, price: isFactor ? 0 : parseNum(f.price), fees: isFactor ? 0 : parseNum(f.fees),
      broker: f.broker || null, notes: f.notes || null,
    }
    setBusy(true)
    try {
      if (initial) await db.update('transactions', initial.id, row)
      else await db.insert('transactions', [{ ...row, source: 'manual' }])
      await reload()
      if (!initial) setF({ ...blank(), date: f.date, broker: f.broker })
      onDone()
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="form grid-form">
        <Field label="Data"><input type="date" value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label="Operação">
          <select value={f.type} onChange={(e) => set('type', e.target.value)}>
            {Object.entries(TX_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Ativo (código)"><input value={f.ticker} onChange={(e) => set('ticker', e.target.value)} placeholder="PETR4" /></Field>
        <Field label={isFactor ? 'Fator' : 'Quantidade'} hint={f.type === 'split' ? 'Ex.: 1 ação vira 4 → fator 4' : f.type === 'inplit' ? 'Ex.: 10 ações viram 1 → fator 10' : undefined}>
          <input value={f.quantity} onChange={(e) => set('quantity', e.target.value)} inputMode="decimal" />
        </Field>
        {!isFactor && (
          <>
            <Field label={f.type === 'bonus' ? 'Custo unitário atribuído (R$)' : 'Preço unitário (R$)'}>
              <input value={f.price} onChange={(e) => set('price', e.target.value)} inputMode="decimal" />
            </Field>
            <Field label="Taxas (R$)"><input value={f.fees} onChange={(e) => set('fees', e.target.value)} inputMode="decimal" /></Field>
          </>
        )}
        <Field label="Corretora"><input value={f.broker} onChange={(e) => set('broker', e.target.value)} /></Field>
        <Field label="Observação"><input value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
      {!isFactor && parseNum(f.quantity) > 0 && (
        <p className="muted">Total da operação: {fmtBRL(parseNum(f.quantity) * parseNum(f.price) + (f.type === 'buy' ? parseNum(f.fees) : -parseNum(f.fees)))}</p>
      )}
      {err && <div className="alert err">{err}</div>}
      <div className="row gap end">
        <button className="primary" onClick={save} disabled={busy}>{initial ? 'Salvar' : 'Adicionar lançamento'}</button>
      </div>
    </>
  )
}

export default function Lancamentos() {
  const { transactions, reload, assets } = useStore()
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [year, setYear] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [edit, setEdit] = useState<Transaction | null>(null)
  const [limit, setLimit] = useState(200)

  const years = useMemo(() => [...new Set(transactions.map((t) => t.date.slice(0, 4)))].sort().reverse(), [transactions])
  const list = useMemo(
    () =>
      transactions
        .filter((t) => (!q || t.ticker.includes(q.toUpperCase())) && (!type || t.type === type) && (!year || t.date.startsWith(year)))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [transactions, q, type, year],
  )

  async function delSel() {
    if (!sel.size || !confirm(`Excluir ${sel.size} lançamento(s)?`)) return
    await db.remove('transactions', [...sel])
    setSel(new Set())
    await reload()
  }
  const toggle = (id: string) => setSel((s) => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })

  const cur = (ticker: string) => (USD_CLASSES.has(classOf(ticker, assets)) ? 'USD' : 'BRL')

  return (
    <>
      <h1>Transações</h1>
      <Card title="Novo lançamento (renda variável)">
        <TxForm onDone={() => {}} />
      </Card>
      <Card
        title={`Histórico (${list.length})`}
        actions={
          <>
            <input placeholder="Ativo" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 100 }} />
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">Todas operações</option>
              {Object.entries(TX_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select value={year} onChange={(e) => setYear(e.target.value)}>
              <option value="">Todos os anos</option>
              {years.map((y) => <option key={y}>{y}</option>)}
            </select>
            {sel.size > 0 && <button className="danger" onClick={delSel}>Excluir {sel.size}</button>}
          </>
        }
      >
        {!list.length ? (
          <Empty>Nenhum lançamento.</Empty>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th><input type="checkbox" checked={sel.size === list.length} onChange={(e) => setSel(e.target.checked ? new Set(list.map((t) => t.id)) : new Set())} /></th>
                  <th>Data</th><th>Ativo</th><th>Operação</th><th className="num">Qtd./fator</th><th className="num">Preço</th>
                  <th className="num">Taxas</th><th className="num">Total</th><th>Corretora</th><th>Origem</th><th></th>
                </tr>
              </thead>
              <tbody>
                {list.slice(0, limit).map((t) => (
                  <tr key={t.id}>
                    <td><input type="checkbox" checked={sel.has(t.id)} onChange={() => toggle(t.id)} /></td>
                    <td>{fmtDate(t.date)}</td>
                    <td><div className="tk"><AssetLogo ticker={t.ticker} cls={classOf(t.ticker, assets)} label={assets.get(t.ticker)?.name} size={24} /><b>{t.ticker}</b></div></td>
                    <td><span className={'tag ' + t.type}>{TX_LABEL[t.type]}</span></td>
                    <td className="num">{fmtNum(t.quantity)}</td>
                    <td className="num">{t.type === 'split' || t.type === 'inplit' ? '—' : fmtMoney(t.price, cur(t.ticker))}</td>
                    <td className="num">{t.fees ? fmtMoney(t.fees, cur(t.ticker)) : '—'}</td>
                    <td className="num">{t.type === 'split' || t.type === 'inplit' ? '—' : fmtMoney(t.quantity * t.price, cur(t.ticker))}</td>
                    <td className="small">{t.broker}</td>
                    <td className="small muted">{t.source === 'manual' || !t.source ? 'manual' : 'B3'}</td>
                    <td><button className="ghost" onClick={() => setEdit(t)}>✎</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.length > limit && <button onClick={() => setLimit(limit + 500)}>Mostrar mais</button>}
          </div>
        )}
      </Card>
      {edit && (
        <Modal title="Editar lançamento" onClose={() => setEdit(null)}>
          <TxForm initial={edit} onDone={() => setEdit(null)} />
        </Modal>
      )}
    </>
  )
}
