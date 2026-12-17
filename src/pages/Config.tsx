import { useState } from 'react'
import { useStore } from '../lib/store'
import { db, LOCAL_MODE, supabase, type Table } from '../lib/db'
import { Card, Field } from '../ui'

const TABLES: Table[] = ['transactions', 'dividends', 'fixed_income', 'assets', 'settings', 'snapshots']

export default function Config() {
  const { settings, reload, all, assets, indices } = useStore()
  const { transactions, dividends, fixedIncome, snapshots } = all
  const [token, setToken] = useState(settings.brapi_token || '')
  const [msg, setMsg] = useState<string | null>(null)

  async function saveToken() {
    await db.upsert('settings', [{ brapi_token: token.trim() || null, targets: settings.targets || {} }])
    localStorage.removeItem('mc_quotes')
    await reload()
    setMsg('Token salvo.')
  }

  function backup() {
    const strip = (rows: any[]) => rows.map(({ user_id, ...r }) => r)
    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      transactions: strip(transactions),
      dividends: strip(dividends),
      fixed_income: strip(fixedIncome),
      assets: strip([...assets.values()]),
      settings: [{ targets: settings.targets || {}, cash: settings.cash ?? null, cash_date: settings.cash_date ?? null, wallets: settings.wallets ?? null }],
      snapshots: strip(snapshots),
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
    a.download = `minha-carteira-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
  }

  async function restore(file: File) {
    if (!confirm('Restaurar o backup? Os registros do arquivo serão adicionados/atualizados (nada é apagado).')) return
    try {
      const data = JSON.parse(await file.text())
      for (const t of TABLES) {
        const rows = (data[t] || []).map(({ user_id, ...r }: any) => r)
        if (!rows.length) continue
        if (t === 'transactions' || t === 'dividends' || t === 'fixed_income') {
          if (supabase) {
            const { error } = await supabase.from(t).upsert(rows, { onConflict: 'id' })
            if (error) throw error
          } else await db.upsert(t, rows)
        } else await db.upsert(t, rows)
      }
      await reload()
      setMsg('Backup restaurado.')
    } catch (e: any) {
      setMsg('Erro ao restaurar: ' + e.message)
    }
  }

  return (
    <>
      <h1>Configurações</h1>
      {msg && <div className="alert">{msg}</div>}
      <Card title="Cotações (brapi.dev)">
        <p className="small muted">
          As cotações já funcionam sem token: B3 pela lista pública da <a href="https://brapi.dev" target="_blank" rel="noreferrer">brapi.dev</a>, dólar pela
          AwesomeAPI e ações/ETFs dos EUA por um arquivo que o GitHub atualiza todo dia útil às 18:30. O token da brapi (conta gratuita) só é preciso para
          criptomoedas e para ativos que não aparecem nessas listas.
        </p>
        <div className="row gap">
          <Field label="Token"><input value={token} onChange={(e) => setToken(e.target.value)} style={{ width: 320 }} type="password" /></Field>
          <button className="primary" onClick={saveToken}>Salvar</button>
        </div>
      </Card>
      <Card title="Índices (CDI, Selic, IPCA)">
        <p className="small muted">
          Atualizados automaticamente todo dia útil por uma automação do GitHub (API do Banco Central).
          {indices.updatedAt ? ` Última atualização: ${new Date(indices.updatedAt).toLocaleString('pt-BR')}.` : ' Ainda não baixados.'}
        </p>
      </Card>
      <Card title="Backup">
        <div className="row gap">
          <button onClick={backup}>⤓ Baixar backup (JSON)</button>
          <label className="button">
            ⤒ Restaurar backup
            <input type="file" accept=".json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
          </label>
        </div>
      </Card>
      {!LOCAL_MODE && supabase && (
        <Card title="Sessão">
          <button className="danger" onClick={() => supabase!.auth.signOut()}>Sair</button>
        </Card>
      )}
    </>
  )
}
