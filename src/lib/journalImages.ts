/**
 * Journal entry image storage (Phase 2 §2, B5 scope-aware isolation).
 *
 * WHY THIS IS NOT IN THE localStorage ENVELOPE
 * ---------------------------------------------
 * Images are stored in IndexedDB so the localStorage envelope (and its quota/
 * failure behavior) remains unchanged. Trade/journal persistence stays in
 * localStorage keys; image bytes live here, referenced by small ids.
 *
 * B5 isolation:
 * - Anonymous legacy context uses the original DB name (`nativjournal-media`)
 *   so existing images and references remain preserved and untouched.
 * - Authenticated contexts use a user-scoped DB name derived from the actual
 *   Supabase session user id, preventing cross-account access.
 * - No automatic migration/claiming of anonymous images into authenticated
 *   accounts is performed.
 */

import { getStorageScope, scopeDbName, type StorageScope } from './storageScope'
import { validateImageFile } from './imageValidation'
import { notifyImagesDeleted } from './sync/imageDeletionHooks'

export interface ImageRef {
  /** Stable id; the key in IndexedDB. */
  id: string
  name: string
  mime: string
  /** Bytes, for display and for the quota guard. */
  size: number
}

interface StoredImage extends ImageRef {
  dataUrl: string
}

const DB_BASE_NAME = 'nativjournal-media'
const DB_VERSION = 1
const STORE = 'journal-images'

type DbState = { dbPromise: Promise<IDBDatabase | null> | null; memoryOnly: boolean }
const dbStates = new Map<string, DbState>()

/** Fallback for environments without IndexedDB: session-only, scoped by DB name. */
const memory = new Map<string, StoredImage>()

const memKey = (dbName: string, id: string) => `${dbName}::${id}`

const currentDbName = (): string => scopeDbName(DB_BASE_NAME, getStorageScope())

const getDbState = (dbName: string): DbState => {
  let state = dbStates.get(dbName)
  if (!state) {
    state = { dbPromise: null, memoryOnly: false }
    dbStates.set(dbName, state)
  }
  return state
}

export const isImageStorageAvailable = (): boolean => !getDbState(currentDbName()).memoryOnly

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
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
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

export const newImageId = (): string =>
  `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`

/** Read a File as a data URL, rejecting anything that is not an image. */
export const fileToDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    try { validateImageFile(file) } catch (e) { reject(e); return }
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('That image could not be read.'))
    reader.readAsDataURL(file)
  })

export const putImage = async (file: File): Promise<ImageRef> => {
  const dbName = currentDbName()
  const dataUrl = await fileToDataUrl(file)
  const ref: StoredImage = {
    id: newImageId(),
    name: file.name || 'image',
    mime: file.type,
    size: file.size,
    dataUrl,
  }
  const stored = await tx(dbName, 'readwrite', s => s.put(ref))
  if (!stored) memory.set(memKey(dbName, ref.id), ref)
  return { id: ref.id, name: ref.name, mime: ref.mime, size: ref.size }
}

export const getImage = async (id: string): Promise<ImageRef | null> => {
  const dbName = currentDbName()
  const found = (await tx<StoredImage>(dbName, 'readonly', s => s.get(id))) ?? memory.get(memKey(dbName, id)) ?? null
  if (!found) return null
  return { id: found.id, name: found.name, mime: found.mime, size: found.size }
}

export const getImageDataUrl = async (id: string): Promise<string | null> => {
  const dbName = currentDbName()
  const found = (await tx<StoredImage>(dbName, 'readonly', s => s.get(id))) ?? memory.get(memKey(dbName, id)) ?? null
  return found?.dataUrl ?? null
}

export const deleteImage = async (id: string): Promise<void> => {
  const dbName = currentDbName()
  memory.delete(memKey(dbName, id))
  await tx(dbName, 'readwrite', s => s.delete(id))
}

/** Remove images that no entry references any more. */
export const deleteImages = async (ids: string[]): Promise<void> => {
  for (const id of ids) await deleteImage(id)
  await notifyImagesDeleted('journal', ids)
}

export const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export interface ImageInventoryRecord {
  id: string
  name: string
  mime: string
  size: number
  hasDataUrl: boolean
  scopeDbName: string
}

export interface ImageInventoryScanOptions {
  signal?: AbortSignal
  /** Max records to scan; returns partial=true if exceeded. */
  maxRecords?: number
}

/**
 * Read-only inventory scan. Never mutates/deletes/uploads. Does not return
 * image contents (dataUrl) to avoid unnecessary memory exposure.
 */
export const scanImageRecordsForInventory = async (
  options: ImageInventoryScanOptions = {},
): Promise<{ records: ImageInventoryRecord[]; partial: boolean; error?: string }> => {
  const dbName = currentDbName()
  const state = getDbState(dbName)
  if (state.memoryOnly || typeof indexedDB === 'undefined') {
    const records: ImageInventoryRecord[] = []
    for (const [k, v] of memory.entries()) {
      if (!k.startsWith(`${dbName}::`)) continue
      if (options.signal?.aborted) return { records, partial: true, error: 'Inventory cancelled' }
      records.push({ id: v.id, name: v.name, mime: v.mime, size: v.size, hasDataUrl: !!v.dataUrl, scopeDbName: dbName })
      if (options.maxRecords && records.length >= options.maxRecords) return { records, partial: true, error: 'Inventory maxRecords reached' }
    }
    return { records, partial: false }
  }

  const db = await openDb(dbName)
  if (!db) {
    // fallback to memory if open failed
    const records: ImageInventoryRecord[] = []
    for (const [k, v] of memory.entries()) {
      if (!k.startsWith(`${dbName}::`)) continue
      records.push({ id: v.id, name: v.name, mime: v.mime, size: v.size, hasDataUrl: !!v.dataUrl, scopeDbName: dbName })
    }
    return { records, partial: false }
  }

  return await new Promise((resolve) => {
    const records: ImageInventoryRecord[] = []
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
        if (!cursor) {
          resolve({ records, partial: false })
          return
        }
        const v = cursor.value as Partial<StoredImage> | null
        if (v && typeof v === 'object') {
          records.push({
            id: typeof v.id === 'string' ? v.id : '',
            name: typeof v.name === 'string' ? v.name : '',
            mime: typeof v.mime === 'string' ? v.mime : '',
            size: typeof v.size === 'number' && Number.isFinite(v.size) ? v.size : -1,
            hasDataUrl: typeof v.dataUrl === 'string' && v.dataUrl.length > 0,
            scopeDbName: dbName,
          })
        } else {
          records.push({ id: '', name: '', mime: '', size: -1, hasDataUrl: false, scopeDbName: dbName })
        }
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

/** Test-only: resolve current scoped DB name for assertions. */
export const _currentImageDbNameForTests = (): string => currentDbName()
