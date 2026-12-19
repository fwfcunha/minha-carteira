import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export type Table = 'transactions' | 'dividends' | 'fixed_income' | 'assets' | 'settings' | 'snapshots'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

// PKCE: o retorno do Google/Facebook e dos e-mails vem como ?code=..., que não briga com as rotas do HashRouter (#/...)
export const supabase: SupabaseClient | null = url && key ? createClient(url, key, { auth: { flowType: 'pkce' } }) : null
/** Endereço para onde o Google, o Facebook e os e-mails de confirmação devolvem o usuário */
export const appUrl = () => window.location.origin + window.location.pathname
export const DEMO_MODE = !supabase && import.meta.env.VITE_DEMO === '1'
/** Sem Supabase o site funciona em modo local: sem login, dados guardados só neste navegador */
export const LOCAL_MODE = !supabase

const CONFLICT: Partial<Record<Table, string>> = {
  assets: 'user_id,ticker',
  settings: 'user_id',
  snapshots: 'user_id,date',
  transactions: 'user_id,import_key',
  dividends: 'user_id,import_key',
  fixed_income: 'user_id,import_key',
}
const LOCAL_KEYS: Partial<Record<Table, string[]>> = {
  assets: ['ticker'],
  settings: [],
  snapshots: ['date'],
  transactions: ['import_key'],
  dividends: ['import_key'],
  fixed_income: ['import_key'],
}

const mem: Record<string, string> = {}
function lsGet(t: Table): any[] {
  let v: string | null = null
  try { v = localStorage.getItem('mc_' + t) } catch { v = mem['mc_' + t] ?? null }
  return JSON.parse(v || '[]')
}
export function lsSet(t: Table, rows: any[]) {
  const v = JSON.stringify(rows)
  try { localStorage.setItem('mc_' + t, v) } catch { mem['mc_' + t] = v }
}
const uid = () => crypto.randomUUID()

export const db = {
  async list<T>(t: Table): Promise<T[]> {
    if (!supabase) return lsGet(t)
    const out: T[] = []
    const page = 1000
    for (let from = 0; ; from += page) {
      const { data, error } = await supabase.from(t).select('*').range(from, from + page - 1)
      if (error) throw error
      out.push(...(data as T[]))
      if (!data || data.length < page) break
    }
    return out
  },

  async insert(t: Table, rows: any[]) {
    if (!rows.length) return
    if (!supabase) {
      lsSet(t, [...lsGet(t), ...rows.map((r) => ({ id: uid(), ...r }))])
      return
    }
    const { error } = await supabase.from(t).insert(rows)
    if (error) throw error
  },

  /** upsert; ignoreDuplicates=true mantém a linha existente (usado na importação) */
  async upsert(t: Table, rows: any[], ignoreDuplicates = false) {
    if (!rows.length) return
    if (!supabase) {
      const keys = LOCAL_KEYS[t] || ['id']
      const cur = lsGet(t)
      for (const r of rows) {
        const idx = cur.findIndex((c) => keys.every((k) => c[k] != null && c[k] === r[k]))
        if (idx >= 0) {
          if (!ignoreDuplicates) cur[idx] = { ...cur[idx], ...r }
        } else cur.push({ id: uid(), ...r })
      }
      lsSet(t, cur)
      return
    }
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase
        .from(t)
        .upsert(rows.slice(i, i + 500), { onConflict: CONFLICT[t], ignoreDuplicates })
      if (error) throw error
    }
  },

  async update(t: Table, id: string, patch: any) {
    if (!supabase) {
      lsSet(t, lsGet(t).map((r) => (r.id === id ? { ...r, ...patch } : r)))
      return
    }
    const { error } = await supabase.from(t).update(patch).eq('id', id)
    if (error) throw error
  },

  async remove(t: Table, ids: string[]) {
    if (!ids.length) return
    if (!supabase) {
      lsSet(t, lsGet(t).filter((r) => !ids.includes(r.id)))
      return
    }
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from(t).delete().in('id', ids.slice(i, i + 200))
      if (error) throw error
    }
  },

  async removeWhere(t: Table, col: string, value: string) {
    if (!supabase) {
      lsSet(t, lsGet(t).filter((r) => r[col] !== value))
      return
    }
    const { error } = await supabase.from(t).delete().eq(col, value)
    if (error) throw error
  },
}
