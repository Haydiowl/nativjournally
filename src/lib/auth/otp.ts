export type OtpFlow = 'signup' | 'recovery'

export const OTP_LENGTH = 6
export const OTP_RESEND_COOLDOWN_SEC = 60

export const maskEmail = (email: string): string => {
  const trimmed = (email || '').trim()
  const at = trimmed.indexOf('@')
  if (at <= 0) return trimmed || 'your email address'
  const local = trimmed.slice(0, at)
  const domain = trimmed.slice(at + 1)
  if (local.length <= 2) return `${local[0] || '*'}*@${domain}`
  return `${local[0]}${'*'.repeat(Math.min(local.length - 2, 5))}${local[local.length - 1]}@${domain}`
}

export const normalizeEmail = (value: string): string => (value || '').trim().toLowerCase()

export const extractOtpDigits = (value: string): string => (value || '').replace(/\D/g, '')

// UI/input helper: caps at 6 digits for display.
export const normalizeOtp = (value: string): string => extractOtpDigits(value).slice(0, OTP_LENGTH)

// Verification helper: exactly 6 digits, no silent truncation of extra digits.
export const isOtpComplete = (value: string): boolean => extractOtpDigits(value).length === OTP_LENGTH

export type OtpErrorKind = 'invalid' | 'expired' | 'used' | 'rate_limit' | 'network' | 'config' | 'unknown'

export const classifyOtpError = (error: { message?: string; status?: number; code?: string } | null | undefined): { kind: OtpErrorKind; message: string } => {
  if (!error) return { kind: 'unknown', message: 'Something went wrong. Please try again.' }
  const msg = String(error.message || '')
  const lower = msg.toLowerCase()
  const code = String((error as any).code || '').toLowerCase()
  const status = (error as any).status

  if (status === 429 || code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('over_email_send_rate_limit')) {
    return { kind: 'rate_limit', message: 'Too many attempts. Please wait before requesting another code.' }
  }
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('failed to fetch')) {
    return { kind: 'network', message: 'Network error. Check your connection and try again.' }
  }
  if (lower.includes('supabase client configuration')) {
    return { kind: 'config', message: msg }
  }

  // Supabase may return an ambiguous combined message; do not claim "expired"
  // when it may be invalid, or "invalid" when it may be expired.
  if (lower.includes('token has expired or is invalid') || lower.includes('invalid or has expired')) {
    return { kind: 'invalid', message: 'This code is invalid or has expired. Please request a new code.' }
  }
  if (code === 'otp_expired' || lower.includes('otp_expired') || lower.includes('has expired') || lower.includes('expired')) {
    return { kind: 'expired', message: 'This code has expired. Please request a new code.' }
  }
  if (lower.includes('already been used') || lower.includes('already used') || lower.includes('token has been used')) {
    return { kind: 'used', message: 'This code has already been used. Please request a new code.' }
  }
  if (code === 'otp_disabled') {
    return { kind: 'invalid', message: 'This code cannot be used. Please request a new code.' }
  }
  if (lower.includes('invalid')) {
    return { kind: 'invalid', message: 'The code you entered is invalid. Please check and try again.' }
  }
  return { kind: 'unknown', message: msg || 'Something went wrong. Please try again.' }
}

export const getOtpFlowTitle = (flow: OtpFlow): string => flow === 'signup' ? 'Verify your email' : 'Verify recovery code'

export const getOtpFlowDescription = (_flow: OtpFlow): string => 'Enter the verification code sent to'

export const getOtpVerifyButtonLabel = (flow: OtpFlow): string => flow === 'signup' ? 'Verify email' : 'Verify code'

export const getOtpResendLabel = (flow: OtpFlow): string => 'Resend code'
