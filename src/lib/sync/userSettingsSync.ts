import { getAuthSession, getSession } from '../session'
import { isEmailVerified } from '../auth/helpers'
import { assertStagingWriteTarget, STAGING_PROJECT_REF } from './guards'
import { getSupabaseClient } from '../supabase/client'

export interface LocalAppSettings {
  weekStartsOn: 0 | 1
  defaultPortfolio: string
  pageSize: number
  notifyTrades: boolean
  notifyAlerts: boolean
}

/** Only user-created presets belong here; system presets are local constants and never synchronized. */
export interface RemoteManualPreset {
  id: string
  name: string
  values: Record<string, string>
}

export interface RemoteUserSettingsRow {
  user_id: string
  week_starts_on: number
  default_portfolio_id: string | null
  page_size: number
  notify_trades: boolean
  notify_alerts: boolean
  calc_currency: string | null
  theme: string | null
  manual_presets: unknown
  preferences: Record<string, unknown>
  created_at?: string
  updated_at?: string
}

export interface UserSettingsSyncResult {
  ok: boolean
  action: 'pulled' | 'pushed' | 'noop' | 'skipped' | 'error'
  reason?: string
  remoteUpdatedAt?: string | null
  error?: string
}

export interface UserSettingsPullResult {
  ok: boolean
  row: RemoteUserSettingsRow | null
  error?: string
}

const sanitizeError = (err: unknown): string => {
  if (!err || typeof err !== 'object') return 'Unknown error'
  const msg = typeof (err as any).message === 'string' ? (err as any).message : 'Unknown error'
  return msg.replace(/bearer\s+[^\s]+/gi, 'Bearer [redacted]').slice(0, 240)
}

export const canWriteRemoteSettings = (): boolean => {
  if (getSession() !== 'active') return false
  const session = getAuthSession()
  if (!session?.user?.id) return false
  return isEmailVerified(session)
}

export const mapLocalToRemoteSettings = (local: LocalAppSettings): Pick<RemoteUserSettingsRow, 'week_starts_on' | 'page_size' | 'notify_trades' | 'notify_alerts'> => ({
  week_starts_on: local.weekStartsOn === 0 ? 0 : 1,
  page_size: Math.min(200, Math.max(5, Math.round(local.pageSize || 10))),
  notify_trades: Boolean(local.notifyTrades),
  notify_alerts: Boolean(local.notifyAlerts),
})

export const sanitizeManualPresets = (value: unknown): RemoteManualPreset[] => {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const out: RemoteManualPreset[] = []
  for (const p of value) {
    if (!p || typeof p !== 'object') continue
    const id = typeof (p as any).id === 'string' ? (p as any).id.slice(0, 128) : ''
    const name = typeof (p as any).name === 'string' ? (p as any).name.slice(0, 120) : ''
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    const values: Record<string, string> = {}
    if ((p as any).values && typeof (p as any).values === 'object') {
      for (const [k, v] of Object.entries((p as any).values)) if (typeof v === 'string') values[k.slice(0, 80)] = v.slice(0, 2000)
    }
    out.push({ id, name, values })
  }
  return out.slice(0, 200)
}

/** Merge presets by stable id: never duplicate, never invent system presets. */
export const mergeManualPresets = (local: RemoteManualPreset[], remote: RemoteManualPreset[]): RemoteManualPreset[] => {
  const byId = new Map(local.map((p) => [p.id, p]))
  for (const p of sanitizeManualPresets(remote)) byId.set(p.id, p)
  return Array.from(byId.values())
}

export const mergeRemoteIntoLocalSettings = (local: LocalAppSettings, remote: RemoteUserSettingsRow | null, portfolioNameById?: { id: string; name: string }[]): LocalAppSettings => {
  if (!remote) return local
  const mapped = portfolioNameById?.find((p) => p.id === remote.default_portfolio_id)
  return {
    ...local,
    weekStartsOn: remote.week_starts_on === 0 ? 0 : 1,
    pageSize: Math.min(200, Math.max(5, Math.round(remote.page_size || local.pageSize || 10))),
    notifyTrades: typeof remote.notify_trades === 'boolean' ? remote.notify_trades : local.notifyTrades,
    notifyAlerts: typeof remote.notify_alerts === 'boolean' ? remote.notify_alerts : local.notifyAlerts,
    // Default portfolio is a stable remote UUID mapped back to the local name; keep local name if unmapped.
    defaultPortfolio: mapped?.name ?? local.defaultPortfolio,
  }
}

export const pullRemoteUserSettings = async (expectedRef = STAGING_PROJECT_REF): Promise<UserSettingsPullResult> => {
  try {
    assertStagingWriteTarget(expectedRef)
    const session = getAuthSession()
    if (getSession() !== 'active' || !session?.user?.id) return { ok: false, row: null, error: 'No active session' }
    const supabase = getSupabaseClient() as any
    const { data, error } = await supabase
      .from('user_settings')
      .select('user_id,week_starts_on,default_portfolio_id,page_size,notify_trades,notify_alerts,calc_currency,theme,manual_presets,preferences,created_at,updated_at')
      .eq('user_id', session.user.id)
      .maybeSingle()
    if (error) return { ok: false, row: null, error: sanitizeError(error) }
    return { ok: true, row: (data as RemoteUserSettingsRow | null) ?? null }
  } catch (e) {
    return { ok: false, row: null, error: sanitizeError(e) }
  }
}

/** Resolve the local default portfolio to a stable remote UUID (never by name alone as identity). */
export const resolveDefaultPortfolioRemoteId = async (userId: string, localName: string, expectedRef = STAGING_PROJECT_REF): Promise<{ id: string | null; name: string | null }> => {
  try {
    assertStagingWriteTarget(expectedRef)
    const supabase = getSupabaseClient() as any
    const bySource = await supabase.from('portfolios').select('id,name').eq('user_id', userId).eq('source_local_id', 'default').maybeSingle()
    if (bySource.data?.id && (!localName || bySource.data.name === localName)) return { id: bySource.data.id, name: bySource.data.name ?? null }
    if (localName) {
      const byName = await supabase.from('portfolios').select('id,name').eq('user_id', userId).eq('name', localName).maybeSingle()
      if (byName.data?.id) return { id: byName.data.id, name: byName.data.name ?? null }
    }
  } catch { /* Mapping is best-effort; never fail the local save. */ }
  return { id: null, name: null }
}

export const pushLocalUserSettings = async (local: LocalAppSettings, expectedRef = STAGING_PROJECT_REF, manualPresets?: RemoteManualPreset[]): Promise<UserSettingsSyncResult> => {
  try {
    assertStagingWriteTarget(expectedRef)
    if (!canWriteRemoteSettings()) return { ok: false, action: 'skipped', reason: 'unverified_or_no_session' }
    const session = getAuthSession()
    const userId = session?.user?.id
    if (!userId) return { ok: false, action: 'skipped', reason: 'no_session' }
    const mapped = await resolveDefaultPortfolioRemoteId(userId, local.defaultPortfolio, expectedRef)
    const payload: Record<string, unknown> = {
      ...mapLocalToRemoteSettings(local),
      // calc_currency/theme are separate preference stores; only write them when explicitly provided.
      updated_at: new Date().toISOString(),
    }
    // Stable UUID mapping; omit when unresolved so an existing remote mapping is never erased.
    if (mapped.id) payload.default_portfolio_id = mapped.id
    if (manualPresets !== undefined) payload.manual_presets = sanitizeManualPresets(manualPresets)
    const supabase = getSupabaseClient() as any
    // user_settings row is created by auth trigger; use update (RLS allows update_own).
    const { data, error } = await supabase
      .from('user_settings')
      .update(payload)
      .eq('user_id', userId)
      .select('user_id,updated_at')
      .maybeSingle()
    if (error) return { ok: false, action: 'error', error: sanitizeError(error) }
    if (!data) return { ok: false, action: 'error', error: 'User settings row not found or not updated.' }
    return { ok: true, action: 'pushed', remoteUpdatedAt: (data as any)?.updated_at ?? null }
  } catch (e) {
    return { ok: false, action: 'error', error: sanitizeError(e) }
  }
}

/**
 * Conservative sync: pull remote settings and merge safe fields into local.
 * Does not delete local data. Does not overwrite local defaultPortfolio name mapping.
 */
export const syncUserSettingsFromRemote = async (
  local: LocalAppSettings,
  expectedRef = STAGING_PROJECT_REF,
  localPresets: RemoteManualPreset[] = [],
): Promise<{ ok: boolean; settings: LocalAppSettings; presets: RemoteManualPreset[]; action: UserSettingsSyncResult['action']; remoteUpdatedAt?: string | null; error?: string }> => {
  const empty: RemoteManualPreset[] = sanitizeManualPresets(localPresets)
  const fail = (error?: string) => ({ ok: false as const, settings: local, presets: empty, action: 'error' as const, error })
  const pulled = await pullRemoteUserSettings(expectedRef)
  if (!pulled.ok) return fail(pulled.error)
  if (!pulled.row) return { ok: true, settings: local, presets: empty, action: 'noop', remoteUpdatedAt: null }
  let portfolioNames: { id: string; name: string }[] = []
  if (pulled.row.default_portfolio_id) {
    try {
      const supabase = getSupabaseClient() as any
      const { data } = await supabase.from('portfolios').select('id,name').eq('user_id', pulled.row.user_id).eq('id', pulled.row.default_portfolio_id).maybeSingle()
      if (data?.id) portfolioNames = [{ id: data.id, name: data.name }]
    } catch { /* Keep local default portfolio name. */ }
  }
  return {
    ok: true,
    settings: mergeRemoteIntoLocalSettings(local, pulled.row, portfolioNames),
    presets: mergeManualPresets(empty, sanitizeManualPresets((pulled.row as any).manual_presets)),
    action: 'pulled',
    remoteUpdatedAt: pulled.row.updated_at ?? null,
  }
}
