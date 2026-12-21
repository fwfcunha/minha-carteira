import { useEffect, useState } from 'react'
import { HashRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { db, DEMO_MODE, LOCAL_MODE, supabase, type Table } from './lib/db'
import { hasAccess, loadProfile, trialDaysLeft, type Profile } from './lib/account'
import { seedDemo } from './lib/demo'
import { StoreProvider, useStore } from './lib/store'
import Login, { NewPassword } from './pages/Login'
import Analise from './pages/Analise'
import Clientes from './pages/Clientes'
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
import Opcoes from './pages/Opcoes'

const NAV: [string, [string, string, string][]][] = [
  [
    'Carteira',
    [
      ['/', 'Patrimônio', '◧'],
      ['/analise', 'Análise diária', '↗'],
      ['/carteiras', 'Subcarteiras', '◫'],
      ['/composicao', 'Composição', '◔'],
      ['/lancamentos', 'Transações', '⇄'],
      ['/proventos', 'Proventos', '◉'],
      ['/opcoes', 'Opções', '◇'],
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

function Shell({ profile }: { profile: Profile | null }) {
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
          {(profile?.role === 'admin' ? [...NAV, ['Administração', [['/clientes', 'Clientes', '☺']]] as (typeof NAV)[number]] : NAV).map(([sec, items]) => (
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
        {profile && (
          <div className="user-box">
            <span className="muted">{profile.name || profile.email}</span>
            {trialDaysLeft(profile) != null && <span className="tag">Teste: {trialDaysLeft(profile)} dia(s) restante(s)</span>}
            <button className="linkbtn" style={{ textAlign: 'left' }} onClick={() => supabase!.auth.signOut()}>Sair</button>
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
            <Route path="/analise" element={<Analise />} />
            <Route path="/opcoes" element={<Opcoes />} />
            {profile?.role === 'admin' && <Route path="/clientes" element={<Clientes />} />}
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        )}
      </main>
    </div>
  )
}

if (DEMO_MODE) seedDemo()

const TABLES: Table[] = ['transactions', 'dividends', 'fixed_income', 'assets', 'settings', 'snapshots']

/** Conta com teste vencido ou bloqueada: pode baixar os dados, mas não usa a carteira */
function NoAccess({ profile }: { profile: Profile | null }) {
  async function download() {
    const data: Record<string, unknown> = { version: 1, exportedAt: new Date().toISOString() }
    for (const t of TABLES) data[t] = (await db.list<any>(t)).map(({ user_id, ...r }) => r)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
    a.download = `minha-carteira-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
  }
  return (
    <div className="center">
      <div className="card narrow login">
        <div className="login-brand"><BullLogo size={64} /><h2>Tourinho</h2></div>
        {!profile ? (
          <p>Não encontramos o cadastro da sua conta. Saia e entre de novo; se continuar, fale com o suporte.</p>
        ) : profile.status === 'bloqueado' ? (
          <p>Sua conta está suspensa. Fale com o suporte para reativar o acesso.</p>
        ) : (
          <p>Seu período de teste terminou em {profile.trial_ends?.split('-').reverse().join('/')}. Assine para continuar usando a carteira.</p>
        )}
        <p className="small muted">Seus dados continuam guardados. Você pode baixar uma cópia a qualquer momento.</p>
        {profile && <button onClick={download}>⤓ Baixar meus dados</button>}
        <button className="danger" onClick={() => supabase!.auth.signOut()}>Sair</button>
      </div>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(!supabase)
  const [recovery, setRecovery] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileReady, setProfileReady] = useState(!supabase)
  const [profileErr, setProfileErr] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
      // tira o ?code=... da barra de endereço depois do retorno do Google/Facebook ou do e-mail
      if (/[?&](code|error)=/.test(window.location.search)) {
        window.history.replaceState(null, '', window.location.pathname + window.location.hash)
      }
    })
    const { data } = supabase.auth.onAuthStateChange((e, s) => {
      setSession(s)
      if (e === 'PASSWORD_RECOVERY') setRecovery(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const uid = session?.user.id
  useEffect(() => {
    if (!supabase) return
    if (!uid) {
      setProfile(null)
      setProfileReady(true)
      return
    }
    setProfileReady(false)
    loadProfile()
      .then((p) => {
        setProfile(p)
        setProfileErr(null)
      })
      .catch((e) => setProfileErr(e?.message || String(e)))
      .finally(() => setProfileReady(true))
  }, [uid])

  if (!ready || !profileReady) return <div className="center">Carregando…</div>
  if (supabase && !session) return <Login />
  if (recovery) return <NewPassword onDone={() => setRecovery(false)} />
  if (supabase && profileErr)
    return (
      <div className="center">
        <div className="card narrow login">
          <div className="alert err">Não foi possível carregar sua conta: {profileErr}</div>
          <button onClick={() => window.location.reload()}>Tentar de novo</button>
          <button className="danger" onClick={() => supabase!.auth.signOut()}>Sair</button>
        </div>
      </div>
    )
  if (supabase && !hasAccess(profile)) return <NoAccess profile={profile} />

  return (
    <HashRouter>
      <StoreProvider key={uid || 'local'}>
        <Shell profile={profile} />
      </StoreProvider>
    </HashRouter>
  )
}
