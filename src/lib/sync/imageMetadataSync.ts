import { getAuthSession, getSession } from '../session'
import { isEmailVerified } from '../auth/helpers'
import { assertStagingWriteTarget, STAGING_PROJECT_REF } from './guards'
import { getSupabaseClient } from '../supabase/client'
import { buildImagePath, normalizeImageExtension, normalizedMime } from './imagePaths'

const sanitizeError = (err: unknown): string => { if (!err || typeof err !== 'object') return 'Unknown error'; const msg = typeof (err as any).message === 'string' ? (err as any).message : 'Unknown error'; return msg.replace(/bearer\s+[^\s]+/gi, 'Bearer [redacted]').slice(0, 240) }
const canWrite = () => { const s = getAuthSession(); return getSession() === 'active' && !!s?.user?.id && isEmailVerified(s) }
const uid = () => getAuthSession()?.user?.id

export const pushJournalImageMetadata = async (img: any, journalEntryRemoteId: string | null, expectedRef = STAGING_PROJECT_REF) => {
  try {
    assertStagingWriteTarget(expectedRef)
    if (!canWrite()) return { ok: false, action: 'skipped', error: 'unverified_or_no_session' }
    const userId = uid(); if (!userId) return { ok: false, action: 'skipped', error: 'no_session' }
    if (!journalEntryRemoteId) return { ok: false, action: 'skipped', error: 'missing_journal_entry_remote_id' }
    const supabase = getSupabaseClient() as any
    const payload = {
      user_id: userId,
      journal_entry_id: journalEntryRemoteId,
      storage_path: img.storagePath || buildImagePath('journal', userId, img.id, img.type || img.mimeType || img.mime || 'image/jpeg', img.name || img.fileName),
      file_name: img.name || img.fileName || img.id,
      mime_type: normalizedMime(normalizeImageExtension(img.type || img.mimeType || img.mime || 'image/jpeg', img.name || img.fileName)),
      size_bytes: Math.max(1, Number(img.size || img.sizeBytes || 1)),
      original_size_bytes: Math.max(1, Number(img.originalSizeBytes || img.size || 1)),
      compressed: Boolean(img.compressed),
      checksum_sha256: /^[0-9a-f]{64}$/.test(String(img.checksumSha256 || img.checksum || '')) ? String(img.checksumSha256 || img.checksum) : null,
      width: img.width ?? null,
      height: img.height ?? null,
      source_local_id: img.id,
      updated_at: new Date().toISOString(),
    }
    const { error } = await supabase.from('journal_images').upsert(payload, { onConflict: 'user_id,source_local_id' }).select('id').maybeSingle()
    if (error) return { ok: false, action: 'error', error: sanitizeError(error) }
    return { ok: true, action: 'pushed' }
  } catch (e) { return { ok: false, action: 'error', error: sanitizeError(e) } }
}

export const pushTradeImageMetadata = async (img: any, tradeRemoteId: string | null, expectedRef = STAGING_PROJECT_REF) => {
  try {
    assertStagingWriteTarget(expectedRef)
    if (!canWrite()) return { ok: false, action: 'skipped', error: 'unverified_or_no_session' }
    const userId = uid(); if (!userId) return { ok: false, action: 'skipped', error: 'no_session' }
    if (!tradeRemoteId) return { ok: false, action: 'skipped', error: 'missing_trade_remote_id' }
    const supabase = getSupabaseClient() as any
    const payload = {
      user_id: userId,
      trade_id: tradeRemoteId,
      storage_path: img.storagePath || buildImagePath('trade', userId, img.id, img.mime || img.type || img.mimeType || 'image/jpeg', img.name || img.fileName),
      file_name: img.name || img.fileName || img.id,
      mime_type: normalizedMime(normalizeImageExtension(img.mime || img.type || img.mimeType || 'image/jpeg', img.name || img.fileName)),
      size_bytes: Math.max(1, Number(img.size || img.sizeBytes || 1)),
      original_size_bytes: Math.max(1, Number(img.originalSizeBytes || img.size || 1)),
      compressed: Boolean(img.compressed),
      checksum_sha256: /^[0-9a-f]{64}$/.test(String(img.checksumSha256 || img.checksum || '')) ? String(img.checksumSha256 || img.checksum) : null,
      width: img.width ?? null,
      height: img.height ?? null,
      source_local_id: img.id,
      updated_at: new Date().toISOString(),
    }
    const { error } = await supabase.from('trade_images').upsert(payload, { onConflict: 'user_id,source_local_id' }).select('id').maybeSingle()
    if (error) return { ok: false, action: 'error', error: sanitizeError(error) }
    return { ok: true, action: 'pushed' }
  } catch (e) { return { ok: false, action: 'error', error: sanitizeError(e) } }
}
