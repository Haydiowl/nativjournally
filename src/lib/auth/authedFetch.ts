import { getSupabaseClient } from '../supabase/client'

export class AuthSessionRequiredError extends Error {
  readonly code = 'AUTH_SESSION_REQUIRED'
  constructor(message = 'Authentication required. Sign in to continue.') {
    super(message)
    this.name = 'AuthSessionRequiredError'
  }
}

export class AccountBlockedError extends Error {
  readonly code: 'ACCOUNT_SUSPENDED' | 'ACCOUNT_DELETED'
  constructor(code: 'ACCOUNT_SUSPENDED' | 'ACCOUNT_DELETED', message?: string) {
    super(message || (code === 'ACCOUNT_SUSPENDED' ? 'This account is suspended.' : 'This account is not available.'))
    this.name = 'AccountBlockedError'
    this.code = code
  }
}

/**
 * Authenticated fetch for B1-protected user API routes.
 * - Obtains the current access token from Supabase (source of truth).
 * - Attaches Authorization: Bearer <access_token>.
 * - Preserves existing headers, body, method, signal and other RequestInit.
 * - Fails clearly when no session/token exists. No retries.
 * - D3: on 403 ACCOUNT_SUSPENDED/ACCOUNT_DELETED, signs out and throws.
 */
export const authedFetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
  const supabase = getSupabaseClient()
  const { data: { session } } = await supabase.auth.getSession()
  const token = session?.access_token
  if (!token) {
    throw new AuthSessionRequiredError()
  }
  const headers = new Headers(init.headers ?? undefined)
  headers.set('Authorization', `Bearer ${token}`)
  const res = await fetch(input, { ...init, headers })
  if (res.status === 403) {
    try {
      const body = await res.clone().json()
      if (body?.code === 'ACCOUNT_SUSPENDED' || body?.code === 'ACCOUNT_DELETED') {
        const { signOut } = await import('../session')
        await signOut()
        throw new AccountBlockedError(body.code, body.error)
      }
    } catch (e) {
      if (e instanceof AccountBlockedError) throw e
      // ignore parse/other errors and return original response
    }
  }
  return res
}
