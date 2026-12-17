import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { dividendClass, useStore } from '../lib/store'
import { fmtBRL, fmtPct, today } from '../lib/format'
import { ALL_CLASSES, DEFAULT_WALLETS, type Wallet } from '../lib/types'
import { Card, CLASS_COLOR, classLabel, Modal } from '../ui'

/** Subcarteiras: cada uma reúne categorias de investimento (como no Status Invest) */
export default function Carteiras() {
  const { all, assets, wallets, wallet, setWallet, saveWallets } = useStore()
  const [edit, setEdit] = useState<Wallet | null>(null)
  const nav = useNavigate()

  // valor e proventos de cada categoria na carteira inteira
  const byClass = useMemo(() => {
    const value = new Map<string, number>()
    const cost = new Map<string, number>()
    for (const h of all.holdings) {
      value.set(h.cls, (value.get(h.cls) || 0) + h.value)
      cost.set(h.cls, (cost.get(h.cls) || 0) + h.cost)
    }
    for (const f of all.fiHoldings)
      if (f.v.status === 'ativo') {
        value.set('Renda Fixa', (value.get('Renda Fixa') || 0) + f.v.gross)
        cost.set('Renda Fixa', (cost.get('Renda Fixa') || 0) + Number(f.amount))
      }
    const from = new Date()
    from.setFullYear(from.getFullYear() - 1)
    const f = from.toISOString().slice(0, 10)
    const t = today()
    const div = new Map<string, number>()
    for (const d of all.dividends)
      if (d.date > f && d.date <= t) {
        const c = dividendClass(d, assets)
        div.set(c, (div.get(c) || 0) + Number(d.amount))
      }
    return { value, cost, div }
  }, [all, assets])

  const total = all.summary.total
  const divTotal = [...byClass.div.values()].reduce((s, v) => s + v, 0)
  const stats = (w: Wallet) => {
    const v = w.classes.reduce((s, c) => s + (byClass.value.get(c) || 0), 0)
    const c = w.classes.reduce((s, x) => s + (byClass.cost.get(x) || 0), 0)
    const d = w.classes.reduce((s, x) => s + (byClass.div.get(x) || 0), 0)
    return { v, c, d }
  }
  const used = new Set(wallets.flatMap((w) => w.classes))
  const loose = ALL_CLASSES.filter((c) => !used.has(c) && (byClass.value.get(c) || 0) > 0)

  async function save(w: Wallet) {
    const exists = wallets.some((x) => x.id === w.id)
    await saveWallets(exists ? wallets.map((x) => (x.id === w.id ? w : x)) : [...wallets, w])
    setEdit(null)
  }
  async function remove(w: Wallet) {
    if (!confirm(`Apagar a subcarteira "${w.name}"? Seus investimentos não são apagados.`)) return
    if (wallet?.id === w.id) setWallet(null)
    await saveWallets(wallets.filter((x) => x.id !== w.id))
  }

  return (
    <>
      <div className="page-h">
        <h1>Subcarteiras</h1>
        <div className="row gap">
          <button onClick={() => setEdit({ id: 'w' + Date.now().toString(36), name: '', classes: [] })}>+ Nova subcarteira</button>
        </div>
      </div>
      <p className="muted small">
        Cada subcarteira reúne tipos de investimento. Escolha uma no menu ao lado para ver Patrimônio, Composição, Transações, Proventos e
        Metas só dela. A carteira inteira continua somando tudo.
      </p>

      <Card title="Carteira inteira">
        <div className="hero-row">
          <div>
            <span className="hero-l">Patrimônio</span> <b>{fmtBRL(total)}</b>
          </div>
          <div>
            <span className="hero-l">Proventos 12 meses</span> <b>{fmtBRL(divTotal)}</b>
          </div>
          <button className={!wallet ? 'primary' : ''} onClick={() => { setWallet(null); nav('/') }}>Ver carteira inteira</button>
        </div>
      </Card>

      <div className="wallet-grid">
        {wallets.map((w) => {
          const s = stats(w)
          const g = s.v - s.c
          return (
            <Card
              key={w.id}
              className={wallet?.id === w.id ? 'wallet-on' : ''}
              title={w.name}
              actions={
                <div className="row gap">
                  <button onClick={() => setEdit(w)}>Editar</button>
                  <button className="primary" onClick={() => { setWallet(w.id); nav('/') }}>Abrir</button>
                </div>
              }
            >
              <div className="catbar">
                {w.classes.map((c) => (
                  <div key={c} style={{ width: `${s.v ? ((byClass.value.get(c) || 0) / s.v) * 100 : 0}%`, background: CLASS_COLOR[c] }} />
                ))}
              </div>
              <div className="catlegend">
                {w.classes.map((c) => (
                  <span key={c}>
                    <i className="dot" style={{ background: CLASS_COLOR[c] }} />
                    {classLabel(c)} <span>{s.v ? fmtPct(((byClass.value.get(c) || 0) / s.v) * 100) : '–'}</span>
                  </span>
                ))}
              </div>
              <table className="kv">
                <tbody>
                  <tr><td>Patrimônio</td><td className="num"><b>{fmtBRL(s.v)}</b> <small className="muted">({fmtPct(total ? (s.v / total) * 100 : 0)} do total)</small></td></tr>
                  <tr><td>Aplicado</td><td className="num">{fmtBRL(s.c)}</td></tr>
                  <tr><td>Variação</td><td className={'num ' + (g >= 0 ? 'pos' : 'neg')}>{fmtBRL(g)} ({fmtPct(s.c ? (g / s.c) * 100 : 0)})</td></tr>
                  <tr><td>Proventos 12 meses</td><td className="num">{fmtBRL(s.d)} <small className="muted">({fmtPct(divTotal ? (s.d / divTotal) * 100 : 0)} do total)</small></td></tr>
                </tbody>
              </table>
            </Card>
          )
        })}
      </div>

      {loose.length > 0 && (
        <p className="small muted">Fora de qualquer subcarteira: {loose.map(classLabel).join(', ')}.</p>
      )}
      <div className="row gap end">
        <button onClick={() => confirm('Voltar às subcarteiras padrão (Ações BR, FII, Internacional, Renda Fixa)?') && saveWallets(DEFAULT_WALLETS)}>
          Restaurar padrão
        </button>
      </div>

      {edit && (
        <Modal title={wallets.some((w) => w.id === edit.id) ? 'Editar subcarteira' : 'Nova subcarteira'} onClose={() => setEdit(null)}>
          <WalletForm w={edit} onSave={save} onRemove={wallets.some((w) => w.id === edit.id) ? () => { remove(edit); setEdit(null) } : undefined} />
        </Modal>
      )}
    </>
  )
}

function WalletForm({ w, onSave, onRemove }: { w: Wallet; onSave: (w: Wallet) => void; onRemove?: () => void }) {
  const [name, setName] = useState(w.name)
  const [classes, setClasses] = useState<string[]>(w.classes)
  const toggle = (c: string) => setClasses((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]))
  return (
    <div className="stack">
      <label className="field">
        <span>Nome</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Ex.: Dividendos" />
      </label>
      <div className="small muted">Tipos de investimento desta subcarteira</div>
      <div className="check-grid">
        {ALL_CLASSES.map((c) => (
          <label key={c} className="wcheck">
            <input type="checkbox" checked={classes.includes(c)} onChange={() => toggle(c)} />
            <i className="dot" style={{ background: CLASS_COLOR[c] }} /> {classLabel(c)}
          </label>
        ))}
      </div>
      <div className="row gap end">
        {onRemove && <button className="danger" onClick={onRemove}>Apagar</button>}
        <button className="primary" disabled={!name.trim() || !classes.length} onClick={() => onSave({ ...w, name: name.trim(), classes })}>
          Salvar
        </button>
      </div>
    </div>
  )
}
