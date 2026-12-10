import { getAuthSession, getSession } from '../session'
import { getStorageScope } from '../storageScope'
import { assertStagingWriteTarget, STAGING_PROJECT_REF } from './guards'
import { getSupabaseClient } from '../supabase/client'
import { getImageDataUrl } from '../journalImages'
import { getTradeImageDataUrl } from '../tradeImages'
import { assertOwnedImagePath, bucketFor, buildImagePath, normalizeImageExtension, normalizedMime, type ImageKind } from './imagePaths'
import { pushJournalImageMetadata, pushTradeImageMetadata } from './imageMetadataSync'
import { markPending, runTrackedSync } from './syncStatus'
import { enqueueOutbox, listOutbox, markOutboxAttempt, outboxKey, registerOutboxReplayer, track, replayOutboxForUser } from './trackedSync'
import { recordDiagnosticEvent } from './diagnosticEvents'
import { notifyImagesDeleted, registerImageDeletionHook, registerImageReferenceChecker } from './imageDeletionHooks'

const sanitize = (err: unknown): string => {
  let msg: string
  if (err instanceof Error) {
    msg = err.message
  } else if (typeof err === 'string') {
    msg = err
  } else if (err && typeof err === 'object' && typeof (err as any).message === 'string') {
    msg = (err as any).message
  } else {
    msg = 'Unknown error'
  }
  return msg.replace(/bearer\s+\S+/gi, 'Bearer [redacted]').slice(0, 240)
}

const DIAG_PREFIX = '[MONOVISE-TRADE-IMAGE-DIAG]'
const diag = (event: string, detail?: Record<string, unknown>) => {
  try {
    const safe = detail ? { ...detail } : {}
    // Never log sensitive values
    for (const k of Object.keys(safe)) {
      const v = safe[k]
      if (v !== undefined && v !== null && typeof v === 'string' && (v.startsWith('sb_') || v.startsWith('tok-') || v.startsWith('Bearer'))) {
        safe[k] = '<redacted>'
      }
    }
    console.log(`${DIAG_PREFIX} ${event}`, JSON.stringify(safe))
    recordDiagnosticEvent(event, safe)
  } catch { /* diagnostics must never throw */ }
}
const activeUserId = (): string | null => {
  if (getSession() !== 'active') return null
  const scope = getStorageScope()
  const sessionUser = getAuthSession()?.user?.id
  if (scope.kind !== 'user' || !sessionUser || scope.userId !== sessionUser) return null
  return sessionUser
}
const dataUrlToBlob = async (dataUrl: string): Promise<Blob> => {
  const trimmed = String(dataUrl ?? '').trim()
  const base64Match = /^data:[^,]*;base64,(.*)$/i.exec(trimmed)
  if (base64Match) {
    const bin = atob(base64Match[1])
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
    return new Blob([bytes], { type: 'image/png' })
  }
  const res = await fetch(trimmed)
  if (!res.ok) throw new Error('Image data could not be decoded')
  return res.blob()
}

let localDataUrlProvider: (kind: ImageKind, id: string) => Promise<string | null> = async (kind, id) => (kind === 'journal' ? getImageDataUrl(id) : getTradeImageDataUrl(id))
export const registerImageLocalDataUrlProvider = (fn: (kind: ImageKind, id: string) => Promise<string | null>) => { localDataUrlProvider = fn }
const readLocalDataUrl = async (kind: ImageKind, id: string): Promise<string | null> => localDataUrlProvider(kind, id)

const parentTable = (kind: ImageKind) => kind === 'journal' ? 'journal_entries' : 'trades'
const resolveParentRemoteId = async (kind: ImageKind, parentLocalId: string): Promise<string | null> => {
  const userId = activeUserId()
  diag('resolveParentRemoteId_start', { kind, parentLocalId, hasUserId: !!userId })
  if (!userId) {
    diag('resolveParentRemoteId_skipped', { kind, parentLocalId, reason: 'no_user_id' })
    return null
  }
  const supabase = getSupabaseClient() as any
  const { data } = await supabase.from(parentTable(kind)).select('id').eq('user_id', userId).eq('source_local_id', parentLocalId).maybeSingle()
  const remoteId = (data as any)?.id ?? null
  diag('resolveParentRemoteId_result', { kind, parentLocalId, hasRemoteId: !!remoteId })
  return remoteId
}

export interface ImageUploadInput {
  kind: ImageKind
  imageId: string
  parentLocalId: string
  mime: string
  fileName?: string
  size?: number
  checksum?: string | null
}

export const journalImagePath = (userId: string, imageId: string, mime: string, fileName?: string) => buildImagePath('journal', userId, imageId, mime, fileName)
export const tradeImagePath = (userId: string, imageId: string, mime: string, fileName?: string) => buildImagePath('trade', userId, imageId, mime, fileName)

/** Upload one local image to the private bucket, then persist its metadata. Never mutates local data. */
export const uploadImage = async (input: ImageUploadInput, expectedRef = STAGING_PROJECT_REF): Promise<{ ok: boolean; action: string; path?: string; error?: string }> => {
  try {
    diag('uploadImage_start', { kind: input.kind, imageId: input.imageId, parentLocalId: input.parentLocalId, mime: input.mime })
    assertStagingWriteTarget(expectedRef)
    const userId = activeUserId()
    diag('uploadImage_user_resolved', { kind: input.kind, imageId: input.imageId, hasUserId: !!userId })
    if (!userId) {
      diag('uploadImage_skipped', { kind: input.kind, imageId: input.imageId, reason: 'no_verified_session' })
      return { ok: false, action: 'skipped', error: 'no_verified_session' }
    }
    const path = buildImagePath(input.kind, userId, input.imageId, input.mime, input.fileName)
    assertOwnedImagePath(input.kind, userId, path)
    const parentRemoteId = await resolveParentRemoteId(input.kind, input.parentLocalId)
    if (!parentRemoteId) {
      diag('uploadImage_skipped', { kind: input.kind, imageId: input.imageId, reason: 'parent_not_synced' })
      return { ok: false, action: 'skipped', error: 'parent_not_synced' }
    }
    const dataUrl = await readLocalDataUrl(input.kind, input.imageId)
    diag('uploadImage_local_lookup', { kind: input.kind, imageId: input.imageId, hasLocalData: !!dataUrl })
    if (!dataUrl) {
      diag('uploadImage_skipped', { kind: input.kind, imageId: input.imageId, reason: 'local_image_missing' })
      return { ok: false, action: 'skipped', error: 'local_image_missing' }
    }
    const blob = await dataUrlToBlob(dataUrl)
    const ext = normalizeImageExtension(input.mime, input.fileName)
    const upload = await (async () => {
      const result = await (getSupabaseClient() as any).storage.from(bucketFor(input.kind)).upload(path, blob, {
        contentType: normalizedMime(ext), upsert: false, cacheControl: '3600',
      })
      const error = result?.error as any
      if (error) {
        const message = String(error?.message ?? error)
        diag('uploadImage_storage_error', { kind: input.kind, imageId: input.imageId, bucket: bucketFor(input.kind), path, message: sanitize(error) })
        if (!/duplicate|already exists|409/i.test(message)) return { err: error }
      }
      diag('uploadImage_storage_success', { kind: input.kind, imageId: input.imageId, bucket: bucketFor(input.kind), path })
      return { ok: true }
    })()
    if (upload?.err) {
      diag('uploadImage_skipped', { kind: input.kind, imageId: input.imageId, reason: 'storage_upload_error' })
      return { ok: false, action: 'error', error: sanitize(upload.err) }
    }
    diag('uploadImage_metadata_start', { kind: input.kind, imageId: input.imageId, parentRemoteId })
    const meta = input.kind === 'journal'
      ? await pushJournalImageMetadata({ id: input.imageId, name: input.fileName ?? input.imageId, mime: normalizedMime(ext), size: input.size ?? blob.size, compressed: false, checksumSha256: input.checksum ?? null, storagePath: path }, parentRemoteId, expectedRef)
      : await pushTradeImageMetadata({ id: input.imageId, name: input.fileName ?? input.imageId, mime: normalizedMime(ext), size: input.size ?? blob.size, compressed: false, checksumSha256: input.checksum ?? null, storagePath: path }, parentRemoteId, expectedRef)
    diag('uploadImage_metadata_result', { kind: input.kind, imageId: input.imageId, metaOk: !!meta.ok, metaAction: meta?.action, metaError: meta?.error ?? null })
    if (!meta.ok) return { ok: false, action: 'error', error: meta.error ?? 'metadata_sync_failed' }
    diag('uploadImage_complete', { kind: input.kind, imageId: input.imageId, path })
    return { ok: true, action: 'uploaded', path }
  } catch (e) {
    diag('uploadImage_exception', { kind: input.kind, imageId: input.imageId, error: sanitize(e) })
    return { ok: false, action: 'error', error: sanitize(e) }
  }
}

/** Tracked image upload: status + durable outbox + bounded retry, no local data loss. */
export const pushTrackedImage = (input: ImageUploadInput) => {
  const scope = getStorageScope()
  diag('pushTrackedImage_called', { kind: input.kind, imageId: input.imageId, parentLocalId: input.parentLocalId, scopeKind: scope.kind })
  if (scope.kind !== 'user') {
    diag('pushTrackedImage_skipped', { kind: input.kind, imageId: input.imageId, reason: 'no_user_scope' })
    return Promise.resolve({ ok: false, action: 'skipped', error: 'no_user_scope' })
  }
  return track('image_upload', input.imageId, 'push', () => uploadImage(input), { input })
}

/** Replay reads the blob from local storage at execution time; no large payload is stored in the outbox. */
registerOutboxReplayer('image_upload', async (entry: any) => {
  const input = entry.payload?.input as ImageUploadInput | undefined
  if (!input) return { ok: false, error: 'missing_input' }
  const scope = getStorageScope()
  if (scope.kind !== 'user' || scope.userId !== entry.userId) return { ok: false, error: 'scope_changed' }
  return uploadImage(input)
})

export const downloadImage = async (kind: ImageKind, path: string, expectedRef = STAGING_PROJECT_REF): Promise<{ ok: boolean; blob?: Blob; error?: string }> => {
  try {
    assertStagingWriteTarget(expectedRef)
    const userId = activeUserId()
    if (!userId) return { ok: false, error: 'no_verified_session' }
    assertOwnedImagePath(kind, userId, path)
    const supabase = getSupabaseClient() as any
    const { data, error } = await supabase.storage.from(bucketFor(kind)).download(path)
    if (error) return { ok: false, error: sanitize(error) }
    return { ok: true, blob: data as Blob }
  } catch (e) { return { ok: false, error: sanitize(e) } }
}

/** Metadata lookup by local id plus safe object deletion; caller must have checked references. */
export const deleteRemoteImage = async (kind: ImageKind, imageId: string, expectedRef = STAGING_PROJECT_REF): Promise<{ ok: boolean; action: string; error?: string }> => {
  try {
    assertStagingWriteTarget(expectedRef)
    const userId = activeUserId()
    if (!userId) return { ok: false, action: 'skipped', error: 'no_verified_session' }
    const table = kind === 'journal' ? 'journal_images' : 'trade_images'
    const supabase = getSupabaseClient() as any
    const { data } = await supabase.from(table).select('storage_path').eq('user_id', userId).eq('source_local_id', imageId).maybeSingle()
    const path = (data as any)?.storage_path as string | undefined
    let objectError: string | undefined
    if (path) {
      try {
        assertOwnedImagePath(kind, userId, path)
        const { error } = await supabase.storage.from(bucketFor(kind)).remove([path])
        if (error) objectError = sanitize(error)
      } catch (e) { objectError = sanitize(e) }
    }
    const { error: metaError } = await supabase.from(table).delete().eq('user_id', userId).eq('source_local_id', imageId)
    if (metaError) return { ok: false, action: 'error', error: sanitize(metaError) }
    if (objectError) return { ok: false, action: 'partial', error: objectError }
    return { ok: true, action: 'deleted' }
  } catch (e) { return { ok: false, action: 'error', error: sanitize(e) } }
}

const collectRefs = (entries: { images?: any[] }[]): Set<string> => {
  const set = new Set<string>()
  for (const entry of entries) for (const img of entry.images ?? []) if (typeof img?.id === 'string') set.add(img.id)
  return set
}

/** Register reference checking/cleanup hooks without importing the store (avoids cycles). */
export const registerImageDeletionIntegration = (getRefs: () => { journal: Set<string>; trade: Set<string> }) => {
  registerImageReferenceChecker(getRefs)
  registerImageDeletionHook(async (kind, ids) => {
    if (kind === 'journal') for (const id of ids) void pushTrackedImageDelete(kind, id)
    else for (const id of ids) void pushTrackedImageDelete(kind, id)
  })
}
export { collectRefs as collectImageReferences }

export const pushTrackedImageDelete = (kind: ImageKind, imageId: string) => {
  const scope = getStorageScope()
  if (scope.kind !== 'user') return Promise.resolve({ ok: false, action: 'skipped', error: 'no_user_scope' })
  return track('image_delete', imageId, 'delete', () => deleteRemoteImage(kind, imageId), { kind, imageId })
}
registerOutboxReplayer('image_delete', async (entry: any) => {
  const { kind, imageId } = entry.payload ?? {}
  const scope = getStorageScope()
  if (scope.kind !== 'user' || scope.userId !== entry.userId) return { ok: false, error: 'scope_changed' }
  return deleteRemoteImage(kind, imageId)
})

/** Best-effort sync of all images referenced by a journal entry / trade. */
export const syncImagesForEntry = async (kind: ImageKind, parentLocalId: string, images: any[]) => {
  const scope = getStorageScope()
  diag('syncImagesForEntry_called', { kind, parentLocalId, imageCount: images?.length ?? 0, scopeKind: scope.kind })
  if (scope.kind !== 'user' || !isStagingTarget()) {
    diag('syncImagesForEntry_skipped', { kind, parentLocalId, reason: scope.kind !== 'user' ? 'not_user_scope' : 'not_staging_target' })
    return
  }
  const inputs: ImageUploadInput[] = images.filter((img) => img && typeof img.id === 'string').map((img) => ({
    kind, imageId: img.id, parentLocalId,
    mime: img.mime || img.type || 'image/jpeg', fileName: img.name || img.fileName || img.id,
    size: Number(img.size || 0) || undefined, checksum: img.checksum ?? img.checksumSha256 ?? null,
  }))
  diag('syncImagesForEntry_inputs', { kind, parentLocalId, inputCount: inputs.length, imageIds: inputs.map(i => i.imageId) })
  for (const input of inputs) void pushTrackedImage(input)
}
const isStagingTarget = () => { try { assertStagingWriteTarget(); return true } catch { return false } }

/** Diagnostic helpers for tests / UI. */
export const pendingImageUploads = (userId?: string) => listOutbox(userId).filter((e) => e.entity === 'image_upload' || e.entity === 'image_delete')
export const retryImageOperation = (key: string) => {
  const entry = listOutbox().find((e) => e.key === key)
  if (!entry) return Promise.resolve(false)
  return Promise.resolve(replayOutboxForUser(entry.userId))
}
export { markPending, markOutboxAttempt, outboxKey }
