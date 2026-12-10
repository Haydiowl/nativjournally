import type { Session } from '@supabase/supabase-js'
import {
  clearRecoveryAuthorization,
  consumeRecoveryAuthorization,
  isRecoveryAuthorized,
} from './recoveryAuthorization'

export type PasswordUpdateError = {
  message?: string
  status?: number
} | null

export type PasswordResetDeps = {
  getSession: () => Session | null
  updateUser: (attributes: { password: string }) => Promise<{ error: PasswordUpdateError }>
  now?: () => number
}

export type PasswordResetResult = {
  ok: boolean
  error?: string
  reason?: 'no_session' | 'not_authorized' | 'update_failed'
}

export const RECOVERY_AUTHORIZATION_REQUIRED_MESSAGE =
  'Password reset requires a verified recovery code. Verify your recovery code to continue.'

/**
 * Guard used by both the reset screen render and the submit handler.
 * An ordinary authenticated session, a signup-verification session, or a
 * direct route visit has no recovery marker and is therefore rejected.
 */
export const authorizeRecoveryPasswordUpdate = (
  session: Session | null,
  now = Date.now(),
): PasswordResetResult => {
  if (!session?.user?.id) {
    return {
      ok: false,
      reason: 'no_session',
      error: 'This recovery session is invalid or has expired. Please request a new recovery code.',
    }
  }

  if (!isRecoveryAuthorized(session, now)) {
    return {
      ok: false,
      reason: 'not_authorized',
      error: RECOVERY_AUTHORIZATION_REQUIRED_MESSAGE,
    }
  }

  return { ok: true }
}

const isSessionInvalidError = (error: PasswordUpdateError): boolean => {
  if (!error) return false
  const message = String(error.message || '').toLowerCase()
  return (
    error.status === 401 ||
    message.includes('auth session missing') ||
    message.includes('session missing') ||
    message.includes('jwt expired') ||
    message.includes('invalid jwt') ||
    message.includes('token has expired')
  )
}

/**
 * The only application path that should call `updateUser({ password })` for
 * recovery. It re-checks authorization immediately before the Supabase call,
 * so invoking this handler directly without a valid recovery marker cannot
 * update a password.
 */
export const submitRecoveryPasswordUpdate = async (
  password: string,
  deps: PasswordResetDeps,
): Promise<PasswordResetResult> => {
  const now = deps.now ? deps.now() : Date.now()
  const session = deps.getSession()
  const authorization = authorizeRecoveryPasswordUpdate(session, now)
  if (!authorization.ok) return authorization

  const { error } = await deps.updateUser({ password })

  if (error) {
    if (isSessionInvalidError(error)) {
      clearRecoveryAuthorization()
      return {
        ok: false,
        reason: 'update_failed',
        error: 'This recovery session is invalid or has expired. Please request a new recovery code.',
      }
    }
    return {
      ok: false,
      reason: 'update_failed',
      error: error.message || 'Could not update password. Please try again.',
    }
  }

  // Single-use: consume only after a successful update.
  consumeRecoveryAuthorization(session)
  return { ok: true }
}
