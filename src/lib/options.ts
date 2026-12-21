/** Opções de compra (calls) do último pregão, do arquivo diário da B3 publicado junto com o site */
export interface CallOption {
  code: string
  strike: number
  expiry: string
  close: number
  bid: number
  ask: number
  trades: number
  volume: number
  weekly: boolean
}

export interface OptionsData {
  date: string
  updatedAt: string
  spot: Record<string, number>
  calls: Record<string, CallOption[]>
}

export async function loadOptions(): Promise<OptionsData | null> {
  try {
    const r = await fetch('./data/options.json', { cache: 'no-cache' })
    if (!r.ok) return null
    const j = await r.json()
    const calls: Record<string, CallOption[]> = {}
    for (const [k, list] of Object.entries<any[]>(j?.calls || {})) {
      calls[k] = list.map(([code, strike, expiry, close, bid, ask, trades, volume]) => ({
        code, strike, expiry, close, bid, ask, trades, volume,
        // séries semanais terminam em W1…W5 (ex.: PETRA380W2)
        weekly: /W\d$/.test(code),
      }))
    }
    return { date: j.date, updatedAt: j.updatedAt, spot: j.spot || {}, calls }
  } catch {
    return null
  }
}

/** Uma call avaliada para venda coberta */
export interface CallPick extends CallOption {
  /** prêmio por ação: melhor oferta de compra no fechamento; sem oferta, o último negócio */
  premium: number
  /** quanto o strike está acima do preço atual (%) */
  distance: number
  /** prêmio sobre o preço atual (%) */
  yieldPct: number
  /** ganho se for exercida: (strike − preço atual + prêmio) / preço atual (%) */
  exercisedPct: number
  days: number
  /** passa nos filtros (distância mínima, liquidez, strike acima do preço médio) */
  ok: boolean
  why?: string
}

export interface PickFilters {
  minDistance: number
  minTrades: number
  aboveAvg: boolean
}

export function evaluate(calls: CallOption[], spot: number, avg: number, today: string, f: PickFilters): CallPick[] {
  const t0 = Date.parse(today)
  return calls.map((c) => {
    const premium = c.bid > 0 ? c.bid : c.close
    const distance = (c.strike / spot - 1) * 100
    const p: CallPick = {
      ...c,
      premium,
      distance,
      yieldPct: (premium / spot) * 100,
      exercisedPct: ((c.strike - spot + premium) / spot) * 100,
      days: Math.max(0, Math.round((Date.parse(c.expiry) - t0) / 864e5)),
      ok: true,
    }
    if (distance < f.minDistance) [p.ok, p.why] = [false, 'strike perto demais do preço atual']
    else if (c.trades < f.minTrades) [p.ok, p.why] = [false, 'poucos negócios']
    else if (f.aboveAvg && c.strike < avg) [p.ok, p.why] = [false, 'strike abaixo do seu preço médio']
    else if (!(premium > 0)) [p.ok, p.why] = [false, 'sem prêmio']
    return p
  })
}

/** A melhor para vender: o maior prêmio entre as que passam nos filtros */
export function bestPick(picks: CallPick[]): CallPick | null {
  let best: CallPick | null = null
  for (const p of picks) if (p.ok && (!best || p.premium > best.premium)) best = p
  return best
}
