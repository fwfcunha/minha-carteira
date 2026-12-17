import { useEffect, useState } from 'react'
import { HashRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { DEMO_MODE, LOCAL_MODE, supabase } from './lib/db'
import { seedDemo } from './lib/demo'
import { StoreProvider, useStore } from './lib/store'
import Login from './pages/Login'
import { BullLogo } from './BullLogo'
import Patrimonio from './pages/Patrimonio'
import Composicao from './pages/Composicao'
import Lancamentos from './pages/Lancamentos'
import RendaFixa from './pages/RendaFixa'
import Proventos from './pages/Proventos'
import Importar from './pages/Importar'
import IR from './pages/IR'
import Rebalancear from './pages/Rebalancear'
import Config from './pages/Config'
import Carteiras from './pages/Carteiras'

const NAV: [string, [string, string, string][]][] = [
  [
    'Carteira',
    [
      ['/', 'Patrimônio', '◧'],
      ['/carteiras', 'Subcarteiras', '◫'],
      ['/composicao', 'Composição', '◔'],
      ['/lancamentos', 'Transações', '⇄'],
      ['/proventos', 'Proventos', '◉'],
      ['/renda-fixa', 'Renda fixa', '▥'],
      ['/rebalancear', 'Metas', '⚖'],
    ],
  ],
  [
    'Ferramentas',
    [
      ['/ir', 'Imposto de renda', '§'],
      ['/importar', 'Importar', '⤓'],
      ['/config', 'Configurações', '⚙'],
    ],
  ],
]

function Shell() {
  const { loading, error, wallets, wallet, setWallet } = useStore()
  const [open, setOpen] = useState(false)
  return (
    <div className="app">
      <aside className={'side ' + (open ? 'open' : '')}>
        <div className="brand">
          <BullLogo size={34} /> <span>Tourinho<small>carteira de investimentos</small></span>
        </div>
        <div className="wallet-pick">
          <label className="small muted">Carteira</label>
          <select value={wallet?.id || ''} onChange={(e) => setWallet(e.target.value || null)}>
            <option value="">Carteira inteira</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>
        <nav onClick={() => setOpen(false)}>
          {NAV.map(([sec, items]) => (
            <div key={sec} style={{ display: 'contents' }}>
              <div className="nav-sec">{sec}</div>
              {items.map(([to, label, icon]) => (
                <NavLink key={to} to={to} end={to === '/'}>
                  <span className="ico">{icon}</span>
                  {label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        {LOCAL_MODE && (
          <div className="badge warn">
            {DEMO_MODE ? 'Demonstração (dados fictícios)' : 'Modo local: dados guardados só neste navegador. Configure o Supabase para login e sincronização.'}
          </div>
        )}
      </aside>
      <main>
        <button className="menu-btn" onClick={() => setOpen(!open)}>☰</button>
        {wallet && (
          <div className="wallet-banner">
            Vendo a subcarteira <b>{wallet.name}</b>
            <button onClick={() => setWallet(null)}>Ver a carteira inteira</button>
          </div>
        )}
        {error && <div className="alert err">Erro ao carregar dados: {error}</div>}
        {loading ? (
          <div className="empty">Carregando…</div>
        ) : (
          <Routes>
            <Route path="/" element={<Patrimonio />} />
            <Route path="/composicao" element={<Composicao />} />
            <Route path="/carteira" element={<Navigate to="/" />} />
            <Route path="/lancamentos" element={<Lancamentos />} />
            <Route path="/renda-fixa" element={<RendaFixa />} />
            <Route path="/proventos" element={<Proventos />} />
            <Route path="/importar" element={<Importar />} />
            <Route path="/ir" element={<IR />} />
            <Route path="/rebalancear" element={<Rebalancear />} />
            <Route path="/config" element={<Config />} />
            <Route path="/carteiras" element={<Carteiras />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        )}
      </main>
    </div>
  )
}

if (DEMO_MODE) seedDemo()

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(!supabase)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!ready) return <div className="center">Carregando…</div>
  if (supabase && !session) return <Login />

  return (
    <HashRouter>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </HashRouter>
  )
}
