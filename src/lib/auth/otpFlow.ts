import type { SupabaseClient } from '@supabase/supabase-js'
import { classifyOtpError, extractOtpDigits, isOtpComplete, normalizeEmail, normalizeOtp, type OtpFlow } from './otp'
import { mapAuthError } from './helpers'

export type OtpActionResult = {
  ok: boolean
  error?: string
  errorKind?: ReturnType<typeof classifyOtpError>['kind']
  session?: any
  needsSession?: boolean
}

export const getOtpVerifyType = (flow: OtpFlow): 'email' | 'recovery' => flow === 'signup' ? 'email' : 'recovery'

export async function requestSignupOtp(
  supabase: SupabaseClient,
  email: string,
  password: string,
  options?: { emailRedirectTo?: string },
): Promise<OtpActionResult & { confirmationRequired?: boolean; existingIdentity?: boolean }> {
  const normalizedEmail = normalizeEmail(email)
  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password,
    ...(options?.emailRedirectTo ? { options: { emailRedirectTo: options.emailRedirectTo } } : {}),
  })
  if (error) {
    const mapped = classifyOtpError(error)
    return { ok: false, error: mapAuthError(error), errorKind: mapped.kind }
  }
  const identities = Array.isArray((data.user as any)?.identities) ? (data.user as any).identities : []
  if (data.user && identities.length === 0) {
    return { ok: true, existingIdentity: true, confirmationRequired: false }
  }
  if (data.session) {
    return { ok: true, session: data.session, confirmationRequired: false }
  }
  return { ok: true, confirmationRequired: true }
}

export async function resendSignupOtp(supabase: SupabaseClient, email: string, emailRedirectTo?: string): Promise<OtpActionResult> {
  const normalizedEmail = normalizeEmail(email)
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: normalizedEmail,
    ...(emailRedirectTo ? { options: { emailRedirectTo } } : {}),
  })
  if (error) {
    const mapped = classifyOtpError(error)
    return { ok: false, error: mapped.message, errorKind: mapped.kind }
  }
  return { ok: true }
}

export async function requestRecoveryOtp(supabase: SupabaseClient, email: string, redirectTo?: string): Promise<OtpActionResult> {
  const normalizedEmail = normalizeEmail(email)
  const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, redirectTo ? { redirectTo } : undefined)
  if (error) {
    const mapped = classifyOtpError(error)
    return { ok: false, error: mapped.message, errorKind: mapped.kind }
  }
  return { ok: true }
}

export async function verifyEmailOtp(supabase: SupabaseClient, flow: OtpFlow, email: string, token: string): Promise<OtpActionResult> {
  const normalizedEmail = normalizeEmail(email)
  const digits = extractOtpDigits(token)
  if (!normalizedEmail) {
    return { ok: false, error: 'Email address is required.', errorKind: 'invalid' }
  }
  if (digits.length !== 6) {
    return { ok: false, error: 'Enter the complete 6-digit code.', errorKind: 'invalid' }
  }
  const type = getOtpVerifyType(flow)
  const { data, error } = await supabase.auth.verifyOtp({ email: normalizedEmail, token: digits, type })
  if (error) {
    const mapped = classifyOtpError(error)
    return { ok: false, error: mapped.message, errorKind: mapped.kind }
  }
  return { ok: true, session: data?.session ?? null }
}

export const getExistingIdentitySignupRedirect = (email: string, from?: unknown) => ({
  to: '/verify-email',
  replace: true as const,
  state: {
    email: email.trim(),
    ...(from ? { from } : {}),
    info: 'If an account can be created with this email, a verification code will be sent. If you already have an account, sign in or reset your password.',
  },
})
