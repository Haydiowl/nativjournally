import { getAuthSession, getSession } from '../session'
import { isEmailVerified } from '../auth/helpers'
import { assertStagingWriteTarget, STAGING_PROJECT_REF } from './guards'
import { getSupabaseClient } from '../supabase/client'

export interface LocalJournalEntry {
  id: string
  section: 'pre-trade' | 'post-trade'
  title: string
  content: string
  date: string
  tradeId?: string
  tags: string[]
  createdAt: string
  updatedAt: string
  migratedFromTrade?: boolean
  templateId?: string
  [k: string]: unknown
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

async function resolveTradeRemoteId(userId: string, sourceLocalId: string | undefined): Promise<string | null> {
  if (!sourceLocalId) return null
  const supabase = getSupabaseClient() as any
  const { data } = await supabase.from('trades').select('id').eq('user_id', userId).eq('source_local_id', sourceLocalId).maybeSingle()
  return (data as any)?.id ?? null
}

export const pushJournalEntry = async (entry: LocalJournalEntry, expectedRef = STAGING_PROJECT_REF) => {
  try {
    assertStagingWriteTarget(expectedRef)
    if (!canWrite()) return { ok: false, action: 'skipped', error: 'unverified_or_no_session' }
    const userId = getAuthSession()?.user?.id
    if (!userId) return { ok: false, action: 'skipped', error: 'no_session' }
    const supabase = getSupabaseClient() as any
    const tradeId = await resolveTradeRemoteId(userId, entry.tradeId)
    const payload = {
      user_id: userId,
      trade_id: tradeId,
      section: entry.section,
      title: entry.title,
      content: entry.content ?? '',
      entry_date: entry.date,
      tags: Array.isArray(entry.tags) ? entry.tags : [],
      template_id: entry.templateId ?? null,
      migrated_from_trade: Boolean(entry.migratedFromTrade),
      source_local_id: entry.id,
      updated_at: new Date().toISOString(),
    }
    const { data, error } = await supabase.from('journal_entries').upsert(payload, { onConflict: 'user_id,source_local_id' }).select('id,source_local_id').maybeSingle()
    if (error) return { ok: false, action: 'error', error: sanitizeError(error) }
    return { ok: true, action: 'pushed', remoteId: (data as any)?.id }
  } catch (e) { return { ok: false, action: 'error', error: sanitizeError(e) } }
}

export const deleteRemoteJournalEntry = async (sourceLocalId: string, expectedRef = STAGING_PROJECT_REF) => {
  try {
    assertStagingWriteTarget(expectedRef)
    if (!canWrite()) return { ok: false, action: 'skipped', error: 'unverified_or_no_session' }
    const userId = getAuthSession()?.user?.id
    if (!userId) return { ok: false, action: 'skipped', error: 'no_session' }
    const supabase = getSupabaseClient() as any
    const { error } = await supabase.from('journal_entries').delete().eq('user_id', userId).eq('source_local_id', sourceLocalId)
    if (error) return { ok: false, action: 'error', error: sanitizeError(error) }
    return { ok: true, action: 'deleted' }
  } catch (e) { return { ok: false, action: 'error', error: sanitizeError(e) } }
}

export const pullRemoteJournalEntries = async (expectedRef = STAGING_PROJECT_REF) => {
  try {
    assertStagingWriteTarget(expectedRef)
    const session = getAuthSession()
    if (getSession() !== 'active' || !session?.user?.id) return { ok: false, rows: [], error: 'No active session' }
    const supabase = getSupabaseClient() as any
    const { data, error } = await supabase.from('journal_entries').select('*').eq('user_id', session.user.id).order('entry_date', { ascending: false })
    if (error) return { ok: false, rows: [], error: sanitizeError(error) }
    return { ok: true, rows: (data ?? []) as any[] }
  } catch (e) { return { ok: false, rows: [], error: sanitizeError(e) } }
}

export const mergeRemoteJournalEntriesIntoLocal = <T extends LocalJournalEntry>(local: T[], remote: any[]): T[] => {
  const bySource = new Map<string, any>()
  for (const r of remote) { if (r.source_local_id) bySource.set(r.source_local_id, r) }
  const merged = local.map(e => {
    const r = bySource.get(e.id)
    if (!r) return e
    return { ...e, section: r.section ?? e.section, title: r.title ?? e.title, content: r.content ?? e.content, date: r.entry_date ?? e.date, tags: Array.isArray(r.tags) ? r.tags : e.tags, templateId: r.template_id ?? e.templateId, migratedFromTrade: Boolean(r.migrated_from_trade) }
  })
  const localIds = new Set(local.map(e => e.id))
  for (const r of remote) {
    if (!r.source_local_id || localIds.has(r.source_local_id)) continue
    merged.push({ id: r.source_local_id, section: r.section, title: r.title, content: r.content ?? '', date: r.entry_date, tags: Array.isArray(r.tags) ? r.tags : [], createdAt: r.created_at, updatedAt: r.updated_at, migratedFromTrade: Boolean(r.migrated_from_trade), templateId: r.template_id ?? undefined } as unknown as T)
  }
  return merged
}
