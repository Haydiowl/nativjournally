import type { Session } from '@supabase/supabase-js'

/**
 * Short-lived proof that this browser tab completed a password-recovery OTP.
 *
 * This is deliberately not a token, OTP, or session secret. It is only a
 * scoped marker binding the verified recovery user to this tab. The actual
 * authentication authority remains the Supabase recovery session.
 *
 * sessionStorage is used so the marker:
 * - survives a page refresh in the same tab
 * - is not shared with a newly opened tab
 *
 * It is cleared on sign-out, ordinary sign-in, sign-up, new recovery requests,
 * and after a successful password update.
 */
export const RECOVERY_AUTHORIZATION_TTL_MS = 10 * 60 * 1000
export const RECOVERY_AUTHORIZATION_STORAGE_KEY = 'monovise:recovery-authorization:v1'

export type RecoveryAuthorization = {
  version: 1
  userId: string
  sessionId: string
  issuedAt: number
  expiresAt: number
}

type JwtPayload = {
  session_id?: unknown
  [key: string]: unknown
}

/**
 * Read the Supabase JWT `session_id` claim without trusting it for
 * authorization by itself. It binds the recovery marker to the exact
 * Supabase session created by recovery OTP verification. Token refresh keeps
 * the same session_id; an ordinary sign-in or signup creates a different one.
 */
export const getSessionId = (session: Session | null): string | null => {
  const token = session?.access_token
  if (!token) return null
  const parts = token.split('.')
  if (parts.length < 2) return null
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const payload = JSON.parse(atob(padded)) as JwtPayload
    return typeof payload.session_id === 'string' && payload.session_id ? payload.session_id : null
  } catch {
    return null
  }
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

let injectedStorage: StorageLike | null = null
const memory = new Map<string, string>()

const getStorage = (): StorageLike | null => {
  if (injectedStorage) return injectedStorage
  try {
    if (typeof globalThis !== 'undefined' && (globalThis as any).sessionStorage) {
      return (globalThis as any).sessionStorage as StorageLike
    }
  } catch {
    // Privacy-restricted browsers can throw on storage access; use memory.
  }
  return null
}

const readRaw = (): string | null => {
  try {
    const storage = getStorage()
    if (storage) return storage.getItem(RECOVERY_AUTHORIZATION_STORAGE_KEY)
  } catch {
    // Fall through to memory.
  }
  return memory.get(RECOVERY_AUTHORIZATION_STORAGE_KEY) ?? null
}

const writeRaw = (value: string): void => {
  try {
    const storage = getStorage()
    if (storage) {
      storage.setItem(RECOVERY_AUTHORIZATION_STORAGE_KEY, value)
      return
    }
  } catch {
    // Fall through to memory.
  }
  memory.set(RECOVERY_AUTHORIZATION_STORAGE_KEY, value)
}

const removeRaw = (): void => {
  try {
    const storage = getStorage()
    if (storage) storage.removeItem(RECOVERY_AUTHORIZATION_STORAGE_KEY)
  } catch {
    // Ignore; memory is cleared below.
  }
  memory.delete(RECOVERY_AUTHORIZATION_STORAGE_KEY)
}

const parseAuthorization = (raw: string | null): RecoveryAuthorization | null => {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<RecoveryAuthorization>
    if (
      parsed?.version !== 1 ||
      typeof parsed.userId !== 'string' ||
      parsed.userId.trim() === '' ||
      typeof parsed.sessionId !== 'string' ||
      parsed.sessionId.trim() === '' ||
      typeof parsed.issuedAt !== 'number' ||
      !Number.isFinite(parsed.issuedAt) ||
      typeof parsed.expiresAt !== 'number' ||
      !Number.isFinite(parsed.expiresAt) ||
      parsed.expiresAt <= parsed.issuedAt
    ) {
      return null
    }
    return parsed as RecoveryAuthorization
  } catch {
    return null
  }
}

/** Grant recovery authorization only after a successful recovery OTP verification. */
export const grantRecoveryAuthorization = (
  userId: string,
  options: { sessionId?: string; now?: number; ttlMs?: number } = {},
): void => {
  const normalizedUserId = String(userId || '').trim()
  const sessionId = String(options.sessionId || '').trim()
  if (!normalizedUserId || !sessionId) return

  const now = typeof options.now === 'number' && Number.isFinite(options.now)
    ? options.now
    : Date.now()
  const ttlMs = typeof options.ttlMs === 'number' && Number.isFinite(options.ttlMs) && options.ttlMs > 0
    ? options.ttlMs
    : RECOVERY_AUTHORIZATION_TTL_MS

  writeRaw(JSON.stringify({
    version: 1,
    userId: normalizedUserId,
    sessionId,
    issuedAt: now,
    expiresAt: now + ttlMs,
  } satisfies RecoveryAuthorization))
}

/** Read the current tab's authorization, clearing it if malformed or expired. */
export const getRecoveryAuthorization = (now = Date.now()): RecoveryAuthorization | null => {
  const authorization = parseAuthorization(readRaw())
  if (!authorization) {
    removeRaw()
    return null
  }
  if (now >= authorization.expiresAt) {
    removeRaw()
    return null
  }
  return authorization
}

/** True only when the marker exists, is unexpired, and belongs to this session user. */
export const isRecoveryAuthorized = (session: Session | null, now = Date.now()): boolean => {
  const userId = session?.user?.id
  if (!userId) return false

  const authorization = getRecoveryAuthorization(now)
  if (!authorization) return false
  if (authorization.userId !== userId) {
    removeRaw()
    return false
  }

  const sessionId = getSessionId(session)
  if (!sessionId || authorization.sessionId !== sessionId) {
    removeRaw()
    return false
  }
  return true
}

/** Single-use consume; returns true only when authorization was valid. */
export const consumeRecoveryAuthorization = (session: Session | null, now = Date.now()): boolean => {
  if (!isRecoveryAuthorized(session, now)) {
    removeRaw()
    return false
  }
  removeRaw()
  return true
}

export const clearRecoveryAuthorization = (): void => {
  removeRaw()
}

/** Test-only: inject an isolated storage implementation. */
export const _setRecoveryAuthorizationStorageForTests = (storage: StorageLike | null): void => {
  injectedStorage = storage
}

/** Test-only: reset module storage state. */
export const _resetRecoveryAuthorizationForTests = (): void => {
  injectedStorage = null
  memory.clear()
}
