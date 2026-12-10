import type { SupabaseClient } from '@supabase/supabase-js'
import { sanitizeRedirect } from './safeRedirect'

export type OAuthActionResult = {
  ok: boolean
  error?: string
  /** When true, the browser is expected to navigate away to the provider. */
  redirecting?: boolean
}

export const getGoogleOAuthRedirectTo = (origin: string, nextPath?: string | null): string => {
  const safeNext = sanitizeRedirect(nextPath, '/dashboard')
  const base = origin.replace(/\/$/, '')
  return `${base}/auth/callback?next=${encodeURIComponent(safeNext)}`
}

export async function requestGoogleOAuth(
  supabase: SupabaseClient,
  options: { redirectTo: string },
): Promise<OAuthActionResult> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: options.redirectTo,
    },
  })

  if (error) {
    const msg = (error.message || '').toLowerCase()
    if (msg.includes('provider is not enabled') || msg.includes('unsupported provider')) {
      return { ok: false, error: 'Google sign-in is not available right now. Please use email and password.' }
    }
    return { ok: false, error: error.message || 'Could not start Google sign-in. Please try again.' }
  }

  // Supabase may return a URL for manual navigation in some environments.
  if (data?.url && typeof window !== 'undefined') {
    window.location.assign(data.url)
  }
  return { ok: true, redirecting: true }
}
