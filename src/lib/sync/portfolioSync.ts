import { getAuthSession, getSession } from '../session'
import { isEmailVerified } from '../auth/helpers'
import { assertStagingWriteTarget, STAGING_PROJECT_REF } from './guards'
import { getSupabaseClient } from '../supabase/client'

export interface LocalPortfolio {
  id: string
  name: string
  color: string
  createdAt: string
  startingBalance: number
  currency?: string
}

export interface RemotePortfolioRow {
  id: string
  user_id: string
  name: string
  color: string
  starting_balance: number | string
  currency: string
  is_default: boolean
  source_local_id: string | null
  created_at: string
  updated_at: string
}

export interface PortfolioSyncResult {
  ok: boolean
  action: 'pushed' | 'pulled' | 'deleted' | 'noop' | 'skipped' | 'error'
  error?: string
  remoteId?: string
}

const sanitizeError = (err: unknown): string => {
  if (!err || typeof err !== 'object') return 'Unknown error'
  const msg = typeof (err as any).message === 'string' ? (err as any).message : 'Unknown error'
  return msg.replace(/bearer\s+[^\s]+/gi, 'Bearer [redacted]').slice(0, 240)
}

const canWrite = (): boolean => {
  if (getSession() !== 'active') return false
  const session = getAuthSession()
  if (!session?.user?.id) return false
  return isEmailVerified(session)
}

const toRemotePortfolio = (p: LocalPortfolio, userId: string, isDefault: boolean) => ({
  user_id: userId,
  name: p.name,
  color: p.color,
  starting_balance: p.startingBalance,
  currency: (p.currency || 'USD').toUpperCase(),
  is_default: isDefault,
  source_local_id: p.id,
  updated_at: new Date().toISOString(),
})

export const pullRemotePortfolios = async (expectedRef = STAGING_PROJECT_REF): Promise<{ ok: boolean; rows: RemotePortfolioRow[]; error?: string }> => {
  try {
    assertStagingWriteTarget(expectedRef)
    const session = getAuthSession()
    if (getSession() !== 'active' || !session?.user?.id) return { ok: false, rows: [], error: 'No active session' }
    const supabase = getSupabaseClient() as any
    const { data, error } = await supabase
      .from('portfolios')
      .select('id,user_id,name,color,starting_balance,currency,is_default,source_local_id,created_at,updated_at')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: true })
    if (error) return { ok: false, rows: [], error: sanitizeError(error) }
    return { ok: true, rows: (data ?? []) as RemotePortfolioRow[] }
  } catch (e) {
    return { ok: false, rows: [], error: sanitizeError(e) }
  }
}

export const pushPortfolio = async (portfolio: LocalPortfolio, isDefault: boolean, expectedRef = STAGING_PROJECT_REF): Promise<PortfolioSyncResult> => {
  try {
    assertStagingWriteTarget(expectedRef)
    if (!canWrite()) return { ok: false, action: 'skipped', error: 'unverified_or_no_session' }
    const userId = getAuthSession()?.user?.id
    if (!userId) return { ok: false, action: 'skipped', error: 'no_session' }
    const supabase = getSupabaseClient() as any
    const payload = toRemotePortfolio(portfolio, userId, isDefault)
    const { data, error } = await supabase
      .from('portfolios')
      .upsert(payload, { onConflict: 'user_id,source_local_id' })
      .select('id,source_local_id')
      .maybeSingle()
    if (error) return { ok: false, action: 'error', error: sanitizeError(error) }
    return { ok: true, action: 'pushed', remoteId: (data as any)?.id }
  } catch (e) {
    return { ok: false, action: 'error', error: sanitizeError(e) }
  }
}

export const deleteRemotePortfolio = async (sourceLocalId: string, expectedRef = STAGING_PROJECT_REF): Promise<PortfolioSyncResult> => {
  try {
    assertStagingWriteTarget(expectedRef)
    if (!canWrite()) return { ok: false, action: 'skipped', error: 'unverified_or_no_session' }
    const userId = getAuthSession()?.user?.id
    if (!userId) return { ok: false, action: 'skipped', error: 'no_session' }
    const supabase = getSupabaseClient() as any
    const { error } = await supabase
      .from('portfolios')
      .delete()
      .eq('user_id', userId)
      .eq('source_local_id', sourceLocalId)
    if (error) return { ok: false, action: 'error', error: sanitizeError(error) }
    return { ok: true, action: 'deleted' }
  } catch (e) {
    return { ok: false, action: 'error', error: sanitizeError(e) }
  }
}

export const mergeRemotePortfoliosIntoLocal = <T extends LocalPortfolio>(local: T[], remote: RemotePortfolioRow[]): T[] => {
  const bySource = new Map<string, RemotePortfolioRow>()
  for (const r of remote) { if (r.source_local_id) bySource.set(r.source_local_id, r) }
  const merged: T[] = local.map(p => {
    const r = bySource.get(p.id)
    if (!r) return p
    return {
      ...p,
      name: r.name,
      color: r.color,
      startingBalance: Number(r.starting_balance) || p.startingBalance,
      currency: (r.currency || p.currency) as any,
      createdAt: p.createdAt || r.created_at,
    }
  })
  // Add remote-only portfolios that do not exist locally (by source_local_id)
  const localIds = new Set(local.map(p => p.id))
  for (const r of remote) {
    if (!r.source_local_id || localIds.has(r.source_local_id)) continue
    merged.push({
      id: r.source_local_id,
      name: r.name,
      color: r.color,
      createdAt: r.created_at,
      startingBalance: Number(r.starting_balance) || 100000,
      currency: (r.currency || 'USD') as any,
    } as unknown as T)
  }
  return merged
}
