import { lsSet } from './db'

/** Dados fictícios para a versão de demonstração (sem Supabase) */
export function seedDemo() {
  try {
    if (localStorage.getItem('mc_demo_seeded')) return
    localStorage.setItem('mc_demo_seeded', '1')
  } catch { /* sem localStorage: usa memória */ }
  const tx = [
    ['2024-01-10', 'PETR4', 'buy', 200, 30.5], ['2024-02-15', 'ITSA4', 'buy', 800, 9.2], ['2024-03-12', 'BBAS3', 'buy', 150, 27.4],
    ['2024-04-10', 'MXRF11', 'buy', 1500, 10.3], ['2024-05-08', 'HGLG11', 'buy', 40, 162], ['2024-05-20', 'IVVB11', 'buy', 30, 285],
    ['2024-08-01', 'WEGE3', 'buy', 60, 52], ['2025-03-03', 'PETR4', 'buy', 100, 36], ['2025-06-10', 'PETR4', 'sell', 100, 38.2],
    ['2025-07-14', 'KNRI11', 'buy', 50, 148], ['2025-09-02', 'AAPL34', 'buy', 120, 52],
  ].map(([date, ticker, type, quantity, price], i) => ({ id: 't' + i, date, ticker, type, quantity, price, fees: 0, source: 'manual' }))
  const prices: Record<string, number> = { PETR4: 37.8, ITSA4: 10.9, BBAS3: 24.1, MXRF11: 9.75, HGLG11: 158, IVVB11: 390, WEGE3: 47.5, KNRI11: 152, AAPL34: 61 }
  const assets = Object.entries(prices).map(([ticker, manual_price]) => ({ ticker, manual_price }))
  const dv: any[] = []
  let k = 0
  for (let m = 0; m < 24; m++) {
    const now = new Date()
    const d = new Date(now.getFullYear(), now.getMonth() - 23 + m, 15).toISOString().slice(0, 10)
    dv.push({ id: 'd' + k++, date: d, ticker: 'MXRF11', type: 'Rendimento', amount: 150 })
    dv.push({ id: 'd' + k++, date: d, ticker: 'HGLG11', type: 'Rendimento', amount: 44 })
    if (m % 3 === 0) dv.push({ id: 'd' + k++, date: d, ticker: 'PETR4', type: 'Dividendo', amount: 180 + m * 3 })
    if (m % 3 === 1) dv.push({ id: 'd' + k++, date: d, ticker: 'ITSA4', type: 'JCP', amount: 60 })
    if (m % 6 === 2) dv.push({ id: 'd' + k++, date: d, ticker: 'BBAS3', type: 'JCP', amount: 95 })
  }
  const fi = [
    { id: 'f1', name: 'CDB Banco Inter', kind: 'CDB', issuer: 'Banco Inter', start_date: '2025-01-06', maturity_date: '2028-01-06', amount: 15000, indexer: 'CDI', rate: 110, tax_exempt: false, current_value_override: 17620 },
    { id: 'f2', name: 'LCI Itaú', kind: 'LCI', issuer: 'Itaú', start_date: '2025-05-02', maturity_date: '2027-05-03', amount: 8000, indexer: 'CDI', rate: 92, tax_exempt: true, current_value_override: 8890 },
    { id: 'f3', name: 'Tesouro IPCA+ 2035', kind: 'Tesouro Direto', start_date: '2024-09-10', maturity_date: '2035-05-15', amount: 10000, indexer: 'IPCA', rate: 6.4, tax_exempt: false, current_value_override: 11950 },
  ]
  const snaps: any[] = []
  for (let i = 60; i >= 1; i--) {
    const d = new Date(Date.now() - i * 86400000)
    if (d.getDay() % 6 === 0) continue
    const base = 72000 + (60 - i) * 70
    snaps.push({ date: d.toISOString().slice(0, 10), total: Math.round(base + Math.sin(i / 4) * 900), invested: 70500 })
  }
  lsSet('transactions', tx); lsSet('assets', assets); lsSet('dividends', dv); lsSet('fixed_income', fi); lsSet('snapshots', snaps)
  lsSet('settings', [{ brapi_token: 'demo', targets: { Ação: 30, FII: 25, ETF: 10, BDR: 5, 'Renda Fixa': 30 } }])
}
