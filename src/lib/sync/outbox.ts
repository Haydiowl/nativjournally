import { scopeKey } from '../storageScope'

export type OutboxOperation = 'push' | 'delete'
export interface OutboxEntry {
  key: string
  userId: string
  entity: string
  sourceLocalId: string
  operation: OutboxOperation
  payload: any
  attempts: number
  nextAttemptAt: number
  createdAt: string
  status: 'pending' | 'failed'
  lastError: string | null
}

const KEY = 'monovise:sync-outbox:v1'
const memory = new Map<string, OutboxEntry[]>()

const readAll = (): OutboxEntry[] => {
  const scope = { kind: 'user' as const, userId: 'current' }
  try {
    const raw = localStorage.getItem(scopeKey(KEY, scope))
    if (!raw) return memory.get(scopeKey(KEY, scope)) ?? []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((e: any) => e && typeof e.key === 'string') : []
  } catch { return memory.get(scopeKey(KEY, scope)) ?? [] }
}
const writeAll = (entries: OutboxEntry[]) => {
  const key = scopeKey(KEY, { kind: 'user' as const, userId: 'current' })
  memory.set(key, entries)
  try { localStorage.setItem(key, JSON.stringify(entries.slice(0, 1000))) } catch { /* memory fallback only */ }
}
const entryKey = (userId: string, entity: string, id: string, op: OutboxOperation) => `${userId}:${entity}:${id}:${op}`

/** One stable operation per record+action: re-queuing replaces payload instead of duplicating. */
export const enqueueOutbox = (input: Omit<OutboxEntry, 'key' | 'attempts' | 'nextAttemptAt' | 'createdAt' | 'status' | 'lastError'>) => {
  const key = entryKey(input.userId, input.entity, input.sourceLocalId, input.operation)
  const entries = readAll()
  const existing = entries.find((e) => e.key === key)
  if (existing) {
    existing.payload = input.payload
    existing.status = 'pending'
    existing.lastError = null
    existing.nextAttemptAt = 0
  } else {
    entries.push({ ...input, key, attempts: 0, nextAttemptAt: 0, createdAt: new Date().toISOString(), status: 'pending', lastError: null })
  }
  writeAll(entries)
  return key
}

export const listOutbox = (userId?: string): OutboxEntry[] => {
  const all = readAll()
  return userId ? all.filter((e) => e.userId === userId) : all
}

export const markOutboxAttempt = (key: string, ok: boolean, error?: string | null, baseMs = 500) => {
  const entries = readAll()
  const entry = entries.find((e) => e.key === key)
  if (!entry) return
  entry.attempts += 1
  if (ok) {
    entries.splice(entries.indexOf(entry), 1)
  } else {
    entry.status = 'failed'
    entry.lastError = (error ?? 'Unknown error').slice(0, 240)
    entry.nextAttemptAt = Date.now() + Math.min(60_000, baseMs * Math.pow(2, Math.min(entry.attempts, 6)))
  }
  writeAll(entries)
}

export const dropOutboxEntry = (key: string) => writeAll(readAll().filter((e) => e.key !== key))
export const clearOutboxForUser = (userId: string) => writeAll(readAll().filter((e) => e.userId !== userId))
export const outboxKey = entryKey
export const resetOutboxForTests = () => { memory.clear(); writeAll([]) }
