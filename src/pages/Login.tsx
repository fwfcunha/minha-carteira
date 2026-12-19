import { useState, type FormEvent } from 'react'
import { appUrl, supabase } from '../lib/db'
import { BullLogo } from '../BullLogo'

type Mode = 'entrar' | 'criar' | 'esqueci'

const ERRORS: Record<string, string> = {
  'Invalid login credentials': 'E-mail ou senha inválidos.',
  'Email not confirmed': 'Confirme seu e-mail pelo link que enviamos antes de entrar.',
  'User already registered': 'Já existe uma conta com este e-mail. Use "Entrar" ou "Esqueci a senha".',
  'Signups not allowed for this instance': 'O cadastro de novas contas está desligado.',
  'Password should be at least 6 characters.': 'A senha precisa ter pelo menos 6 caracteres.',
}
const tr = (m: string) => ERRORS[m] || (/provider is not enabled/i.test(m) ? 'Este login ainda não foi ativado no site.' : m)

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}
function FacebookIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <path fill="#fff" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4h-3V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z" />
    </svg>
  )
}

export default function Login() {
  const [mode, setMode] = useState<Mode>('entrar')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function go(m: Mode) {
    setMode(m)
    setErr(null)
    setInfo(null)
  }

  async function oauth(provider: 'google' | 'facebook') {
    if (!supabase) return
    setErr(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: appUrl(), scopes: provider === 'facebook' ? 'email public_profile' : undefined },
    })
    if (error) setErr(tr(error.message))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setErr(null)
    setInfo(null)
    try {
      if (mode === 'entrar') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else if (mode === 'criar') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: appUrl(), data: { full_name: name.trim() || null } },
        })
        if (error) throw error
        if (!data.session) setInfo('Conta criada. Enviamos um link de confirmação para o seu e-mail: clique nele para entrar.')
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: appUrl() })
        if (error) throw error
        setInfo('Se houver uma conta com este e-mail, você vai receber um link para criar uma nova senha.')
      }
    } catch (e: any) {
      setErr(tr(e?.message || String(e)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="center">
      <form className="card narrow login" onSubmit={submit}>
        <div className="login-brand"><BullLogo size={64} /><h2>Tourinho</h2></div>
        <p className="muted" style={{ textAlign: 'center', margin: 0 }}>
          {mode === 'entrar' ? 'Acompanhe sua carteira de investimentos.' : mode === 'criar' ? 'Crie sua conta grátis.' : 'Recuperar a senha'}
        </p>

        {mode !== 'esqueci' && (
          <>
            <div className="oauth">
              <button type="button" onClick={() => oauth('google')}><GoogleIcon /> Continuar com Google</button>
              <button type="button" className="fb" onClick={() => oauth('facebook')}><FacebookIcon /> Continuar com Facebook</button>
            </div>
            <div className="sep">ou com e-mail</div>
          </>
        )}

        {mode === 'criar' && (
          <label className="field">
            <span>Nome</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </label>
        )}
        <label className="field">
          <span>E-mail</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        </label>
        {mode !== 'esqueci' && (
          <label className="field">
            <span>Senha</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'criar' ? 'new-password' : 'current-password'}
              minLength={mode === 'criar' ? 8 : undefined}
              required
            />
          </label>
        )}
        {err && <div className="alert err">{err}</div>}
        {info && <div className="alert">{info}</div>}
        <button className="primary" disabled={busy}>
          {busy ? 'Aguarde…' : mode === 'entrar' ? 'Entrar' : mode === 'criar' ? 'Criar conta' : 'Enviar link'}
        </button>
        <div className="row gap" style={{ justifyContent: 'space-between' }}>
          {mode === 'entrar' ? (
            <>
              <button type="button" className="linkbtn" onClick={() => go('criar')}>Criar conta</button>
              <button type="button" className="linkbtn" onClick={() => go('esqueci')}>Esqueci a senha</button>
            </>
          ) : (
            <button type="button" className="linkbtn" onClick={() => go('entrar')}>Já tenho conta: entrar</button>
          )}
        </div>
      </form>
    </div>
  )
}

/** Tela que aparece depois do link de "esqueci a senha" */
export function NewPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase!.auth.updateUser({ password })
    setBusy(false)
    if (error) setErr(tr(error.message))
    else onDone()
  }
  return (
    <div className="center">
      <form className="card narrow login" onSubmit={submit}>
        <div className="login-brand"><BullLogo size={64} /><h2>Nova senha</h2></div>
        <label className="field">
          <span>Nova senha</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} required />
        </label>
        {err && <div className="alert err">{err}</div>}
        <button className="primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar e entrar'}</button>
      </form>
    </div>
  )
}
