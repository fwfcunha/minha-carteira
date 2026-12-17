/**
 * Importação dos dados da carteira do Status Invest.
 *
 * O Status Invest não tem API pública nem exportação completa. O script abaixo roda na própria página
 * do Status Invest (com o login do usuário), lê as mesmas consultas que o site usa para montar as telas
 * de Transações, Proventos, Renda fixa e Patrimônio, e envia o resultado para este site por postMessage
 * (ou baixa um arquivo .json, se a janela não puder ser aberta).
 */
import { EXEMPT_KINDS } from './fixedIncome'
import { guessClass } from './portfolio'
import type { AssetClass, AssetInfo, Dividend, DividendType, FixedIncome, Indexer, Transaction, TxType } from './types'

export const SI_ORIGIN = 'https://statusinvest.com.br'
export const SI_SOURCE = 'statusinvest'

export interface SiExport {
  source: 'statusinvest'
  version: number
  exportedAt: string
  transactions: any[]
  earnings: any[]
  /** proventos lançados à mão no Status Invest (juros de CDB, cupons do Tesouro etc.) */
  manualEarnings?: any[]
  fixedIncome: any[]
  patrimony: any[]
  cash?: { value: string; date?: string } | null
}

/** Código JavaScript que roda no statusinvest.com.br. `appUrl` é o endereço deste site. */
export function exportScript(appUrl: string) {
  return `(async()=>{
if(!/(^|\\.)statusinvest\\.com\\.br$/.test(location.hostname)){alert('Abra o Status Invest (logado na sua conta) e rode de novo.');return}
const APP=${JSON.stringify(appUrl)};const ORIGIN=new URL(APP).origin;
const w=window.open(APP+'#/importar?si=1','tourinho');
const H={'Content-Type':'application/x-www-form-urlencoded; charset=UTF-8','X-Requested-With':'XMLHttpRequest'};
const box=document.createElement('div');box.style.cssText='position:fixed;z-index:99999;top:16px;right:16px;background:#111827;color:#fff;padding:14px 18px;border-radius:10px;font:14px sans-serif;box-shadow:0 4px 20px #0008;max-width:340px';
document.body.appendChild(box);const say=t=>box.textContent=t;
try{
say('Tourinho: lendo transações…');
const post=(u,b)=>fetch(u,{method:'POST',headers:H,body:b,credentials:'include'}).then(r=>r.json());
const tx=await post('/admwallet/transactionmainresult','brokerId=&groupView=0&type=5&search=');
say('Tourinho: lendo proventos…');
const ea=await post('/admwallet/allearningresult','brokerId=&groupView=0&type=5&dividendRankType=0&dateI=&dateF=&guid=&currency=0');
say('Tourinho: lendo renda fixa e patrimônio…');
const me=await post('/admwallet/allmanualproventsresult','brokerId=&groupView=0&type=5&dividendRankType=0&dateI=&dateF=&guid=&currency=0').catch(()=>null);
const rf=await fetch('/AdmWallet/AtivosRendaFixa',{headers:H,credentials:'include'}).then(r=>r.json());
const pa=await fetch('/AdmWallet/PatrimonyAssetCompleteResult',{headers:H,credentials:'include'}).then(r=>r.json());
const cp=await fetch('/AdmWallet/CashPositionResume',{headers:H,credentials:'include'}).then(r=>r.json()).catch(()=>null);
const pick=(o,ks)=>{const r={};for(const k of ks)r[k]=o[k];return r};
const data={source:'statusinvest',version:1,exportedAt:new Date().toISOString(),cash:cp&&cp.data?{value:cp.data.value_F,date:cp.data.lastChange_F}:null,
transactions:(tx.data[0].item2||[]).map(x=>pick(x,['id','code','name','categoryId','operationType_F','quantity','unitValue','brokerage','fees','taxes','irrf','broker','referenceDate'])),
earnings:(ea.data[0].list||[]).map(x=>pick(x,['code','name','categoryId','dividendTypeName','paymentDate','dateCom','netTotalValue','totalValue','status','brokerId','brokerName'])),
manualEarnings:((me&&me.data&&(me.data.list||(me.data[0]&&me.data[0].list)||me.data))||[]).map(x=>pick(x,['id','code','description','categoryId','dividendTypeName','paymentDate','dateCom','netTotalValue','totalValue','brokerName'])),
fixedIncome:(rf||[]).map(x=>pick(x,['id','displayName','investimentType_F','emissorName','brokerName','indexerType_F','rateType_F','rate','firstDate','expiredate','initalValue','withdrawalValue','currentValue','referenceDate','dailyLiquidity'])),
patrimony:(pa.data.list||[]).flatMap(c=>(c.assets||[]).map(a=>pick(a,['code','name','categoryId','price','currencyQuote','currentCurrency','referenceDate','quantity','unitValue','currentValue'])))};
const n='transações: '+data.transactions.length+', proventos: '+data.earnings.length+', renda fixa: '+data.fixedIncome.length;
const download=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download='statusinvest-'+data.exportedAt.slice(0,10)+'.json';document.body.appendChild(a);a.click();};
if(!w){download();say('Arquivo baixado ('+n+'). Envie-o em Importar no Tourinho.');setTimeout(()=>box.remove(),15000);return}
let sent=false;
const onMsg=e=>{if(e.origin!==ORIGIN||!e.data||e.data.type!=='mc-ready')return;w.postMessage({type:'mc-si-data',data},ORIGIN);sent=true;window.removeEventListener('message',onMsg);say('Dados enviados ('+n+'). Confira e confirme no Tourinho.');setTimeout(()=>box.remove(),15000)};
window.addEventListener('message',onMsg);
say('Aguardando o Tourinho abrir…');
setTimeout(()=>{if(!sent){window.removeEventListener('message',onMsg);download();say('O Tourinho não respondeu. Baixei um arquivo ('+n+'); envie-o em Importar.')}},30000);
}catch(e){say('Erro ao ler o Status Invest: '+e.message+'. Confira se você está logado.');console.error(e)}
})();`
}

export function bookmarklet(appUrl: string) {
  return 'javascript:' + encodeURIComponent(exportScript(appUrl))
}

export function isSiExport(x: any): x is SiExport {
  return x && x.source === 'statusinvest' && Array.isArray(x.transactions) && Array.isArray(x.earnings)
}

const CATEGORY: Record<number, AssetClass> = {
  1: 'Ação',
  2: 'FII',
  3: 'Tesouro',
  4: 'BDR',
  6: 'ETF',
  12: 'Stock',
  13: 'REIT',
  15: 'Fundo',
  24: 'Fiagro',
  100: 'Cripto',
  901: 'ETF Exterior',
}

const OPS: Record<string, TxType> = {
  Compra: 'buy',
  Venda: 'sell',
  Bonificação: 'bonus',
  'Conversão (E)': 'conv_in',
  'Conversão (S)': 'conv_out',
}

const d10 = (s: any) => (typeof s === 'string' ? s.slice(0, 10) : '')
const num = (v: any) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const r2 = (v: number) => Math.round(v * 100) / 100

function divType(name: string): DividendType {
  const n = (name || '').toLowerCase()
  if (n.includes('juros') || n.includes('jcp')) return 'JCP'
  if (n.includes('amortiza')) return 'Amortização'
  if (n.includes('rend')) return 'Rendimento'
  if (n.includes('divid')) return 'Dividendo'
  return 'Outro'
}

function indexerOf(x: any): Indexer {
  const i = String(x.indexerType_F || '').toLowerCase()
  if (i.includes('cdi')) return 'CDI'
  if (i.includes('ipca')) return 'IPCA'
  if (i.includes('selic')) return 'SELIC'
  return 'PRE'
}

export interface SiParsed {
  transactions: Omit<Transaction, 'id'>[]
  dividends: Omit<Dividend, 'id'>[]
  fixedIncome: Omit<FixedIncome, 'id'>[]
  assets: AssetInfo[]
  usdBrl: number | null
  cash: { value: number; date: string | null } | null
  ignored: string[]
  futureDividends: number
  exportedAt: string
}

export function parseSiExport(data: SiExport): SiParsed {
  const ignored: string[] = []
  const classByTicker = new Map<string, AssetClass>()
  const names = new Map<string, string>()

  const transactions: Omit<Transaction, 'id'>[] = []
  for (const x of data.transactions) {
    const type = OPS[x.operationType_F]
    const ticker = String(x.code || '').toUpperCase()
    const date = d10(x.referenceDate)
    if (!type || !ticker || !date) {
      ignored.push(`Transação ${x.operationType_F || '?'} ${x.code || ''} em ${date || '?'}`)
      continue
    }
    if (CATEGORY[x.categoryId]) classByTicker.set(ticker, CATEGORY[x.categoryId])
    if (x.name) names.set(ticker, x.name)
    transactions.push({
      date,
      ticker,
      type,
      quantity: num(x.quantity),
      price: num(x.unitValue),
      fees: r2(num(x.brokerage) + num(x.fees) + num(x.taxes)),
      broker: x.broker || null,
      source: SI_SOURCE,
      import_key: `si:${x.id}`,
      notes: null,
    })
  }

  const today = new Date().toISOString().slice(0, 10)
  const divMap = new Map<string, Omit<Dividend, 'id'>>()
  let futureDividends = 0
  for (const x of data.earnings) {
    const ticker = String(x.code || '').toUpperCase()
    const date = d10(x.paymentDate) || d10(x.dateCom)
    const amount = num(x.netTotalValue)
    if (!ticker || !date || !amount) continue
    if (CATEGORY[x.categoryId] && !classByTicker.has(ticker)) classByTicker.set(ticker, CATEGORY[x.categoryId])
    if (x.name && !names.has(ticker)) names.set(ticker, x.name)
    const type = divType(x.dividendTypeName)
    if (date > today) futureDividends += amount
    const key = `si:d:${ticker}:${date}:${d10(x.dateCom)}:${type}:${x.brokerId ?? ''}`
    const cur = divMap.get(key)
    if (cur) cur.amount = r2(cur.amount + amount)
    else divMap.set(key, { date, ticker, type, amount: r2(amount), broker: x.brokerName || null, source: SI_SOURCE, import_key: key })
  }

  // proventos manuais do Status Invest: muitos não têm ativo (juros de CDB); usa a descrição como nome
  for (const x of data.manualEarnings || []) {
    const ticker = String(x.code || '').toUpperCase() || String(x.description || '').trim().slice(0, 60) || 'RENDA FIXA'
    const date = d10(x.paymentDate) || d10(x.dateCom)
    const amount = num(x.netTotalValue) || num(x.totalValue)
    if (!date || !amount) continue
    if (date > today) futureDividends += amount
    const key = `si:m:${x.id ?? `${ticker}:${date}:${amount}`}`
    divMap.set(key, { date, ticker, type: divType(x.dividendTypeName), amount: r2(amount), broker: x.brokerName || null, source: SI_SOURCE, import_key: key })
  }

  const fixedIncome: Omit<FixedIncome, 'id'>[] = (data.fixedIncome || []).map((x) => {
    const kind = String(x.investimentType_F || 'CDB')
    const cur = num(x.currentValue)
    const wd = num(x.withdrawalValue)
    const ref = d10(x.referenceDate) || today
    const mat = d10(x.expiredate) || null
    const redeemed = cur <= 0 && wd > 0
    return {
      name: x.displayName || kind,
      kind,
      issuer: x.emissorName || null,
      broker: x.brokerName || null,
      start_date: d10(x.firstDate),
      maturity_date: mat,
      amount: num(x.initalValue),
      indexer: indexerOf(x),
      rate: num(x.rate),
      tax_exempt: EXEMPT_KINDS.has(kind),
      source: SI_SOURCE,
      import_key: `si:rf:${x.id}`,
      current_value_override: null,
      ref_value: !redeemed && cur > 0 ? r2(cur) : null,
      ref_date: !redeemed && cur > 0 ? ref : null,
      redeemed_at: redeemed ? (mat && mat < ref ? mat : ref) : null,
      redeemed_amount: redeemed ? wd : null,
      notes: null,
    }
  })

  let usdBrl: number | null = null
  const lastPrice = new Map<string, { price: number; date: string | null }>()
  for (const a of data.patrimony || []) {
    const ticker = String(a.code || '').toUpperCase()
    if (!ticker) continue
    if (CATEGORY[a.categoryId]) classByTicker.set(ticker, CATEGORY[a.categoryId])
    if (a.name) names.set(ticker, a.name)
    if (num(a.price) > 0) lastPrice.set(ticker, { price: num(a.price), date: d10(a.referenceDate) || null })
    if (a.currentCurrency && num(a.currencyQuote) > 1) usdBrl = num(a.currencyQuote)
  }

  const tickers = new Set([...transactions.map((t) => t.ticker), ...lastPrice.keys()])
  const assets: AssetInfo[] = [...tickers].map((ticker) => {
    const lp = lastPrice.get(ticker)
    const a: AssetInfo = {
      ticker,
      class: classByTicker.get(ticker) || guessClass(ticker),
      name: names.get(ticker) || null,
    }
    if (lp) {
      a.last_price = lp.price
      a.last_price_date = lp.date
    }
    return a
  })

  return {
    transactions,
    dividends: [...divMap.values()],
    fixedIncome,
    assets,
    usdBrl,
    cash: parseCash(data.cash),
    ignored,
    futureDividends: r2(futureDividends),
    exportedAt: data.exportedAt,
  }
}

/** "3.000,00" → 3000; "21/04/2026" → "2026-04-21" */
function parseCash(c: SiExport['cash']): SiParsed['cash'] {
  if (!c || c.value == null) return null
  const v = Number(String(c.value).replace(/[^\d,-]/g, '').replace(',', '.'))
  if (!Number.isFinite(v)) return null
  const m = String(c.date || '').match(/(\d{2})\/(\d{2})\/(\d{4})/)
  return { value: v, date: m ? `${m[3]}-${m[2]}-${m[1]}` : null }
}
