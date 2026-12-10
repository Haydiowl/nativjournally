import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import FigmaAuthShell from '../components/auth/FigmaAuthShell'
import { getSupabaseClient } from '../lib/supabase/client'
import { classifyOtpError } from '../lib/auth/otp'
import { clearRecoveryAuthorization } from '../lib/auth/recoveryAuthorization'

/**
 * Password recovery: requests a numeric recovery code by email (OTP flow).
 * Preserves Figma auth design system and existing anti-enumeration/rate-limit behavior.
 */
const RESET_COOLDOWN_SEC = 60

const ForgotPassword: React.FC = () => {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const submittingRef = useRef(false)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submittingRef.current || cooldown > 0) return
    setError(null)
    const emailTrimmed = email.trim()
    if (!emailTrimmed) { setError('Email address is required.'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) { setError('Enter a valid email address.'); return }
    submittingRef.current = true
    setLoading(true)
    // Requesting a new recovery code invalidates any earlier authorization.
    clearRecoveryAuthorization()
    try {
      const supabase = getSupabaseClient()
      const { error: err } = await supabase.auth.resetPasswordForEmail(emailTrimmed, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      })
      if (err) {
        const mapped = classifyOtpError(err)
        if (mapped.kind === 'rate_limit') {
          setError('Too many requests. Please wait before trying again.')
          setCooldown(RESET_COOLDOWN_SEC)
          return
        }
        if (mapped.kind === 'network' || mapped.kind === 'config') {
          setError(mapped.message)
          return
        }
        // Do not navigate on unexpected failure; show clear error.
        setError(mapped.message || 'Unable to send verification code. Please try again.')
        return
      }
      setSent(true)
      setCooldown(RESET_COOLDOWN_SEC)
      navigate('/verify-recovery', { replace: true, state: { email: emailTrimmed, pending: true } })
    } catch (err: any) {
      const mapped = classifyOtpError(err)
      setError(mapped.kind === 'config' ? mapped.message : 'Network error. Check your connection and try again.')
    } finally {
      submittingRef.current = false
      setLoading(false)
    }
  }

  const fontUi = { fontFamily: '"Google Sans Flex", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif' } as const

  return (
    <FigmaAuthShell>
      <div className="flex w-full flex-col" style={{ gap: 24 }}>
        <div className="flex w-full flex-col" style={{ gap: 12 }}>
          <h1 style={{ ...fontUi, margin: 0, fontWeight: 600, fontSize: 40, lineHeight: '41px', letterSpacing: 0, color: '#FFFFFF', textAlign: 'left' }}>Forgot password</h1>
          <p style={{ ...fontUi, margin: 0, fontWeight: 400, fontSize: 18, lineHeight: '22px', letterSpacing: 0, color: '#727272', textAlign: 'left' }}>We&apos;ll send a verification code to your email</p>
        </div>

        {sent ? (
          <div className="flex w-full flex-col" style={{ gap: 20 }}>
            <div role="status" style={{ ...fontUi, borderRadius: 12, border: '1px solid rgba(74, 222, 128, 0.25)', background: 'rgba(74, 222, 128, 0.08)', color: '#86EFAC', fontSize: 14, lineHeight: '20px', padding: '12px 14px' }}>
              If an account exists for <strong style={{ color: '#DCFCE7' }}>{email}</strong>, you&apos;ll receive a verification code shortly.
            </div>
            <Link to="/verify-recovery" state={{ email: email.trim(), pending: true }} className="flex w-full items-center justify-center" style={{ ...fontUi, height: 48, borderRadius: 30, background: '#0088FF', border: 'none', padding: 10, gap: 10, textDecoration: 'none' }}>
              <span style={{ fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#FFFFFF' }}>Enter verification code</span>
            </Link>
            <div className="flex w-full flex-col" style={{ gap: 12 }}>
              <button type="button" onClick={() => { setSent(false); setCooldown(0) }} className="flex w-full items-center justify-center" style={{ ...fontUi, height: 48, borderRadius: 40, background: '#161616', border: '1px solid rgba(98, 98, 98, 0.15)', padding: '10px 16px', gap: 10, cursor: 'pointer' }}>
                <span style={{ fontWeight: 500, fontSize: 14, lineHeight: '18px', color: '#FFFFFF' }}>Use a different email</span>
              </button>
              <p style={{ ...fontUi, margin: 0, fontSize: 14, lineHeight: '18px', color: '#727272' }}>
                Remember your password?{' '}
                <Link to="/signin" style={{ color: '#0088FF', fontWeight: 500, textDecoration: 'none' }}>Sign in</Link>
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="flex w-full flex-col" style={{ gap: 20 }} noValidate>
            <div className="flex w-full flex-col" style={{ gap: 8 }}>
              <label htmlFor="forgot-email" style={{ ...fontUi, fontWeight: 400, fontSize: 16, lineHeight: '18px', color: '#AFAFAF', textAlign: 'left' }}>Email address</label>
              <div className="flex w-full items-center" style={{ height: 48, borderRadius: 40, background: '#161616', border: '1px solid rgba(98, 98, 98, 0.15)', padding: '10px 16px', gap: 10, boxSizing: 'border-box' }}>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  placeholder="Your email address"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  disabled={loading}
                  required
                  className="figma-auth-input h-full w-full min-w-0 bg-transparent outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  style={{ ...fontUi, fontWeight: 400, fontSize: 15, lineHeight: '18px' }}
                />
              </div>
            </div>

            {error && (
              <div role="alert" style={{ ...fontUi, borderRadius: 12, border: '1px solid rgba(248, 113, 113, 0.3)', background: 'rgba(248, 113, 113, 0.08)', color: '#FCA5A5', fontSize: 14, lineHeight: '20px', padding: '10px 14px' }}>{error}</div>
            )}

            <div className="flex w-full flex-col" style={{ gap: 16 }}>
              <button type="submit" disabled={loading || cooldown > 0} className="flex w-full items-center justify-center disabled:cursor-not-allowed disabled:opacity-60" style={{ ...fontUi, height: 48, borderRadius: 30, background: '#0088FF', border: 'none', padding: 10, gap: 10, cursor: loading || cooldown > 0 ? 'not-allowed' : 'pointer' }}>
                {loading ? (
                  <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
                ) : (
                  <span style={{ fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#FFFFFF' }}>{cooldown > 0 ? `Try again in ${cooldown}s` : 'Send verification code'}</span>
                )}
              </button>
              <p style={{ ...fontUi, margin: 0, fontSize: 14, lineHeight: '18px', color: '#727272' }}>
                Remember your password?{' '}
                <Link to="/signin" style={{ color: '#0088FF', fontWeight: 500, textDecoration: 'none' }}>Sign in</Link>
              </p>
            </div>
          </form>
        )}
      </div>
    </FigmaAuthShell>
  )
}

export default ForgotPassword
