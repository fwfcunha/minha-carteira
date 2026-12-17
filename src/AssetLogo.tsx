import { useState } from 'react'
import { USD_CLASSES } from './lib/types'
import { bankLogoUrls, findBank } from './lib/banks'
import { CLASS_COLOR } from './ui'

/** Endereços de logo para um ativo, em ordem de preferência (sem custo, sem token) */
function logoUrls(ticker: string, cls?: string | null, label?: string | null): string[] {
  if (cls === 'Renda Fixa') return bankLogoUrls(label)
  const t = ticker.toUpperCase()
  if (!/^[A-Z0-9.]{1,7}$/.test(t)) return [] // Tesouro, fundos e outros sem código de bolsa
  const brapi = `https://icons.brapi.dev/icons/${t}.svg`
  const fmp = `https://financialmodelingprep.com/image-stock/${t}.png`
  return cls && USD_CLASSES.has(cls) ? [fmp, brapi] : [brapi, fmp]
}

const failed = new Set<string>()

/** Logo da empresa/fundo; sem logo, mostra as iniciais na cor da categoria */
export function AssetLogo({ ticker, cls, label, size = 30 }: { ticker: string; cls?: string | null; label?: string | null; size?: number }) {
  const urls = logoUrls(ticker, cls, label)
  const [i, setI] = useState(0)
  const idx = urls.findIndex((u, k) => k >= i && !failed.has(u))
  const src = idx >= 0 ? urls[idx] : undefined
  const next = () => {
    if (src) failed.add(src)
    setI(idx + 1)
  }
  const box = { width: size, height: size, borderRadius: 8, flexShrink: 0 } as const
  if (src)
    return (
      <span className="logo" style={box}>
        <img
          key={src}
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            // ícones genéricos dos serviços de favicon vêm com 16px ou menos: trata como sem logo
            if (e.currentTarget.naturalWidth > 0 && e.currentTarget.naturalWidth <= 16) next()
          }}
          onError={next}
        />
      </span>
    )
  const short = cls === 'Renda Fixa' ? findBank(label)?.short : null
  const text = (short || label || ticker).replace(/[^A-Za-z0-9 ]/g, ' ').trim()
  const initials = text.includes(' ') ? text.split(/\s+/).filter((w) => w.length > 1).slice(0, 2).map((w) => w[0]).join('') : text.slice(0, 4)
  return (
    <span className="tk-av" style={{ ...box, background: CLASS_COLOR[cls || ''] || '#64748b', fontSize: size < 26 ? 8 : 9 }}>
      {initials.toUpperCase()}
    </span>
  )
}
