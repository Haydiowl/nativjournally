import { getStorageScope } from '../storageScope'
import { getSyncRecord, markPending, registerRetryHandler, runTrackedSync, syncKey, syncStatusVersion, type SyncRecord } from './syncStatus'
import { enqueueOutbox, listOutbox, markOutboxAttempt, outboxKey, type OutboxOperation } from './outbox'
import { recordDiagnosticEvent } from './diagnosticEvents'
export { enqueueOutbox, listOutbox, markOutboxAttempt, outboxKey, type OutboxOperation }
import { pushPortfolio as rawPushPortfolio, deleteRemotePortfolio as rawDeletePortfolio, pullRemotePortfolios } from './portfolioSync'
import { pushTrade as rawPushTrade, deleteRemoteTrade as rawDeleteTrade, pullRemoteTrades } from './tradeSync'
import { pushJournalEntry as rawPushJournal, deleteRemoteJournalEntry as rawDeleteJournal, pullRemoteJournalEntries } from './journalSync'
import { pushGoal as rawPushGoal, deleteRemoteGoal as rawDeleteGoal, pullRemoteGoals,
  pushReminderList as rawPushReminderList, deleteRemoteReminderList as rawDeleteReminderList, pullRemoteReminderLists,
  pushReminderItem as rawPushReminderItem, deleteRemoteReminderItem as rawDeleteReminderItem, pullRemoteReminderItems,
  pushExperiment as rawPushExperiment, deleteRemoteExperiment as rawDeleteExperiment, pullRemoteExperiments,
  pushWeeklyReview as rawPushReview, deleteRemoteWeeklyReview as rawDeleteReview, pullRemoteWeeklyReviews,
  pushNotification as rawPushNotification, deleteRemoteNotification as rawDeleteNotification, pullRemoteNotifications,
  mergeBySourceLocalId } from './remainingEntitySync'
import { pushLocalUserSettings as rawPushSettings, pullRemoteUserSettings } from './userSettingsSync'

const okResult = (r: any) => r?.ok !== false

const DIAG_PREFIX = '[MONOVISE-TRADE-IMAGE-DIAG]'
const diag = (event: string, detail?: Record<string, unknown>) => {
  try {
    console.log(`${DIAG_PREFIX} ${event}`, JSON.stringify(detail ?? {}))
    recordDiagnosticEvent(event, detail ?? {})
  } catch {
    // ignore
  }
}

export const track = <T>(entity: string, sourceLocalId: string, operation: OutboxOperation, runner: () => Promise<T>, payload: any = {}): Promise<T> => {
  const scope = getStorageScope()
  // Never queue or retry operations under an anonymous scope; local save is already durable.
  if (scope.kind !== 'user') return Promise.resolve({ ok: false, action: 'skipped', error: 'no_user_scope' } as unknown as T)
  const key = syncKey(scope.userId, entity, sourceLocalId, operation)
  markPending(scope.userId, entity, sourceLocalId, operation)
  diag('outbox_mark_pending', { entity, sourceLocalId, operation })
  enqueueOutbox({ userId: scope.userId, entity, sourceLocalId, operation, payload })
  registerRetryHandler(key, () => {
    const current = getStorageScope()
    if (current.kind !== 'user' || current.userId !== scope.userId) return Promise.resolve({ ok: false, error: 'scope_changed' })
    return runner()
  })
  return runTrackedSync(runner, { userId: scope.userId, entity, sourceLocalId, operation, isSuccess: okResult }).then((res) => {
    if (res.ok) markOutboxAttempt(key, true)
    else markOutboxAttempt(key, false, res.error)
    diag('outbox_result', { entity, sourceLocalId, operation, ok: res.ok, error: res.ok ? null : res.error ?? null })
    if (res.ok) return res.value as T
    return { ok: false, status: 'failed', error: res.error } as T
  })
}

export const trackedSyncStatus = (entity: string, id: string, operation: OutboxOperation = 'push'): SyncRecord | undefined => {
  const scope = getStorageScope()
  if (scope.kind !== 'user') return undefined
  return getSyncRecord(`${scope.userId}:${entity}:${id}:${operation}`)
}
export const trackedSyncVersion = syncStatusVersion

export const pushPortfolio = (p: any, isDefault: boolean, expectedRef?: string) => track('portfolios', p?.id ?? 'unknown', 'push', () => rawPushPortfolio(p, isDefault, expectedRef as any), { portfolio: p, isDefault })
export const deleteRemotePortfolio = (id: string, expectedRef?: string) => track('portfolios', id, 'delete', () => rawDeletePortfolio(id, expectedRef as any), { id })
export const pullRemotePortfoliosTracked = pullRemotePortfolios
export const pushTrade = (t: any, expectedRef?: string) => track('trades', t?.id ?? 'unknown', 'push', () => rawPushTrade(t, expectedRef as any), { trade: t })
export const deleteRemoteTrade = (id: string, expectedRef?: string) => track('trades', id, 'delete', () => rawDeleteTrade(id, expectedRef as any), { id })
export const pullRemoteTradesTracked = pullRemoteTrades
export const pushJournalEntry = (j: any, expectedRef?: string) => track('journal', j?.id ?? 'unknown', 'push', () => rawPushJournal(j, expectedRef as any), { entry: j })
export const deleteRemoteJournalEntry = (id: string, expectedRef?: string) => track('journal', id, 'delete', () => rawDeleteJournal(id, expectedRef as any), { id })
export const pullRemoteJournalEntriesTracked = pullRemoteJournalEntries
export const pushGoal = (g: any) => track('goals', g?.id ?? 'unknown', 'push', () => rawPushGoal(g), { item: g })
export const deleteRemoteGoal = (id: string) => track('goals', id, 'delete', () => rawDeleteGoal(id), { id })
export const pullRemoteGoalsTracked = pullRemoteGoals
export const pushReminderList = (l: any) => track('reminder_lists', l?.id ?? 'unknown', 'push', () => rawPushReminderList(l), { item: l })
export const deleteRemoteReminderList = (id: string) => track('reminder_lists', id, 'delete', () => rawDeleteReminderList(id), { id })
export const pullRemoteReminderListsTracked = pullRemoteReminderLists
export const pushReminderItem = (i: any, listId: string) => track('reminder_items', i?.id ?? 'unknown', 'push', () => rawPushReminderItem(i, listId), { item: i, listId })
export const deleteRemoteReminderItem = (id: string) => track('reminder_items', id, 'delete', () => rawDeleteReminderItem(id), { id })
export const pullRemoteReminderItemsTracked = pullRemoteReminderItems
export const pushExperiment = (e: any) => track('experiments', e?.id ?? 'unknown', 'push', () => rawPushExperiment(e), { item: e })
export const deleteRemoteExperiment = (id: string) => track('experiments', id, 'delete', () => rawDeleteExperiment(id), { id })
export const pullRemoteExperimentsTracked = pullRemoteExperiments
export const pushWeeklyReview = (r: any) => track('weekly_reviews', r?.id ?? 'unknown', 'push', () => rawPushReview(r), { item: r })
export const deleteRemoteWeeklyReview = (id: string) => track('weekly_reviews', id, 'delete', () => rawDeleteReview(id), { id })
export const pullRemoteWeeklyReviewsTracked = pullRemoteWeeklyReviews
export const pushNotification = (n: any) => track('notifications', n?.id ?? 'unknown', 'push', () => rawPushNotification(n), { item: n })
export const deleteRemoteNotification = (id: string) => track('notifications', id, 'delete', () => rawDeleteNotification(id), { id })
export const pullRemoteNotificationsTracked = pullRemoteNotifications
export const pushLocalUserSettings = (s: any, expectedRef?: string, manualPresets?: any[]) => track('user_settings', 'current', 'push', () => rawPushSettings(s, expectedRef as any, manualPresets), { settings: s, presets: manualPresets })
export { mergeBySourceLocalId }

const replayers = new Map<string, (entry: any) => Promise<any>>()
export const registerOutboxReplayer = (entity: string, fn: (entry: any) => Promise<any>) => replayers.set(entity, fn)

/** Replay durable pending operations after reload/reconnection, strictly for the current user scope. */
export const replayOutboxForUser = async (userId: string): Promise<{ processed: number; failed: number }> => {
  let processed = 0; let failed = 0
  for (const entry of listOutbox(userId)) {
    const scope = getStorageScope()
    if (scope.kind !== 'user' || scope.userId !== userId) break
    if (entry.status === 'pending' && Date.now() < entry.nextAttemptAt) continue
    const p = entry.payload ?? {}
    let result: any
    try {
      const custom = replayers.get(entry.entity)
      if (custom) {
        result = await custom(entry)
        if (result?.ok !== false) { markOutboxAttempt(entry.key, true); processed += 1 }
        else { markOutboxAttempt(entry.key, false, result?.error ?? 'Replay failed'); failed += 1 }
        continue
      }
      switch (entry.entity) {
        case 'portfolios': result = entry.operation === 'delete' ? await rawDeletePortfolio(p.id ?? entry.sourceLocalId) : await rawPushPortfolio(p.portfolio, Boolean(p.isDefault)); break
        case 'trades': result = entry.operation === 'delete' ? await rawDeleteTrade(p.id ?? entry.sourceLocalId) : await rawPushTrade(p.trade); break
        case 'journal': result = entry.operation === 'delete' ? await rawDeleteJournal(p.id ?? entry.sourceLocalId) : await rawPushJournal(p.entry); break
        case 'goals': result = entry.operation === 'delete' ? await rawDeleteGoal(p.id ?? entry.sourceLocalId) : await rawPushGoal(p.item); break
        case 'reminder_lists': result = entry.operation === 'delete' ? await rawDeleteReminderList(p.id ?? entry.sourceLocalId) : await rawPushReminderList(p.item); break
        case 'reminder_items': result = entry.operation === 'delete' ? await rawDeleteReminderItem(p.id ?? entry.sourceLocalId) : await rawPushReminderItem(p.item, p.listId); break
        case 'experiments': result = entry.operation === 'delete' ? await rawDeleteExperiment(p.id ?? entry.sourceLocalId) : await rawPushExperiment(p.item); break
        case 'weekly_reviews': result = entry.operation === 'delete' ? await rawDeleteReview(p.id ?? entry.sourceLocalId) : await rawPushReview(p.item); break
        case 'notifications': result = entry.operation === 'delete' ? await rawDeleteNotification(p.id ?? entry.sourceLocalId) : await rawPushNotification(p.item); break
        case 'user_settings': result = await rawPushSettings(p.settings, undefined, p.presets); break
        default: continue
      }
    } catch (e: any) { result = { ok: false, error: e?.message ?? 'Replay failed' } }
    if (result?.ok !== false) { markOutboxAttempt(outboxKey(userId, entry.entity, entry.sourceLocalId, entry.operation), true); processed += 1 }
    else { markOutboxAttempt(outboxKey(userId, entry.entity, entry.sourceLocalId, entry.operation), false, result?.error ?? 'Replay failed'); failed += 1 }
  }
  return { processed, failed }
}
