/**
 * Trade screenshot/image storage (Day 4A Phase 7B).
 *
 * Durable, user-scoped IndexedDB storage for trade images. Binary image data
 * lives here; trade records persist only stable image references (IDs/metadata).
 *
 * Isolation:
 * - Anonymous legacy context uses base DB name `nativjournal-trade-media`.
 * - Authenticated contexts use `nativjournal-trade-media::u:<userId>`.
 * - No automatic migration/claiming of anonymous images into authenticated accounts.
 */

import { getStorageScope, scopeDbName, type StorageScope } from './storageScope'
import { validateImageFile } from './imageValidation'
import { notifyImagesDeleted } from './sync/imageDeletionHooks'
import { recordDiagnosticEvent } from './sync/diagnosticEvents'

export interface TradeImageRef {
  id: string
  name: string
  mime: string
  size: number
}

export interface TradeImageRecord extends TradeImageRef {
  userScope: string
  tradeId: string
  checksum: string
  createdAt: string
  dataUrl: string
}

export interface TradeImageInventoryRecord {
  id: string
  tradeId: string
  name: string
  mime: string
  size: number
  checksum: string
  createdAt: string
  hasDataUrl: boolean
  scopeDbName: string
}

export interface TradeImageScanOptions {
  signal?: AbortSignal
  maxRecords?: number
}

const DB_BASE_NAME = 'nativjournal-trade-media'
const DB_VERSION = 1
const STORE = 'trade-images'

type DbState = { dbPromise: Promise<IDBDatabase | null> | null; memoryOnly: boolean }
const dbStates = new Map<string, DbState>()
const memory = new Map<string, TradeImageRecord>()
const memKey = (dbName: string, id: string) => `${dbName}::${id}`

let testScopeOverride: StorageScope | null = null
const resolvedScope = (): StorageScope => testScopeOverride ?? getStorageScope()
const currentDbName = (): string => scopeDbName(DB_BASE_NAME, resolvedScope())
const currentScopeId = (): string => {
  const scope = resolvedScope()
  return scope.kind === 'user' ? `u:${scope.userId}` : 'anonymous'
}

const getDbState = (dbName: string): DbState => {
  let state = dbStates.get(dbName)
  if (!state) {
    state = { dbPromise: null, memoryOnly: false }
    dbStates.set(dbName, state)
  }
  return state
}

const openDb = (dbName: string): Promise<IDBDatabase | null> => {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  const state = getDbState(dbName)
  if (!state.dbPromise) {
    state.dbPromise = new Promise(resolve => {
      let req: IDBOpenDBRequest
      try {
        req = indexedDB.open(dbName, DB_VERSION)
      } catch {
        state.memoryOnly = true
        resolve(null)
        return
      }
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' })
          store.createIndex('tradeId', 'tradeId', { unique: false })
        } else {
          const store = req.transaction?.objectStore(STORE)
          if (store && !store.indexNames.contains('tradeId')) store.createIndex('tradeId', 'tradeId', { unique: false })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => { state.memoryOnly = true; resolve(null) }
      req.onblocked = () => { state.memoryOnly = true; resolve(null) }
    })
  }
  return state.dbPromise
}

const tx = async <T,>(dbName: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> => {
  const state = getDbState(dbName)
  const db = await openDb(dbName)
  if (!db) return null
  return new Promise(resolve => {
    try {
      const t = db.transaction(STORE, mode)
      const req = run(t.objectStore(STORE))
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      state.memoryOnly = true
      resolve(null)
    }
  })
}

const txAll = async <T,>(dbName: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | null> => tx(dbName, mode, run as any)

export const isTradeImageStorageAvailable = (): boolean => !getDbState(currentDbName()).memoryOnly

export const newTradeImageId = (): string =>
  `timg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

const toHex = (buf: ArrayBuffer): string =>
  Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')

const fallbackChecksum = (input: string): string => {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return `fnv1a-${(h >>> 0).toString(16).padStart(8, '0')}-${input.length.toString(16)}`
}

export const checksumString = async (input: string): Promise<string> => {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
      return toHex(digest)
    }
  } catch { /* fallback */ }
  return fallbackChecksum(input)
}

export const estimateDataUrlBytes = (dataUrl: string): number => {
  const m = /^data:([^;,]+)?(?:;base64)?,(.*)$/s.exec(dataUrl)
  if (!m) return new Blob([dataUrl]).size
  const b64 = m[2] ?? ''
  if (/;base64/i.test(dataUrl.slice(0, dataUrl.indexOf(',') + 1))) {
    const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0
    return Math.max(0, Math.floor((b64.length * 3) / 4) - pad)
  }
  try { return decodeURIComponent(b64).length } catch { return b64.length }
}

export const fileToDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    try { validateImageFile(file) } catch (e) { reject(e); return }
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('That image could not be read.'))
    reader.readAsDataURL(file)
  })

export const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('That image could not be read.'))
    reader.readAsDataURL(blob)
  })

const normalizeRecord = (input: Partial<TradeImageRecord> & { id: string; tradeId: string; dataUrl: string }): TradeImageRecord => ({
  id: input.id,
  userScope: input.userScope || currentScopeId(),
  tradeId: input.tradeId,
  name: input.name || 'image',
  mime: input.mime || 'application/octet-stream',
  size: typeof input.size === 'number' && Number.isFinite(input.size) ? input.size : estimateDataUrlBytes(input.dataUrl),
  checksum: input.checksum || '',
  createdAt: input.createdAt || new Date().toISOString(),
  dataUrl: input.dataUrl,
})

export const putTradeImageRecord = async (record: Partial<TradeImageRecord> & { id: string; tradeId: string; dataUrl: string }): Promise<TradeImageRef> => {
  const dbName = currentDbName()
  const normalized = normalizeRecord(record)
  if (!normalized.checksum) normalized.checksum = await checksumString(normalized.dataUrl)
  const stored = await tx(dbName, 'readwrite', s => s.put(normalized))
  if (!stored) memory.set(memKey(dbName, normalized.id), normalized)
  console.log('[MONOVISE-TRADE-IMAGE-DIAG] putTradeImageRecord', JSON.stringify({ imageId: normalized.id, tradeId: normalized.tradeId, dbName, stored, scopeKind: currentScopeId() }))
  recordDiagnosticEvent('putTradeImageRecord', { imageId: normalized.id, tradeId: normalized.tradeId, dbName, stored, scopeKind: currentScopeId() })
  return { id: normalized.id, name: normalized.name, mime: normalized.mime, size: normalized.size }
}

export const putTradeImageFile = async (file: File, tradeId: string): Promise<TradeImageRef> => {
  const dataUrl = await fileToDataUrl(file)
  return putTradeImageRecord({
    id: newTradeImageId(),
    tradeId,
    name: file.name || 'image',
    mime: file.type || 'image/png',
    size: file.size,
    dataUrl,
    createdAt: new Date().toISOString(),
  })
}

export const putTradeImageDataUrl = async (dataUrl: string, opts: { tradeId: string; name?: string; mime?: string; size?: number; id?: string; createdAt?: string }): Promise<TradeImageRef> => {
  const mime = opts.mime || /^data:([^;,]+)/.exec(dataUrl)?.[1] || 'image/png'
  return putTradeImageRecord({
    id: opts.id || newTradeImageId(),
    tradeId: opts.tradeId,
    name: opts.name || 'image',
    mime,
    size: typeof opts.size === 'number' ? opts.size : estimateDataUrlBytes(dataUrl),
    dataUrl,
    createdAt: opts.createdAt || new Date().toISOString(),
  })
}

export const getTradeImage = async (id: string): Promise<TradeImageRef | null> => {
  const dbName = currentDbName()
  const found = (await tx<TradeImageRecord>(dbName, 'readonly', s => s.get(id))) ?? memory.get(memKey(dbName, id)) ?? null
  if (!found) return null
  return { id: found.id, name: found.name, mime: found.mime, size: found.size }
}

export const getTradeImageDataUrl = async (id: string): Promise<string | null> => {
  const dbName = currentDbName()
  const found = (await tx<TradeImageRecord>(dbName, 'readonly', s => s.get(id))) ?? memory.get(memKey(dbName, id)) ?? null
  return found?.dataUrl ?? null
}

export const getTradeImageRecord = async (id: string): Promise<TradeImageRecord | null> => {
  const dbName = currentDbName()
  return (await tx<TradeImageRecord>(dbName, 'readonly', s => s.get(id))) ?? memory.get(memKey(dbName, id)) ?? null
}

export const listTradeImageRefs = async (tradeId: string): Promise<TradeImageRef[]> => {
  const dbName = currentDbName()
  const db = await openDb(dbName)
  if (!db) {
    return Array.from(memory.entries())
      .filter(([k, v]) => k.startsWith(`${dbName}::`) && v.tradeId === tradeId)
      .map(([, v]) => ({ id: v.id, name: v.name, mime: v.mime, size: v.size }))
  }
  return await new Promise((resolve) => {
    const refs: TradeImageRef[] = []
    try {
      const t = db.transaction(STORE, 'readonly')
      const store = t.objectStore(STORE)
      const idx = store.indexNames.contains('tradeId') ? store.index('tradeId') : null
      const req = idx ? idx.openCursor(IDBKeyRange.only(tradeId)) : store.openCursor()
      req.onsuccess = () => {
        const cursor = req.result as IDBCursorWithValue | null
        if (!cursor) { resolve(refs); return }
        const v = cursor.value as TradeImageRecord
        if (!idx || v.tradeId === tradeId) refs.push({ id: v.id, name: v.name, mime: v.mime, size: v.size })
        cursor.continue()
      }
      req.onerror = () => resolve(refs)
    } catch {
      resolve(refs)
    }
  })
}

export const updateTradeImageTradeId = async (id: string, tradeId: string): Promise<void> => {
  const rec = await getTradeImageRecord(id)
  if (!rec) return
  await putTradeImageRecord({ ...rec, tradeId })
}

export interface TradeImageReferenceSource {
  id: string
  images?: unknown
}

export const countTradeImageReferences = (imageId: string, trades: TradeImageReferenceSource[], excludeTradeId?: string): number => {
  let count = 0
  for (const t of trades) {
    if (excludeTradeId && t.id === excludeTradeId) continue
    const imgs = Array.isArray(t.images) ? t.images : []
    for (const img of imgs) {
      if (img && typeof img === 'object' && (img as any).id === imageId) count += 1
    }
  }
  return count
}

export const safeDeleteUnreferencedTradeImages = async (
  imageIds: string[],
  trades: TradeImageReferenceSource[],
  excludeTradeId?: string,
): Promise<{ deleted: string[]; skippedReferenced: string[]; skippedMissing: string[] }> => {
  const deleted: string[] = []
  const skippedReferenced: string[] = []
  const skippedMissing: string[] = []
  for (const id of imageIds) {
    const refs = countTradeImageReferences(id, trades, excludeTradeId)
    if (refs > 0) {
      skippedReferenced.push(id)
      continue
    }
    const existing = await getTradeImageRecord(id)
    if (!existing) {
      skippedMissing.push(id)
      continue
    }
    await deleteTradeImage(id)
    deleted.push(id)
  }
  await notifyImagesDeleted('trade', deleted)
  return { deleted, skippedReferenced, skippedMissing }
}

export const deleteTradeImage = async (id: string): Promise<void> => {
  const dbName = currentDbName()
  memory.delete(memKey(dbName, id))
  await tx(dbName, 'readwrite', s => s.delete(id))
}

export const deleteTradeImages = async (ids: string[]): Promise<void> => {
  for (const id of ids) await deleteTradeImage(id)
  await notifyImagesDeleted('trade', ids)
}

export const scanTradeImageRecordsForInventory = async (
  options: TradeImageScanOptions = {},
): Promise<{ records: TradeImageInventoryRecord[]; partial: boolean; error?: string }> => {
  const dbName = currentDbName()
  const state = getDbState(dbName)
  const toInventory = (v: Partial<TradeImageRecord>): TradeImageInventoryRecord => ({
    id: typeof v.id === 'string' ? v.id : '',
    tradeId: typeof v.tradeId === 'string' ? v.tradeId : '',
    name: typeof v.name === 'string' ? v.name : '',
    mime: typeof v.mime === 'string' ? v.mime : '',
    size: typeof v.size === 'number' && Number.isFinite(v.size) ? v.size : -1,
    checksum: typeof v.checksum === 'string' ? v.checksum : '',
    createdAt: typeof v.createdAt === 'string' ? v.createdAt : '',
    hasDataUrl: typeof v.dataUrl === 'string' && v.dataUrl.length > 0,
    scopeDbName: dbName,
  })

  if (state.memoryOnly || typeof indexedDB === 'undefined') {
    const records: TradeImageInventoryRecord[] = []
    for (const [k, v] of memory.entries()) {
      if (!k.startsWith(`${dbName}::`)) continue
      if (options.signal?.aborted) return { records, partial: true, error: 'Inventory cancelled' }
      records.push(toInventory(v))
      if (options.maxRecords && records.length >= options.maxRecords) return { records, partial: true, error: 'Inventory maxRecords reached' }
    }
    return { records, partial: false }
  }

  const db = await openDb(dbName)
  if (!db) {
    const records: TradeImageInventoryRecord[] = []
    for (const [k, v] of memory.entries()) {
      if (!k.startsWith(`${dbName}::`)) continue
      records.push(toInventory(v))
    }
    return { records, partial: false }
  }

  return await new Promise((resolve) => {
    const records: TradeImageInventoryRecord[] = []
    try {
      const t = db.transaction(STORE, 'readonly')
      const store = t.objectStore(STORE)
      const req = store.openCursor()
      req.onsuccess = () => {
        if (options.signal?.aborted) {
          resolve({ records, partial: true, error: 'Inventory cancelled' })
          return
        }
        const cursor = req.result as IDBCursorWithValue | null
        if (!cursor) { resolve({ records, partial: false }); return }
        const v = cursor.value as Partial<TradeImageRecord> | null
        records.push(v && typeof v === 'object' ? toInventory(v) : { id: '', tradeId: '', name: '', mime: '', size: -1, checksum: '', createdAt: '', hasDataUrl: false, scopeDbName: dbName })
        if (options.maxRecords && records.length >= options.maxRecords) {
          resolve({ records, partial: true, error: 'Inventory maxRecords reached' })
          return
        }
        cursor.continue()
      }
      req.onerror = () => resolve({ records, partial: true, error: 'IndexedDB cursor error' })
      t.onerror = () => resolve({ records, partial: true, error: 'IndexedDB transaction error' })
      t.onabort = () => resolve({ records, partial: true, error: 'IndexedDB transaction aborted' })
    } catch (e: any) {
      resolve({ records, partial: true, error: String(e?.message || e) })
    }
  })
}

export const isTradeImageRef = (v: unknown): v is TradeImageRef =>
  !!v && typeof v === 'object' && !Array.isArray(v)
  && typeof (v as any).id === 'string'
  && typeof (v as any).name === 'string'
  && typeof (v as any).mime === 'string'
  && typeof (v as any).size === 'number'

export const isLegacyTradeImageString = (v: unknown): v is string => typeof v === 'string'

export const isDurableTradeImageId = (id: string): boolean => id.startsWith('timg-')

export const classifyLegacyImageUrl = (url: string): 'blob' | 'data' | 'http' | 'other' => {
  if (url.startsWith('blob:')) return 'blob'
  if (url.startsWith('data:')) return 'data'
  if (url.startsWith('http://') || url.startsWith('https://')) return 'http'
  return 'other'
}

export const normalizeTradeImages = (images: unknown): Array<TradeImageRef | string> => {
  if (!Array.isArray(images)) return []
  const out: Array<TradeImageRef | string> = []
  for (const img of images) {
    if (isTradeImageRef(img)) {
      out.push({ id: img.id, name: img.name, mime: img.mime, size: img.size })
    } else if (typeof img === 'string' && img) {
      // Keep legacy strings as-is (do not silently discard). They may be unrecoverable.
      out.push(img)
    }
  }
  return out
}

export const tradeImageRefs = (images: unknown): TradeImageRef[] =>
  normalizeTradeImages(images).filter(isTradeImageRef)

export const _currentTradeImageDbNameForTests = (): string => currentDbName()
export const _setTradeImageScopeForTests = (scope: StorageScope | null): void => {
  testScopeOverride = scope
}
export const _resetTradeImageDbStateForTests = (): void => {
  dbStates.clear()
  memory.clear()
  testScopeOverride = null
}
