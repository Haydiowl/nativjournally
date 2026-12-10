/**
 * Sanitize post-auth redirect targets.
 * - Only allow same-origin absolute paths.
 * - Reject protocol-relative URLs ("//evil.com"), backslashes, and control chars.
 * - Reject auth/callback routes to avoid loops.
 */
const AUTH_ROUTE_PREFIXES = [
  '/signin',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/verify-recovery',
  '/auth/callback',
]

export const sanitizeRedirect = (value: unknown, fallback = '/dashboard'): string => {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  if (!trimmed) return fallback
  // Must be a same-origin path, not protocol-relative or backslash-based.
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback
  if (trimmed.includes('\\')) return fallback
  // Disallow control characters / obvious header-injection chars.
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return fallback
  // Avoid redirect loops into auth flows.
  if (AUTH_ROUTE_PREFIXES.some((p) => trimmed === p || trimmed.startsWith(`${p}?`) || trimmed.startsWith(`${p}/`) || trimmed.startsWith(`${p}#`))) {
    return fallback
  }
  return trimmed
}
