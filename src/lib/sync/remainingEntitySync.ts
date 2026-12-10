import { getAuthSession, getSession } from '../session'
import { isEmailVerified } from '../auth/helpers'
import { assertStagingWriteTarget, STAGING_PROJECT_REF } from './guards'
import { getSupabaseClient } from '../supabase/client'

const sanitizeError = (err: unknown): string => { if (!err || typeof err !== 'object') return 'Unknown error'; const msg = typeof (err as any).message === 'string' ? (err as any).message : 'Unknown error'; return msg.replace(/bearer\s+[^\s]+/gi, 'Bearer [redacted]').slice(0, 240) }
const canWrite = () => { if (getSession() !== 'active') return false; const s = getAuthSession(); return !!s?.user?.id && isEmailVerified(s) }
const uid = () => getAuthSession()?.user?.id

async function upsert(table: string, payload: any, conflict = 'user_id,source_local_id') {
  assertStagingWriteTarget(STAGING_PROJECT_REF)
  if (!canWrite()) return { ok: false, action: 'skipped', error: 'unverified_or_no_session' }
  const supabase = getSupabaseClient() as any
  const { error } = await supabase.from(table).upsert(payload, { onConflict: conflict }).select('id').maybeSingle()
  if (error) return { ok: false, action: 'error', error: sanitizeError(error) }
  return { ok: true, action: 'pushed' }
}
async function del(table: string, sourceLocalId: string) {
  assertStagingWriteTarget(STAGING_PROJECT_REF)
  if (!canWrite()) return { ok: false, action: 'skipped', error: 'unverified_or_no_session' }
  const userId = uid(); if (!userId) return { ok: false, action: 'skipped', error: 'no_session' }
  const supabase = getSupabaseClient() as any
  const { error } = await supabase.from(table).delete().eq('user_id', userId).eq('source_local_id', sourceLocalId)
  if (error) return { ok: false, action: 'error', error: sanitizeError(error) }
  return { ok: true, action: 'deleted' }
}
async function pull(table: string) {
  assertStagingWriteTarget(STAGING_PROJECT_REF)
  const userId = uid(); if (getSession() !== 'active' || !userId) return { ok: false, rows: [], error: 'No active session' }
  const supabase = getSupabaseClient() as any
  const { data, error } = await supabase.from(table).select('*').eq('user_id', userId)
  if (error) return { ok: false, rows: [], error: sanitizeError(error) }
  return { ok: true, rows: data ?? [] }
}
async function remoteIdBySource(table: string, sourceLocalId: string): Promise<string | null> {
  const userId = uid(); if (!userId) return null
  const supabase = getSupabaseClient() as any
  const { data } = await supabase.from(table).select('id').eq('user_id', userId).eq('source_local_id', sourceLocalId).maybeSingle()
  return (data as any)?.id ?? null
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : null)
const jsonObj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})
const validDate = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const validTimestamp = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)

export const pushGoal = async (g: any) => upsert('goals', {
  user_id: uid(), title: text(g.title, 200) ?? 'Untitled goal',
  type: g.type === 'percent' ? 'percent' : 'fiat',
  target: Number(g.target) || 0,
  start_balance: Number(g.startBalance ?? 0),
  status: ['active','completed','archived'].includes(g.status) ? g.status : 'active',
  start_date: validDate(g.startDate), end_date: validDate(g.endDate), completed_at: validTimestamp(g.completedAt),
  source_local_id: g.id, updated_at: new Date().toISOString(),
})
export const deleteRemoteGoal = async (id: string) => del('goals', id)
export const pullRemoteGoals = async () => pull('goals')

export const pushReminderList = async (l: any) => upsert('reminder_lists', { user_id: uid(), name: text(l.name, 120) ?? 'List', source_local_id: l.id, updated_at: new Date().toISOString() })
export const deleteRemoteReminderList = async (id: string) => del('reminder_lists', id)
export const pullRemoteReminderLists = async () => pull('reminder_lists')

export const pushReminderItem = async (i: any, listLocalId: string) => {
  assertStagingWriteTarget(STAGING_PROJECT_REF)
  if (!canWrite()) return { ok: false, action: 'skipped', error: 'unverified_or_no_session' }
  const userId = uid(); if (!userId) return { ok: false, action: 'skipped', error: 'no_session' }
  const listId = await remoteIdBySource('reminder_lists', listLocalId)
  if (!listId) return { ok: false, action: 'error', error: 'Remote reminder list not found' }
  return upsert('reminder_items', {
    user_id: userId, list_id: listId,
    text: text(i.text ?? i.title, 500) ?? 'Item', done: Boolean(i.done),
    position: Math.max(0, Math.round(Number(i.position ?? i.sortOrder ?? 0))),
    source_local_id: i.id, updated_at: new Date().toISOString(),
  })
}
export const deleteRemoteReminderItem = async (id: string) => del('reminder_items', id)
export const pullRemoteReminderItems = async () => pull('reminder_items')

export const pushExperiment = async (e: any) => upsert('experiments', {
  user_id: uid(), name: text(e.name, 200) ?? 'Experiment',
  description: text(e.description, 20000) ?? text(e.hypothesis, 20000) ?? '',
  status: ['planned','active','paused','completed','abandoned'].includes(e.status) ? e.status : 'planned',
  portfolio_scope: text(e.portfolio, 120) ?? 'all',
  target_trades: e.targetTrades == null ? null : Math.max(0, Math.round(Number(e.targetTrades))),
  target_end_date: validDate(e.targetEndDate), end_date: validDate(e.endDate),
  completed_at: validTimestamp(e.completedAt),
  // Preserve the full local record in the existing jsonb baseline under a reserved key;
  // consumers read only named metric fields, so this is additive and non-destructive.
  baseline: { ...jsonObj(e.baseline), _client: {
    hypothesis: e.hypothesis ?? null, behaviorChange: e.behaviorChange ?? null,
    adherenceSignal: e.adherenceSignal ?? null, baselineFrom: e.baselineFrom ?? null, baselineTo: e.baselineTo ?? null,
    portfolio: e.portfolio ?? 'all', discoveryId: e.discoveryId ?? null,
    createdAt: e.createdAt ?? null, updatedAt: e.updatedAt ?? null,
    history: Array.isArray(e.history) ? e.history : [], evaluationNotes: e.evaluationNotes ?? '', conclusion: e.conclusion ?? '',
  } },
  history: Array.isArray(e.history) ? e.history.slice(-200) : [],
  evaluation_notes: text(e.evaluationNotes, 20000) ?? '', conclusion: text(e.conclusion, 20000) ?? '',
  source_local_id: e.id, updated_at: new Date().toISOString(),
})
export const deleteRemoteExperiment = async (id: string) => del('experiments', id)
export const pullRemoteExperiments = async () => pull('experiments')

export const pushWeeklyReview = async (r: any) => upsert('weekly_reviews', {
  user_id: uid(), week_start: validDate(r.weekStart ?? r.startDate),
  week_end: validDate(r.weekEnd ?? r.endDate ?? r.weekStart) ?? validDate(r.weekStart),
  snapshot: jsonObj(r.snapshot ?? r.payload ?? {}),
  notes: text(r.notes, 50000) ?? '',
  journal_entry_id: r.journalEntryId ? await remoteIdBySource('journal_entries', r.journalEntryId) : null,
  source_local_id: r.id, updated_at: new Date().toISOString(),
})
export const deleteRemoteWeeklyReview = async (id: string) => del('weekly_reviews', id)
export const pullRemoteWeeklyReviews = async () => pull('weekly_reviews')

export const pushNotification = async (n: any) => upsert('notifications', {
  user_id: uid(), title: text(n.title, 200) ?? 'Notification',
  description: text(n.description ?? n.body, 2000) ?? null,
  type: ['info','success','warning','error'].includes(n.type) ? n.type : 'info',
  read: Boolean(n.read),
  event_at: validTimestamp(n.timestamp ?? n.eventAt) ?? new Date().toISOString(),
  source_local_id: n.id, updated_at: new Date().toISOString(),
})
export const deleteRemoteNotification = async (id: string) => del('notifications', id)
export const pullRemoteNotifications = async () => pull('notifications')

export const mergeBySourceLocalId = <T extends { id: string }>(local: T[], remote: any[], mapRemote: (r: any, localItem?: T) => T): T[] => {
  const by = new Map(remote.filter(r => r.source_local_id).map(r => [r.source_local_id, r]))
  const merged = local.map(l => { const r = by.get(l.id); return r ? mapRemote(r, l) : l })
  const localIds = new Set(local.map(l => l.id))
  for (const r of remote) { if (r.source_local_id && !localIds.has(r.source_local_id)) merged.push(mapRemote(r)) }
  return merged
}
