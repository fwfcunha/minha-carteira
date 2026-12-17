import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useStore } from '../lib/store'
import { db } from '../lib/db'
import { bookmarklet, exportScript, isSiExport, parseSiExport, SI_ORIGIN, SI_SOURCE, type SiParsed } from '../lib/statusinvest'
import { fmtBRL, fmtDate } from '../lib/format'
import { Card } from '../ui'

const appUrl = () => location.origin + location.pathname

export default function ImportarSI() {
  const { reload } = useStore()
  const loc = useLocation()
  const waiting = new URLSearchParams(loc.search).get('si') === '1'
  const [parsed, setParsed] = useState<SiParsed | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const linkRef = useRef<HTMLAnchorElement>(null)
  const script = useMemo(() => exportScript(appUrl()), [])

  // React bloqueia href "javascript:"; o favorito é montado direto no DOM
  useEffect(() => {
    linkRef.current?.setAttribute('href', bookmarklet(appUrl()))
  }, [])

  // recebe os dados enviados pelo script que roda no Status Invest
  useEffect(() => {
    if (!waiting) return
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== SI_ORIGIN || e.data?.type !== 'mc-si-data') return
      if (!isSiExport(e.data.data)) return setMsg('Os dados recebidos do Status Invest não estão no formato esperado.')
      setParsed(parseSiExport(e.data.data))
      setMsg(null)
    }
    window.addEventListener('message', onMsg)
    const ping = setInterval(() => window.opener?.postMessage({ type: 'mc-ready' }, SI_ORIGIN), 700)
    return () => {
      window.removeEventListener('message', onMsg)
      clearInterval(ping)
    }
  }, [waiting])
  async function onFile(f: File | undefined) {
    if (!f) return
    try {
      const data = JSON.parse(await f.text())
      if (!isSiExport(data)) throw new Error('não é um arquivo exportado do Status Invest')
      setParsed(parseSiExport(data))
      setMsg(null)
    } catch (e: any) {
      setMsg('Arquivo inválido: ' + e.message)
    }
  }

  async function confirmImport() {
    if (!parsed) return
    setBusy(true)
    try {
      await db.upsert('transactions', parsed.transactions, true)
      await db.upsert('dividends', parsed.dividends, false)
      await db.upsert('fixed_income', parsed.fixedIncome, false)
      await db.upsert('assets', parsed.assets)
      const st: Record<string, unknown> = {}
      if (parsed.usdBrl) st.usd_brl = parsed.usdBrl
      if (parsed.cash) {
        st.cash = parsed.cash.value
        st.cash_date = parsed.cash.date
      }
      if (Object.keys(st).length) await db.upsert('settings', [st])
      await reload()
      setMsg(
        `Importação do Status Invest concluída: ${parsed.transactions.length} transações, ${parsed.dividends.length} proventos e ` +
          `${parsed.fixedIncome.length} aplicações de renda fixa. Itens já importados antes foram atualizados, sem duplicar.`,
      )
      setParsed(null)
      if (waiting) history.replaceState(null, '', '#/importar')
    } catch (e: any) {
      setMsg('Erro: ' + e.message)
    } finally {
      setBusy(false)
    }
  }

  async function undo() {
    if (!confirm('Apagar TODAS as transações, proventos e renda fixa importados do Status Invest? Lançamentos manuais não são afetados.')) return
    await db.removeWhere('transactions', 'source', SI_SOURCE)
    await db.removeWhere('dividends', 'source', SI_SOURCE)
    await db.removeWhere('fixed_income', 'source', SI_SOURCE)
    await reload()
    setMsg('Dados importados do Status Invest removidos.')
  }

  const s = parsed && {
    active: parsed.fixedIncome.filter((f) => !f.redeemed_at).length,
    divTotal: parsed.dividends.reduce((a, d) => a + d.amount, 0),
    first: parsed.transactions.map((t) => t.date).sort()[0],
    last: parsed.transactions.map((t) => t.date).sort().at(-1),
  }

  return (
    <Card title="Importar do Status Invest">
      {waiting && !parsed && !msg && <div className="alert">Aguardando os dados do Status Invest… deixe a aba do Status Invest aberta.</div>}
      <p>
        Traz de uma vez todas as transações, proventos (inclusive os a receber), CDBs/LCIs/LCAs, Tesouro, fundos e ativos no exterior que você
        cadastrou no Status Invest, junto com o último preço de cada ativo.
      </p>
      <ol className="steps">
        <li>
          Arraste este botão para a barra de favoritos do navegador:{' '}
          <a ref={linkRef} className="button primary" onClick={(e) => e.preventDefault()} title="Arraste para a barra de favoritos">
            ⤓ Enviar para o Tourinho
          </a>
        </li>
        <li>
          Abra o <a href="https://statusinvest.com.br/carteira/patrimonio" target="_blank" rel="noreferrer">Status Invest</a> logado na sua conta e clique no
          favorito. Este site abre numa nova aba com os dados para você conferir e confirmar.
        </li>
      </ol>
      <details>
        <summary>Sem barra de favoritos? Use o console do navegador</summary>
        <p className="small">
          No Status Invest, abra o console (Cmd+Option+J no Mac, Ctrl+Shift+J no Windows), cole o script abaixo e tecle Enter. Se o Chrome pedir, digite{' '}
          <code>allow pasting</code> antes.
        </p>
        <button onClick={() => navigator.clipboard.writeText(script).then(() => setCopied(true))}>{copied ? '✓ Copiado' : 'Copiar script'}</button>
      </details>
      <details>
        <summary>Já tem o arquivo .json baixado?</summary>
        <input type="file" accept=".json,application/json" onChange={(e) => onFile(e.target.files?.[0])} />
      </details>
      {msg && <div className="alert">{msg}</div>}

      {parsed && s && (
        <div className="import-file">
          <h4>Dados recebidos do Status Invest {parsed.exportedAt && <span className="muted">· {fmtDate(parsed.exportedAt.slice(0, 10))}</span>}</h4>
          <ul className="small">
            <li>
              <b>{parsed.transactions.length}</b> transações {s.first && `de ${fmtDate(s.first)} a ${fmtDate(s.last!)}`}
            </li>
            <li>
              <b>{parsed.dividends.length}</b> proventos, total líquido {fmtBRL(s.divTotal)}
              {parsed.futureDividends > 0 && ` (inclui ${fmtBRL(parsed.futureDividends)} a receber)`}
            </li>
            <li>
              <b>{parsed.fixedIncome.length}</b> aplicações de renda fixa ({s.active} ativas)
            </li>
            <li>
              <b>{parsed.assets.length}</b> ativos com classe e nome{parsed.usdBrl ? ` · dólar a ${fmtBRL(parsed.usdBrl)}` : ''}
            </li>
            {parsed.cash && parsed.cash.value > 0 && (
              <li>
                Saldo em caixa: <b>{fmtBRL(parsed.cash.value)}</b>
              </li>
            )}
            {parsed.ignored.length > 0 && <li>{parsed.ignored.length} itens ignorados: {parsed.ignored.slice(0, 5).join('; ')}</li>}
          </ul>
          <div className="row gap end">
            <button onClick={() => setParsed(null)}>Cancelar</button>
            <button className="primary" disabled={busy} onClick={confirmImport}>
              {busy ? 'Importando…' : 'Confirmar importação'}
            </button>
          </div>
        </div>
      )}
      <div className="row gap end">
        <button className="danger" onClick={undo}>Apagar importação do Status Invest</button>
      </div>
    </Card>
  )
}
