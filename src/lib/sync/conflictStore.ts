import { scopeKey } from '../storageScope'
import { markConflict } from './syncStatus'

export interface ConflictRecord {
  id: string
  userId: string
  entity: string
  sourceLocalId: string
  localUpdatedAt: string | null
  remoteUpdatedAt: string | null
  local: any
  remote: any
  createdAt: string
  status: 'open' | 'resolved'
  resolution?: 'local' | 'remote' | 'combine'
}

const CONFLICTS_KEY = 'monovise:sync-conflicts:v1'
const WATERMARK_KEY = 'monovise:sync-watermarks:v1'
const memory = new Map<string, string>()

const storageGet = (key: string): string | null => { try { return localStorage.getItem(key) } catch { return memory.get(key) ?? null } }
const storageSet = (key: string, value: string) => { memory.set(key, value); try { localStorage.setItem(key, value) } catch { /* memory fallback */ } }
const conflictsKey = (userId: string) => scopeKey(CONFLICTS_KEY, { kind: 'user', userId })
const watermarksKey = (userId: string) => scopeKey(WATERMARK_KEY, { kind: 'user', userId })

const parse = <T>(raw: string | null, fallback: T): T => { try { const v = JSON.parse(raw ?? ''); return v ?? fallback } catch { return fallback } }
const ts = (v: unknown) => { const n = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isNaN(n) ? 0 : n }
const watermarkKey = (entity: string, id: string) => `${entity}:${id}`

export const getConflicts = (userId: string): ConflictRecord[] => parse<ConflictRecord[]>(storageGet(conflictsKey(userId)), []).filter((c) => c.status === 'open')

/**
 * Conservative concurrency check: conflict only when BOTH sides changed since the last successful sync.
 * Returns false when remote can be safely merged, true when both versions must be preserved.
 */
export const checkSyncConflict = (userId: string, entity: string, id: string, localUpdatedAt: string | null | undefined, remoteUpdatedAt: string | null | undefined): boolean => {
  const key = watermarksKey(userId)
  const marks = parse<Record<string, { local: string | null; remote: string | null }>>(storageGet(key), {})
  const w = marks[watermarkKey(entity, id)]
  if (!w || !localUpdatedAt || !remoteUpdatedAt) {
    marks[watermarkKey(entity, id)] = { local: localUpdatedAt ?? null, remote: remoteUpdatedAt ?? null }
    storageSet(key, JSON.stringify(marks))
    return false
  }
  const localChanged = ts(localUpdatedAt) > ts(w.local)
  const remoteChanged = ts(remoteUpdatedAt) > ts(w.remote)
  if (localChanged && remoteChanged) return true
  marks[watermarkKey(entity, id)] = { local: localUpdatedAt ?? w.local, remote: remoteUpdatedAt ?? w.remote }
  storageSet(key, JSON.stringify(marks))
  return false
}

export const recordSyncWatermark = (userId: string, entity: string, id: string, localUpdatedAt: string | null, remoteUpdatedAt: string | null) => {
  const key = watermarksKey(userId)
  const marks = parse<Record<string, any>>(storageGet(key), {})
  marks[watermarkKey(entity, id)] = { local: localUpdatedAt, remote: remoteUpdatedAt }
  storageSet(key, JSON.stringify(marks))
}

export const recordConflict = (input: Omit<ConflictRecord, 'id' | 'createdAt' | 'status'>): ConflictRecord => {
  const existing = getConflicts(input.userId).find((c) => c.entity === input.entity && c.sourceLocalId === input.sourceLocalId)
  if (existing) return existing
  const record: ConflictRecord = { ...input, id: `conflict-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, createdAt: new Date().toISOString(), status: 'open' }
  const all = parse<ConflictRecord[]>(storageGet(conflictsKey(input.userId)), [])
  all.push(record)
  storageSet(conflictsKey(input.userId), JSON.stringify(all.slice(-200)))
  markConflict(input.userId, input.entity, input.sourceLocalId, 'Both local and remote versions changed')
  return record
}

export const resolveConflictRecord = (userId: string, id: string, resolution: 'local' | 'remote' | 'combine') => {
  const all = parse<ConflictRecord[]>(storageGet(conflictsKey(userId)), [])
  const rec = all.find((c) => c.id === id)
  if (!rec || rec.status !== 'open') return null
  rec.status = 'resolved'
  rec.resolution = resolution
  storageSet(conflictsKey(userId), JSON.stringify(all))
  return rec
}

export const clearConflictsForUser = (userId: string) => storageSet(conflictsKey(userId), '[]')

interface Resolvers { applyLocal?: () => void; applyRemote?: () => void; combine?: () => void }
const resolvers = new Map<string, Resolvers>()
export const registerConflictResolvers = (id: string, handlers: Resolvers) => resolvers.set(id, handlers)
export const getConflictResolvers = (id: string): Resolvers | undefined => resolvers.get(id)
export const resetConflictsForTests = () => { memory.clear(); resolvers.clear() }
