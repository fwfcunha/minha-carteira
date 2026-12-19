import { useEffect, useMemo, useState } from 'react'
import { listClients, STATUS_LABEL, updateClient, type Profile, type Status } from '../lib/account'
import { fmtDate } from '../lib/format'
import { Card, Empty, Stat } from '../ui'

const PROVIDER: Record<string, string> = { google: 'Google', facebook: 'Facebook', email: 'E-mail' }

export default function Clientes() {
  const [list, setList] = useState<Profile[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [q, setQ] = useState('')

  async function load() {
    try {
      setErr(null)
      setList(await listClients())
    } catch (e: any) {
      setErr(e?.message || String(e))
    }
  }
  useEffect(() => {
    load()
  }, [])

  async function patch(p: Profile, change: Partial<Profile>) {
    try {
      await updateClient(p.id, change)
      setList((l) => (l || []).map((x) => (x.id === p.id ? { ...x, ...change } : x)))
    } catch (e: any) {
      setErr(e?.message || String(e))
    }
  }

  const today = new Date().toISOString().slice(0, 10)
  const filtered = useMemo(
    () => (list || []).filter((p) => !q || `${p.name || ''} ${p.email || ''}`.toLowerCase().includes(q.toLowerCase())),
    [list, q],
  )
  const count = (s: Status) => (list || []).filter((p) => p.status === s).length
  const expired = (list || []).filter((p) => p.status === 'teste' && p.trial_ends && p.trial_ends < today).length

  return (
    <>
      <div className="page-h">
        <h1>Clientes</h1>
        <div className="row gap">
          <input placeholder="Buscar nome ou e-mail…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button onClick={load}>↻ Atualizar</button>
        </div>
      </div>
      {err && <div className="alert err">{err}</div>}
      <div className="stats">
        <Stat label="Contas" value={list?.length ?? '—'} />
        <Stat label="Ativos (pagantes)" value={count('ativo')} />
        <Stat label="Em teste" value={count('teste')} sub={expired ? `${expired} com teste vencido` : undefined} />
        <Stat label="Bloqueados" value={count('bloqueado')} />
      </div>
      <Card>
        {!list ? (
          <Empty>Carregando…</Empty>
        ) : !filtered.length ? (
          <Empty>Nenhum cliente.</Empty>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Entrou com</th>
                  <th>Criado em</th>
                  <th>Último acesso</th>
                  <th>Situação</th>
                  <th>Teste até</th>
                  <th>Papel</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <b>{p.name || '—'}</b>
                      <div className="small muted">{p.email}</div>
                    </td>
                    <td>{PROVIDER[p.provider || 'email'] || p.provider}</td>
                    <td className="nowrap">{fmtDate(p.created_at)}</td>
                    <td className="nowrap">{p.last_sign_in_at ? fmtDate(p.last_sign_in_at) : '—'}</td>
                    <td>
                      <select value={p.status} onChange={(e) => patch(p, { status: e.target.value as Status })}>
                        {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                          <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="date"
                        value={p.trial_ends || ''}
                        onChange={(e) => patch(p, { trial_ends: e.target.value || null })}
                        className={p.status === 'teste' && p.trial_ends && p.trial_ends < today ? 'neg' : ''}
                      />
                    </td>
                    <td>
                      <select value={p.role} onChange={(e) => patch(p, { role: e.target.value as Profile['role'] })}>
                        <option value="cliente">Cliente</option>
                        <option value="admin">Administrador</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="small muted">
          Cada cliente só enxerga os próprios dados (o banco bloqueia o resto). Contas novas começam em teste. Com o teste vencido ou bloqueada, a pessoa
          ainda entra e baixa o backup dos dados, mas não consegue usar a carteira até você mudar a situação para Ativo.
        </p>
      </Card>
    </>
  )
}
