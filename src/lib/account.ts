import { supabase } from './db'

export type Role = 'cliente' | 'admin'
export type Status = 'teste' | 'ativo' | 'bloqueado'

export interface Profile {
  id: string
  email: string | null
  name: string | null
  avatar_url?: string | null
  provider?: string | null
  role: Role
  status: Status
  trial_ends: string | null
  created_at: string
  last_sign_in_at?: string | null
}

export const STATUS_LABEL: Record<Status, string> = { teste: 'Em teste', ativo: 'Ativo', bloqueado: 'Bloqueado' }

export async function loadProfile(): Promise<Profile | null> {
  if (!supabase) return null
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) return null
  const { data, error } = await supabase.from('profiles').select('*').eq('id', u.user.id).maybeSingle()
  if (error) throw error
  return data as Profile | null
}

/** Mesma regra da função has_access() do banco */
export function hasAccess(p: Profile | null, today = new Date().toISOString().slice(0, 10)) {
  if (!p) return false
  if (p.role === 'admin' || p.status === 'ativo') return true
  return p.status === 'teste' && !!p.trial_ends && p.trial_ends >= today
}

export function trialDaysLeft(p: Profile | null) {
  if (!p || p.status !== 'teste' || !p.trial_ends) return null
  const ms = new Date(p.trial_ends + 'T23:59:59').getTime() - Date.now()
  return Math.max(0, Math.ceil(ms / 86400000))
}

export async function listClients(): Promise<Profile[]> {
  const { data, error } = await supabase!.rpc('admin_list_users')
  if (error) throw error
  return data as Profile[]
}

export async function updateClient(id: string, patch: Partial<Pick<Profile, 'status' | 'trial_ends' | 'role' | 'name'>>) {
  const { error } = await supabase!.from('profiles').update(patch).eq('id', id)
  if (error) throw error
}
