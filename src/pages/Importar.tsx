import { useState } from 'react'
import { useStore } from '../lib/store'
import { db } from '../lib/db'
import { parseB3File, type ImportResult } from '../lib/b3import'
import { fmtBRL, fmtDate, fmtNum } from '../lib/format'
import { TX_LABEL } from '../lib/portfolio'
import { Card } from '../ui'
import ImportarSI from './ImportarSI'

export default function Importar() {
  const { reload, all } = useStore()
  const { transactions, dividends } = all
  const [files, setFiles] = useState<File[]>([])
  const [tradesFromMov, setTradesFromMov] = useState(false)
  const [results, setResults] = useState<ImportResult[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function analyze(fs = files, tfm = tradesFromMov) {
    setMsg(null)
    if (!fs.length) return setResults(null)
    setResults(await Promise.all(fs.map((f) => parseB3File(f, tfm))))
  }

  async function confirmImport() {
    if (!results) return
    setBusy(true)
    try {
      const txs = results.flatMap((r) => r.transactions)
      const divs = results.flatMap((r) => r.dividends)
      const before = { t: transactions.length, d: dividends.length }
      await db.upsert('transactions', txs, true)
      await db.upsert('dividends', divs, true)
      await reload()
      const t = await db.list('transactions')
      const d = await db.list('dividends')
      setMsg(`Importação concluída: ${t.length - before.t} lançamentos e ${d.length - before.d} proventos novos (linhas já importadas antes foram ignoradas).`)
      setResults(null)
      setFiles([])
    } catch (e: any) {
      setMsg('Erro: ' + e.message)
    } finally {
      setBusy(false)
    }
  }

  async function undo(source: string, label: string) {
    if (!confirm(`Apagar TODOS os ${label} importados da B3 (origem ${source})? Lançamentos manuais não são afetados.`)) return
    await db.removeWhere('transactions', 'source', source)
    await db.removeWhere('dividends', 'source', source)
    await reload()
    setMsg('Dados importados removidos.')
  }

  const totals = results && {
    tx: results.reduce((s, r) => s + r.transactions.length, 0),
    div: results.reduce((s, r) => s + r.dividends.length, 0),
    ign: results.reduce((s, r) => s + r.ignored.length, 0),
  }

  return (
    <>
      <h1>Importar</h1>
      <ImportarSI />
      <h2 className="section-h">Extratos da B3</h2>
      <Card title="Como baixar os extratos da B3">
        <ol className="steps">
          <li>Entre na <a href="https://www.investidor.b3.com.br" target="_blank" rel="noreferrer">Área do Investidor da B3</a> (gov.br ou CPF e senha).</li>
          <li>Vá em <b>Extratos → Negociação</b>, escolha o período (a B3 permite desde 2019) e clique em <b>Baixar → Excel</b>. Esse arquivo traz suas compras e vendas com preço.</li>
          <li>Vá em <b>Extratos → Movimentação</b>, mesmo período, e baixe em Excel. Esse arquivo traz dividendos, JCP, rendimentos de FII, desdobramentos e bonificações.</li>
          <li>Envie os dois arquivos aqui. Pode importar várias vezes ou períodos sobrepostos: linhas repetidas são ignoradas.</li>
        </ol>
        <p className="muted small">
          A B3 limita cada download a um período; baixe ano a ano se necessário. Negociações anteriores a 2019, CDBs, LCIs, LCAs e Tesouro devem ser
          lançados manualmente (Lançamentos / Renda fixa). Grupamentos também: informe o fator em Lançamentos.
        </p>
      </Card>

      <Card title="Enviar arquivos">
        <input
          type="file"
          multiple
          accept=".xlsx,.xls,.csv"
          onChange={(e) => {
            const fs = [...(e.target.files || [])]
            setFiles(fs)
            analyze(fs)
          }}
        />
        <label className="row gap check">
          <input type="checkbox" checked={tradesFromMov} onChange={(e) => { setTradesFromMov(e.target.checked); analyze(files, e.target.checked) }} />
          Importar compras e vendas a partir da Movimentação ("Transferência - Liquidação"). Use só se você <b>não</b> for importar o arquivo de Negociação, para não duplicar.
        </label>
        {msg && <div className="alert">{msg}</div>}
      </Card>

      {results && totals && (
        <Card
          title="Pré-visualização"
          actions={<button className="primary" disabled={busy || !(totals.tx + totals.div)} onClick={confirmImport}>{busy ? 'Importando…' : `Importar ${totals.tx} lançamentos e ${totals.div} proventos`}</button>}
        >
          {results.map((r) => (
            <div key={r.fileName} className="import-file">
              <h4>
                {r.fileName} · <span className="muted">{r.kind === 'desconhecido' ? 'formato não reconhecido' : `extrato de ${r.kind === 'negociacao' ? 'Negociação' : 'Movimentação'}`}</span>
              </h4>
              <p className="small">{r.transactions.length} lançamentos · {r.dividends.length} proventos · {r.ignored.length} linhas ignoradas</p>
              {r.transactions.length > 0 && (
                <details>
                  <summary>Lançamentos</summary>
                  <div className="scroll">
                    <table>
                      <thead><tr><th>Data</th><th>Ativo</th><th>Operação</th><th className="num">Qtd.</th><th className="num">Preço</th><th>Instituição</th></tr></thead>
                      <tbody>
                        {r.transactions.slice(0, 300).map((t) => (
                          <tr key={t.import_key!}><td>{fmtDate(t.date)}</td><td>{t.ticker}</td><td>{TX_LABEL[t.type]}</td><td className="num">{fmtNum(t.quantity)}</td><td className="num">{fmtBRL(t.price)}</td><td className="small">{t.broker}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}
              {r.dividends.length > 0 && (
                <details>
                  <summary>Proventos</summary>
                  <div className="scroll">
                    <table>
                      <thead><tr><th>Data</th><th>Ativo</th><th>Tipo</th><th className="num">Valor</th></tr></thead>
                      <tbody>
                        {r.dividends.slice(0, 300).map((d) => (
                          <tr key={d.import_key!}><td>{fmtDate(d.date)}</td><td>{d.ticker}</td><td>{d.type}</td><td className="num">{fmtBRL(d.amount)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}
              {r.ignored.length > 0 && (
                <details>
                  <summary>Linhas ignoradas</summary>
                  <ul className="small ignored">
                    {r.ignored.slice(0, 300).map((x, i) => <li key={i}><b>{x.reason}</b>: {x.text}</li>)}
                  </ul>
                </details>
              )}
            </div>
          ))}
        </Card>
      )}

      <Card title="Desfazer importações">
        <p className="muted small">Remove tudo o que veio de um tipo de extrato, para reimportar do zero.</p>
        <div className="row gap">
          <button className="danger" onClick={() => undo('b3-negociacao', 'dados do extrato de Negociação')}>Apagar importação de Negociação</button>
          <button className="danger" onClick={() => undo('b3-movimentacao', 'dados do extrato de Movimentação')}>Apagar importação de Movimentação</button>
        </div>
      </Card>
    </>
  )
}
