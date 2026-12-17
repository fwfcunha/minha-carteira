import type { ReactNode } from 'react'

export function Card({ title, children, actions, className }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={'card ' + (className || '')}>
      {(title || actions) && (
        <header className="card-h">
          <h3>{title}</h3>
          <div className="row gap">{actions}</div>
        </header>
      )}
      {children}
    </section>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <div className="stat">
      <span className="stat-l">{label}</span>
      <strong className={'stat-v ' + (tone || '')}>{value}</strong>
      {sub && <span className="stat-s">{sub}</span>}
    </div>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <header className="card-h">
          <h3>{title}</h3>
          <button className="ghost" onClick={onClose}>✕</button>
        </header>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </label>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export const PALETTE = ['#38bdf8', '#34d399', '#fbbf24', '#a78bfa', '#f472b6', '#fb923c', '#a3e635', '#2dd4bf', '#e879f9', '#94a3b8']
export const CLASS_COLOR: Record<string, string> = {
  Ação: '#38bdf8',
  FII: '#34d399',
  Fiagro: '#a3e635',
  ETF: '#fbbf24',
  BDR: '#a78bfa',
  Tesouro: '#2dd4bf',
  Fundo: '#fb923c',
  Stock: '#818cf8',
  REIT: '#f472b6',
  'ETF Exterior': '#facc15',
  Cripto: '#f97316',
  Outro: '#94a3b8',
  'Renda Fixa': '#c084fc',
  Caixa: '#cbd5e1',
}
export const CLASS_LABEL: Record<string, string> = {
  Ação: 'Ações',
  FII: 'FIIs',
  Fiagro: 'Fiagro',
  ETF: 'ETFs',
  BDR: 'BDRs',
  Tesouro: 'Tesouro Direto',
  Fundo: 'Fundos de investimento',
  Stock: 'Stocks',
  REIT: 'REITs',
  'ETF Exterior': 'ETFs no exterior',
  Cripto: 'Criptomoedas',
  Outro: 'Outros',
  'Renda Fixa': 'CDB / LCI / LCA',
  Caixa: 'Caixa',
}
export const classLabel = (c: string) => CLASS_LABEL[c] || c
