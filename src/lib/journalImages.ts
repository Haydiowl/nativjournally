/**
 * Journal entry image storage (Phase 2 §2).
 *
 * WHY THIS IS NOT IN THE localStorage ENVELOPE
 * ---------------------------------------------
 * The existing store persists to a single `localStorage` key. Its writer is
 * wrapped in a try/catch that, on quota failure, silently keeps everything in
 * memory only (`useTradeStore.ts`, "Storage full or unavailable"). Browsers cap
 * localStorage at roughly 5 MB, and a single chart screenshot is commonly
 * 200 KB–1 MB once base64-encoded. Putting images in that envelope would risk a
 * quota overflow that stops the WHOLE store persisting — including the user's
 * real trades. That is exactly the data loss this must not cause.
 *
 * The existing trade images are deliberately stripped for the same reason, so
 * there is no existing image persistence to reuse. IndexedDB is the compatible
 * choice: it is a browser-native store, it sits alongside (not inside) the
 * existing envelope, and it holds the bytes while the entry keeps only a small
 * reference. The localStorage format is unchanged.
 *
 * If IndexedDB is unavailable (private mode, storage disabled) every function
 * degrades to an in-memory map so the UI still works for the session, and
 * `isImageStorageAvailable()` lets the UI say so plainly.
 */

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

const DB_NAME = 'nativjournal-media'
const DB_VERSION = 1
const STORE = 'journal-images'

/** Fallback for environments without IndexedDB: works, but not across reloads. */
const memory = new Map<string, StoredImage>()

let memoryOnly = false

export const isImageStorageAvailable = (): boolean => !memoryOnly

let dbPromise: Promise<IDBDatabase | null> | null = null

const openDb = (): Promise<IDBDatabase | null> => {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (!dbPromise) {
    dbPromise = new Promise(resolve => {
      let req: IDBOpenDBRequest
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION)
      } catch {
        memoryOnly = true
        resolve(null)
        return
      }
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => { memoryOnly = true; resolve(null) }
      req.onblocked = () => { memoryOnly = true; resolve(null) }
    })
  }
  return dbPromise
}

const tx = async <T,>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> => {
  const db = await openDb()
  if (!db) return null
  return new Promise(resolve => {
    try {
      const t = db.transaction(STORE, mode)
      const req = run(t.objectStore(STORE))
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      memoryOnly = true
      resolve(null)
    }
  })
}

export const newImageId = (): string =>
  `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`

/** Read a File as a data URL, rejecting anything that is not an image. */
export const fileToDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('That file is not an image.'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('That image could not be read.'))
    reader.readAsDataURL(file)
  })

export const putImage = async (file: File): Promise<ImageRef> => {
  const dataUrl = await fileToDataUrl(file)
  const ref: StoredImage = {
    id: newImageId(),
    name: file.name || 'image',
    mime: file.type,
    size: file.size,
    dataUrl,
  }
  const stored = await tx('readwrite', s => s.put(ref))
  if (!stored) memory.set(ref.id, ref)
  return ref
}

export const getImage = async (id: string): Promise<ImageRef | null> => {
  const found = (await tx<StoredImage>('readonly', s => s.get(id))) ?? memory.get(id) ?? null
  if (!found) return null
  return { id: found.id, name: found.name, mime: found.mime, size: found.size }
}

export const getImageDataUrl = async (id: string): Promise<string | null> => {
  const found = (await tx<StoredImage>('readonly', s => s.get(id))) ?? memory.get(id) ?? null
  return found?.dataUrl ?? null
}

export const deleteImage = async (id: string): Promise<void> => {
  memory.delete(id)
  await tx('readwrite', s => s.delete(id))
}

/** Remove images that no entry references any more. */
export const deleteImages = async (ids: string[]): Promise<void> => {
  for (const id of ids) await deleteImage(id)
}

export const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
