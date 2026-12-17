/** Emissores de renda fixa: palavra-chave no nome → [site, ticker na B3 (para o logo), nome curto] */
const BANKS: [RegExp, string, string | null, string][] = [
  [/votorantim|\bbv\b/i, 'bv.com.br', null, 'BV'],
  [/99 ?pay/i, '99app.com', null, '99Pay'],
  [/picpay/i, 'picpay.com', null, 'PicPay'],
  [/\bbrb\b|banco de brasilia/i, 'brb.com.br', 'BSLI4', 'BRB'],
  [/genial|brasil plural/i, 'genialinvestimentos.com.br', null, 'Genial'],
  [/\bc6\b/i, 'c6bank.com.br', null, 'C6'],
  [/sofisa/i, 'sofisadireto.com.br', null, 'Sofisa'],
  [/daycoval/i, 'daycoval.com.br', null, 'Daycoval'],
  [/pagseguro|pagbank|paginvest|bancoseguro/i, 'pagbank.com.br', 'PAGS', 'PagBank'],
  [/master/i, 'bancomaster.com.br', null, 'Master'],
  [/recarga ?pay/i, 'recargapay.com.br', null, 'RecargaPay'],
  [/bradesco/i, 'bradesco.com.br', 'BBDC4', 'Bradesco'],
  [/\bpine\b/i, 'bancopine.com.br', 'PINE4', 'Pine'],
  [/\bbmg\b/i, 'bancobmg.com.br', 'BMGB4', 'BMG'],
  [/indusval|voiter/i, 'voiter.com', null, 'Voiter'],
  [/\bxp\b/i, 'xpi.com.br', null, 'XP'],
  [/facta/i, 'facta.com.br', null, 'Facta'],
  [/\bpan\b/i, 'bancopan.com.br', 'BPAN4', 'Pan'],
  [/\brico\b/i, 'rico.com.vc', null, 'Rico'],
  [/crefisa/i, 'crefisa.com.br', null, 'Crefisa'],
  [/fibra/i, 'bancofibra.com.br', null, 'Fibra'],
  [/\binter\b/i, 'inter.co', 'INBR32', 'Inter'],
  [/nubank|nu financeira/i, 'nubank.com.br', 'ROXO34', 'Nubank'],
  [/btg/i, 'btgpactual.com', 'BPAC11', 'BTG'],
  [/santander/i, 'santander.com.br', 'SANB11', 'Santander'],
  [/ita[uú]/i, 'itau.com.br', 'ITUB4', 'Itaú'],
  [/banco do brasil|\bbb\b/i, 'bb.com.br', 'BBAS3', 'BB'],
  [/caixa/i, 'caixa.gov.br', null, 'Caixa'],
  [/sicoob/i, 'sicoob.com.br', null, 'Sicoob'],
  [/sicredi/i, 'sicredi.com.br', null, 'Sicredi'],
  [/agibank|agiplan/i, 'agibank.com.br', null, 'Agibank'],
  [/original/i, 'original.com.br', null, 'Original'],
  [/mercantil/i, 'mercantil.com.br', 'BMEB4', 'Mercantil'],
  [/\babc\b/i, 'abcbrasil.com.br', 'ABCB4', 'ABC Brasil'],
  [/modal/i, 'modalmais.com.br', null, 'Modal'],
  [/neon/i, 'neon.com.br', null, 'Neon'],
  [/mercado pago/i, 'mercadopago.com.br', null, 'Mercado Pago'],
  [/tesouro/i, 'tesourodireto.com.br', null, 'Tesouro'],
]

export function findBank(name: string | null | undefined) {
  if (!name) return null
  const b = BANKS.find(([re]) => re.test(name))
  return b ? { domain: b[1], ticker: b[2], short: b[3] } : null
}

/** Logos do emissor, em ordem de preferência */
export function bankLogoUrls(name: string | null | undefined): string[] {
  const b = findBank(name)
  if (!b) return []
  const urls: string[] = []
  if (b.ticker) urls.push(`https://icons.brapi.dev/icons/${b.ticker}.svg`)
  urls.push(`https://www.google.com/s2/favicons?domain=${b.domain}&sz=128`)
  urls.push(`https://icons.duckduckgo.com/ip3/${b.domain}.ico`)
  urls.push(`https://icon.horse/icon/${b.domain}`)
  return urls
}
