import type { getSupabaseClient } from '../supabase/client'
import type { getAuthSession, getSession, subscribeSession } from '../session'
import { clearRecoveryAuthorization } from './recoveryAuthorization'
import { sanitizeRedirect } from './safeRedirect'

export const safeNext = (value: string | null): string => sanitizeRedirect(value, '/dashboard')

export type AuthCallbackDeps = {
  navigate: (to: string, opts?: { replace?: boolean }) => void
  getLocationHref: () => string
  getSupabaseClient: typeof getSupabaseClient
  getAuthSession: typeof getAuthSession
  getSession: typeof getSession
  subscribeSession: typeof subscribeSession
  setProcessing: (v: boolean) => void
  setError: (msg: string | null) => void
  waitTimeoutMs?: number
}

/**
 * Callback processor for AuthCallback: exchanges/verifies link credentials,
 * waits for session propagation, and routes to the correct destination.
 * (No token/code values are exposed in user-facing errors.)
 */
export const processAuthCallback = async (deps: AuthCallbackDeps): Promise<void> => {
  const {
    navigate,
    getLocationHref,
    getSupabaseClient: getClient,
    getAuthSession: getAuthSessionFn,
    getSession: getSessionFn,
    subscribeSession: subscribeSessionFn,
    setProcessing,
    setError,
    waitTimeoutMs = 1500,
  } = deps

  const url = new URL(getLocationHref())
  const params = url.searchParams
  const hashParams = new URLSearchParams(url.hash.startsWith('#') ? url.hash.slice(1) : url.hash)
  const errDesc = params.get('error_description') || hashParams.get('error_description') || params.get('error') || hashParams.get('error')
  const errCode = params.get('error_code') || hashParams.get('error_code')
  const code = params.get('code')
  const tokenHash = params.get('token_hash') || hashParams.get('token_hash')
  const type = params.get('type') || hashParams.get('type')
  const rawNext = params.get('next')
  const next = safeNext(rawNext)

  const fail = (msg: string) => { setError(msg); setProcessing(false) }

  if (errDesc || errCode) {
    const lower = `${errCode || ''} ${errDesc || ''}`.toLowerCase()
    if (lower.includes('expired') || lower.includes('otp_expired')) {
      fail('This link has expired. Please request a new one.')
    } else if (lower.includes('invalid') || lower.includes('access_denied')) {
      fail('This link is invalid or can no longer be used. Please request a new one.')
    } else {
      fail(decodeURIComponent(errDesc || 'This authentication link could not be processed.'))
    }
    return
  }

  const waitForSession = () => new Promise<void>((resolve) => {
    let done = false
    const finish = () => { if (done) return; done = true; unsub(); resolve() }
    const check = () => {
      const state = getSessionFn()
      if (state === 'active' || state === 'signedout') finish()
    }
    const unsub = subscribeSessionFn(check)
    check()
    setTimeout(finish, waitTimeoutMs)
  })

  const isRecoveryIntent = (t: string | null, rawNextValue: string | null) =>
    t === 'recovery' || rawNextValue === '/reset-password'

  try {
    const supabase = getClient()

    // Some recovery/confirmation flows arrive as implicit hash tokens.
    const accessToken = hashParams.get('access_token') || params.get('access_token')
    const refreshToken = hashParams.get('refresh_token') || params.get('refresh_token')

    if (code) {
      // PKCE authorization code exchange (signup confirmation, recovery, magic-link PKCE when configured).
      const { error: exErr } = await supabase.auth.exchangeCodeForSession(code)
      if (exErr) {
        await waitForSession()
        const existing = getAuthSessionFn()
        if (!existing) {
          const msg = (exErr.message || '').toLowerCase()
          if (msg.includes('expired') || msg.includes('otp_expired')) fail('This link has expired. Please request a new one.')
          else if (msg.includes('code verifier') || msg.includes('pkce')) fail('This link could not be verified in this browser session (missing or mismatched security verifier). Open the link in the same browser where you requested it, or request a new one.')
          else if (msg.includes('invalid') || msg.includes('already') || msg.includes('used')) fail('This link is invalid, has expired, or has already been used. Please request a new one.')
          else if (msg.includes('network') || msg.includes('fetch')) fail('Network error while completing authentication. Check your connection and try again.')
          else fail(exErr.message || 'Could not complete authentication.')
          return
        }
      }
    } else if (tokenHash && type) {
      // Token-hash / OTP email verification flows (format depends on Supabase email template/config).
      const allowed = new Set(['signup', 'invite', 'magiclink', 'recovery', 'email_change', 'email'])
      if (!allowed.has(type)) {
        fail('This authentication link type is not supported. Please request a new link.')
        return
      }
      const { error: otpErr } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as any })
      if (otpErr) {
        await waitForSession()
        const existing = getAuthSessionFn()
        if (!existing) {
          const msg = (otpErr.message || '').toLowerCase()
          if (msg.includes('expired') || msg.includes('otp_expired')) fail('This link has expired. Please request a new one.')
          else if (msg.includes('invalid') || msg.includes('already') || msg.includes('used')) fail('This link is invalid, has expired, or has already been used. Please request a new one.')
          else if (msg.includes('network') || msg.includes('fetch')) fail('Network error while completing authentication. Check your connection and try again.')
          else fail(otpErr.message || 'Could not complete authentication.')
          return
        }
      }
    } else if (accessToken && refreshToken) {
      const { error: setErr } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
      if (setErr) {
        await waitForSession()
        const existing = getAuthSessionFn()
        if (!existing) {
          const msg = (setErr.message || '').toLowerCase()
          if (msg.includes('expired')) fail('This link has expired. Please request a new one.')
          else if (msg.includes('invalid') || msg.includes('already') || msg.includes('used')) fail('This link is invalid, has expired, or has already been used. Please request a new one.')
          else fail(setErr.message || 'Could not complete authentication.')
          return
        }
      }
    } else {
      // No explicit code/token_hash: allow detectSessionInUrl / hash-based flows to settle.
      await supabase.auth.getSession()
    }

    await waitForSession()

    const session = getAuthSessionFn()
    if (isRecoveryIntent(type, rawNext)) {
      if (session) {
        // Legacy link recovery does not grant OTP recovery authorization.
        // The user must verify a recovery code before /reset-password unlocks.
        clearRecoveryAuthorization()
        navigate('/reset-password', { replace: true })
        return
      }
      // Recovery intent but no recovery session established.
      fail('This password reset link is invalid, has expired, or could not be completed. Please request a new recovery code.')
      return
    }

    if (session) {
      // Signup confirmation or other callback success must not inherit a
      // recovery authorization from an earlier flow.
      clearRecoveryAuthorization()
      navigate(next, { replace: true })
      return
    }

    // Some confirmation flows may complete without establishing a browser session in this client.
    navigate('/verify-email', { replace: true })
  } catch (e: any) {
    const msg = String(e?.message || '')
    if (msg.includes('Supabase client configuration')) {
      fail(msg)
    } else if (msg.toLowerCase().includes('network') || msg.toLowerCase().includes('fetch')) {
      fail('Network error while processing this authentication link. Check your connection and try again.')
    } else {
      fail('Could not process this authentication link. Please request a new one.')
    }
  }
}
