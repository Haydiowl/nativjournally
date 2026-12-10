import type { Session } from '@supabase/supabase-js'

export const isEmailVerified = (session: Session | null): boolean => {
  if (!session?.user) return false
  const u = session.user as any
  return Boolean(u.email_confirmed_at || u.confirmed_at)
}

export const getUserEmail = (session: Session | null): string | null => {
  return session?.user?.email ?? null
}

export const siteOrigin = (): string => {
  if (typeof window !== 'undefined' && window.location?.origin) return window.location.origin
  return ''
}

export const authRedirectUrl = (path: string): string => `${siteOrigin()}${path}`

type AuthErrorLike = { message?: string; status?: number; code?: string } | null | undefined

/** Detect Supabase's unconfirmed-email sign-in response only. */
export const isUnconfirmedEmailSignInError = (error: AuthErrorLike): boolean => {
  if (!error) return false
  const code = String((error as any).code || '').toLowerCase()
  if (code === 'email_not_confirmed') return true
  const msg = String(error.message || '').toLowerCase()
  // Be specific: do not classify "phone not confirmed" or generic invalid errors.
  return msg.includes('email not confirmed')
}

export const getUnverifiedSignInRedirect = (email: string, from?: unknown) => ({
  to: '/verify-email',
  replace: true as const,
  state: {
    email: email.trim(),
    ...(from ? { from } : {}),
    info: 'Your email address is not verified yet. Enter the 6-digit code sent to your email, or request a new code.',
  },
})

export const mapAuthError = (error: AuthErrorLike): string => {
  if (!error) return 'Something went wrong. Please try again.'
  const msg = (error.message || '').toLowerCase()
  if (isUnconfirmedEmailSignInError(error)) return 'Please verify your email address before signing in.'
  if (msg.includes('invalid login credentials')) return 'Invalid email or password.'
  if (msg.includes('user already registered')) return 'An account with this email may already exist. Try signing in or resetting your password.'
  if (msg.includes('password should be at least')) return error.message || 'Password does not meet the minimum requirements.'
  if (msg.includes('rate limit') || msg.includes('too many requests')) return 'Too many attempts. Please wait a moment and try again.'
  if (msg.includes('network') || msg.includes('fetch')) return 'Network error. Check your connection and try again.'
  // Only classify as link/token expiry-invalid when the message clearly refers to that context.
  if (
    msg.includes('token has expired or is invalid') ||
    msg.includes('otp_expired') ||
    ((msg.includes('expired') || msg.includes('invalid')) && (msg.includes('link') || msg.includes('token') || msg.includes('otp') || msg.includes('code')))
  ) {
    return error.message || 'This link is invalid or has expired.'
  }
  return error.message || 'Something went wrong. Please try again.'
}
