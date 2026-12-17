import { useEffect, useState } from 'react'
import { HashRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { DEMO_MODE, LOCAL_MODE, supabase } from './lib/db'
import { seedDemo } from './lib/demo'
import { StoreProvider, useStore } from './lib/store'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Carteira from './pages/Carteira'
import Lancamentos from './pages/Lancamentos'
import RendaFixa from './pages/RendaFixa'
import Proventos from './pages/Proventos'
import Importar from './pages/Importar'
import IR from './pages/IR'
import Rebalancear from './pages/Rebalancear'
import Config from './pages/Config'

const NAV = [
  ['/', 'Início', '◧'],
  ['/carteira', 'Carteira', '▤'],
  ['/lancamentos', 'Lançamentos', '⇄'],
  ['/renda-fixa', 'Renda fixa', '▥'],
  ['/proventos', 'Proventos', '◉'],
  ['/importar', 'Importar B3', '⤓'],
  ['/ir', 'Imposto de renda', '§'],
  ['/rebalancear', 'Rebalancear', '⚖'],
  ['/config', 'Configurações', '⚙'],
] as const

function Shell() {
  const { loading, error } = useStore()
  const [open, setOpen] = useState(false)
  return (
    <div className="app">
      <aside className={'side ' + (open ? 'open' : '')}>
        <div className="brand">Minha Carteira</div>
        <nav onClick={() => setOpen(false)}>
          {NAV.map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === '/'}>
              <span className="ico">{icon}</span>
              {label}
            </NavLink>
          ))}
        </nav>
        {LOCAL_MODE && <div className="badge warn">{DEMO_MODE ? 'Demonstração (dados fictícios)' : 'Modo local (dev)'}</div>}
      </aside>
      <main>
        <button className="menu-btn" onClick={() => setOpen(!open)}>☰</button>
        {error && <div className="alert err">Erro ao carregar dados: {error}</div>}
        {loading ? (
          <div className="empty">Carregando…</div>
        ) : (
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/carteira" element={<Carteira />} />
            <Route path="/lancamentos" element={<Lancamentos />} />
            <Route path="/renda-fixa" element={<RendaFixa />} />
            <Route path="/proventos" element={<Proventos />} />
            <Route path="/importar" element={<Importar />} />
            <Route path="/ir" element={<IR />} />
            <Route path="/rebalancear" element={<Rebalancear />} />
            <Route path="/config" element={<Config />} />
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

  if (!supabase && !LOCAL_MODE)
    return (
      <div className="center">
        <div className="card narrow">
          <h2>Configuração pendente</h2>
          <p>
            Defina <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> (secrets do repositório no GitHub) e
            publique de novo. Veja o README.
          </p>
        </div>
      </div>
    )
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
