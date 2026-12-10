import { withRetry } from './retry'

export type SyncState = 'idle' | 'pending' | 'syncing' | 'synced' | 'failed' | 'conflict'

export interface SyncRecord {
  key: string
  userId: string
  entity: string
  sourceLocalId: string
  operation: 'push' | 'delete'
  status: SyncState
  attempts: number
  lastError: string | null
  retryable: boolean
  updatedAt: string
}

type Listener = () => void

const records = new Map<string, SyncRecord>()
const listeners = new Set<Listener>()
let version = 0

const emit = () => { version += 1; listeners.forEach((l) => l()) }
export const syncStatusVersion = () => version
export const subscribeSyncStatus = (listener: Listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }

export const syncKey = (userId: string, entity: string, sourceLocalId: string, operation: 'push' | 'delete' = 'push') => `${userId}:${entity}:${sourceLocalId}:${operation}`

export const getSyncRecord = (key: string): SyncRecord | undefined => records.get(key)
export const getSyncSnapshot = (): Record<string, SyncRecord> => {
  // Keep the status surface small: stale successes are removed, failures/conflicts are retained for action.
  const cutoff = Date.now() - 5 * 60 * 1000
  return Object.fromEntries(Array.from(records).filter(([, r]) => r.status !== 'synced' || Date.parse(r.updatedAt) > cutoff))
}
export const getSyncRecordsForUser = (userId: string): SyncRecord[] => Array.from(records.values()).filter((r) => r.userId === userId)

export const clearSyncRecordsForUser = (userId: string) => {
  let changed = false
  for (const [key, rec] of records) if (rec.userId === userId) { records.delete(key); retryHandlers.delete(key); changed = true }
  if (changed) emit()
}

/** Called on account switch/sign-out: statuses and retry handlers belonging to other users must not survive. */
export const clearSyncRecordsExceptUser = (userId: string | null) => {
  let changed = false
  for (const [key, rec] of records) if (userId === null || rec.userId !== userId) { records.delete(key); retryHandlers.delete(key); changed = true }
  if (changed) emit()
}

const sanitize = (err: unknown): string => {
  const msg = err instanceof Error ? err.message : (typeof err === 'string' ? err : 'Unknown error')
  return msg.replace(/bearer\s+\S+/gi, 'Bearer [redacted]').slice(0, 240)
}

/** Permanent errors must not be retried; recoverable errors are retried with bounded backoff. */
export const isRetryableError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false
  const e = err as any
  const code = String(e.code ?? e.status ?? '')
  const msg = String(e.message ?? '').toLowerCase()
  if (code === '401' || code === '403' || msg.includes('invalid payload') || msg.includes('permission denied') || msg.includes('unverified')) return false
  if (code.startsWith('4') && code !== '408' && code !== '429') return false
  return true // network / timeout / 5xx / 429 / unknown remote failures are recoverable
}

export const setSyncStatus = (input: Omit<SyncRecord, 'updatedAt'>) => {
  records.set(input.key, { ...input, updatedAt: new Date().toISOString() })
  emit()
}

interface TrackOptions {
  userId: string
  entity: string
  sourceLocalId: string
  operation?: 'push' | 'delete'
  attempts?: number
  baseMs?: number
  onSuccess?: (result: any) => void
  /** Sync helpers return `{ ok: false, error }` instead of throwing; detect that here. */
  isSuccess?: (result: any) => boolean
}

/**
 * Runs a guarded remote operation while recording observable sync state.
 * Never throws: a remote failure is surfaced in status only, so the successful local save is never lost.
 */
export const runTrackedSync = async <T>(runner: () => Promise<T>, opts: TrackOptions): Promise<{ ok: boolean; status: SyncState; value?: T; error?: string }> => {
  const key = syncKey(opts.userId, opts.entity, opts.sourceLocalId, opts.operation ?? 'push')
  const retryable = true
  setSyncStatus({ key, userId: opts.userId, entity: opts.entity, sourceLocalId: opts.sourceLocalId, operation: opts.operation ?? 'push', status: 'syncing', attempts: 0, lastError: null, retryable })
  let attempts = 0
  const execute = async () => {
    attempts += 1
    setSyncStatus({ key, userId: opts.userId, entity: opts.entity, sourceLocalId: opts.sourceLocalId, operation: opts.operation ?? 'push', status: 'syncing', attempts, lastError: null, retryable })
    const value = await runner()
    if (opts.isSuccess && !opts.isSuccess(value)) {
      const e: any = new Error(typeof (value as any)?.error === 'string' ? (value as any).error : 'Remote operation failed')
      e.code = (value as any)?.code
      throw e
    }
    return value
  }
  try {
    const value = await withRetry(execute, {
      attempts: opts.attempts ?? 2,
      baseMs: opts.baseMs ?? 200,
      // Only retry recoverable failures; permanent failures fail immediately.
      shouldRetry: (e) => isRetryableError(e),
    })
    setSyncStatus({ key, userId: opts.userId, entity: opts.entity, sourceLocalId: opts.sourceLocalId, operation: opts.operation ?? 'push', status: 'synced', attempts, lastError: null, retryable: false })
    opts.onSuccess?.(value)
    return { ok: true, status: 'synced', value }
  } catch (e) {
    const retryable = isRetryableError(e)
    setSyncStatus({ key, userId: opts.userId, entity: opts.entity, sourceLocalId: opts.sourceLocalId, operation: opts.operation ?? 'push', status: 'failed', attempts, lastError: sanitize(e), retryable })
    return { ok: false, status: 'failed', error: sanitize(e) }
  }
}

export const markPending = (userId: string, entity: string, sourceLocalId: string, operation: 'push' | 'delete' = 'push') => {
  setSyncStatus({ key: syncKey(userId, entity, sourceLocalId, operation), userId, entity, sourceLocalId, operation, status: 'pending', attempts: 0, lastError: null, retryable: true })
}

export const markConflict = (userId: string, entity: string, sourceLocalId: string, detail: string) => {
  setSyncStatus({ key: syncKey(userId, entity, sourceLocalId, 'push'), userId, entity, sourceLocalId, operation: 'push', status: 'conflict', attempts: 0, lastError: detail.slice(0, 240), retryable: false })
}

export const markResolved = (userId: string, entity: string, sourceLocalId: string) => {
  setSyncStatus({ key: syncKey(userId, entity, sourceLocalId, 'push'), userId, entity, sourceLocalId, operation: 'push', status: 'synced', attempts: 0, lastError: null, retryable: false })
}

// Manual retry registry: handlers are bound to the user scope at execution time.
const retryHandlers = new Map<string, () => Promise<any>>()
export const registerRetryHandler = (key: string, handler: () => Promise<any>) => { retryHandlers.set(key, handler) }
export const hasRetryHandler = (key: string) => retryHandlers.has(key)
export const retrySyncOperation = async (key: string): Promise<boolean> => {
  const rec = records.get(key)
  const handler = retryHandlers.get(key)
  if (!rec || !handler) return false
  if (rec.status !== 'failed' || !rec.retryable) return false
  const result = await runTrackedSync(handler, { userId: rec.userId, entity: rec.entity, sourceLocalId: rec.sourceLocalId, operation: rec.operation, isSuccess: (v: any) => v?.ok !== false })
  return result.ok
}
export const clearRetryHandlersForUser = (userId: string) => {
  for (const [key, rec] of records) if (rec.userId === userId) retryHandlers.delete(key)
}

export const resetSyncStatusForTests = () => { records.clear(); retryHandlers.clear(); listeners.clear(); version = 0; emit() }
