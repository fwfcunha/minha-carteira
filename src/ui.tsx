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

export const PALETTE = ['#2563eb', '#16a34a', '#f59e0b', '#9333ea', '#0891b2', '#e11d48', '#65a30d', '#64748b', '#ea580c']
export const CLASS_COLOR: Record<string, string> = {
  Ação: '#2563eb', FII: '#16a34a', ETF: '#f59e0b', BDR: '#9333ea', Fiagro: '#65a30d', Cripto: '#ea580c',
  Exterior: '#0891b2', Outro: '#64748b', 'Renda Fixa': '#e11d48',
}
