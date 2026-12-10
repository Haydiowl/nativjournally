import React, { useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import FigmaAuthShell from '../components/auth/FigmaAuthShell'
import { getSupabaseClient } from '../lib/supabase/client'
import { mapAuthError } from '../lib/auth/helpers'
import { clearRecoveryAuthorization } from '../lib/auth/recoveryAuthorization'
import { getExistingIdentitySignupRedirect, requestSignupOtp } from '../lib/auth/otpFlow'
import { getGoogleOAuthRedirectTo, requestGoogleOAuth } from '../lib/auth/oauth'
import { sanitizeRedirect } from '../lib/auth/safeRedirect'

const getRedirectTo = (location: ReturnType<typeof useLocation>): string => {
  const params = new URLSearchParams(location.search)
  const q = params.get('redirect')
  const from = (location.state as any)?.from?.pathname
  return sanitizeRedirect(from, '') || sanitizeRedirect(q, '') || '/dashboard'
}

/**
 * Phase C: Sign-up screen derived from approved Figma sign-in visual system (1478:2).
 * Same layout/background/branding/typography/colors/inputs/buttons/spacing; content adapted for registration.
 * Existing registration flow preserved (email, password, confirm; no full name in current implementation).
 */
const SignUp: React.FC = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTo = getRedirectTo(location)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const submittingRef = useRef(false)
  const googleSubmittingRef = useRef(false)

  const validate = () => {
    const errs: Record<string, string> = {}
    const e = email.trim()
    if (!e) errs.email = 'Email address is required.'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) errs.email = 'Enter a valid email address.'
    if (!password) errs.password = 'Password is required.'
    else if (password.length < 6) errs.password = 'Password must be at least 6 characters.'
    if (!confirm) errs.confirm = 'Please confirm your password.'
    else if (password !== confirm) errs.confirm = 'Passwords do not match.'
    setFieldErrors(errs)
    return Object.keys(errs).length === 0
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submittingRef.current) return
    setError(null)
    if (!validate()) return
    submittingRef.current = true
    setLoading(true)
    try {
      const supabase = getSupabaseClient()
      const result = await requestSignupOtp(supabase, email.trim(), password, {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      })
      if (!result.ok) {
        setError(result.error || 'Could not create account. Please try again.')
        return
      }
      // A signup attempt (including a signup-verification session) must not
      // inherit a recovery authorization from an earlier flow.
      clearRecoveryAuthorization()
      if (result.existingIdentity) {
        const redirect = getExistingIdentitySignupRedirect(email, (location.state as any)?.from)
        navigate(redirect.to, { replace: redirect.replace, state: redirect.state })
        return
      }
      if (result.session) {
        navigate(redirectTo, { replace: true })
        return
      }
      // Email confirmation required (or no immediate session)
      navigate('/verify-email', { replace: true, state: { email: email.trim(), from: (location.state as any)?.from } })
    } catch (err: any) {
      setError(err?.message?.includes('Supabase client configuration') ? err.message : 'Network error. Check your connection and try again.')
    } finally {
      submittingRef.current = false
      setLoading(false)
    }
  }

  const onGoogleSignIn = async () => {
    if (googleSubmittingRef.current || submittingRef.current || loading) return
    googleSubmittingRef.current = true
    setError(null)
    setGoogleLoading(true)
    try {
      const supabase = getSupabaseClient()
      const redirectToUrl = getGoogleOAuthRedirectTo(window.location.origin, redirectTo)
      const result = await requestGoogleOAuth(supabase, { redirectTo: redirectToUrl })
      if (!result.ok) {
        setError(result.error || 'Could not start Google sign-in. Please try again.')
        googleSubmittingRef.current = false
        setGoogleLoading(false)
      }
      // On success, Supabase/browser navigates away; keep loading state.
    } catch (err: any) {
      setError(err?.message?.includes('Supabase client configuration') ? err.message : 'Could not start Google sign-in. Please try again.')
      googleSubmittingRef.current = false
      setGoogleLoading(false)
    }
  }

  const fontUi = { fontFamily: '"Google Sans Flex", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif' } as const

  const labelStyle = { ...fontUi, fontWeight: 400, fontSize: 16, lineHeight: '18px', color: '#AFAFAF', textAlign: 'left' as const }
  const fieldStyle = { height: 48, borderRadius: 40, background: '#161616', border: '1px solid rgba(98, 98, 98, 0.15)', padding: '10px 16px', gap: 10, boxSizing: 'border-box' as const }
  const inputStyle = { ...fontUi, fontWeight: 400, fontSize: 15, lineHeight: '18px' }

  return (
    <FigmaAuthShell>
      <div className="flex w-full flex-col" style={{ gap: 24 }}>
        {/* Heading */}
        <div className="flex w-full flex-col" style={{ gap: 12 }}>
          <h1 style={{ ...fontUi, margin: 0, fontWeight: 600, fontSize: 40, lineHeight: '41px', letterSpacing: 0, color: '#FFFFFF', textAlign: 'left' }}>
            Create account
          </h1>
          <p style={{ ...fontUi, margin: 0, fontWeight: 400, fontSize: 18, lineHeight: '22px', letterSpacing: 0, color: '#727272', textAlign: 'left' }}>
            Start tracking your trades with Monovies
          </p>
        </div>

        {/* Form */}
        <form onSubmit={onSubmit} className="flex w-full flex-col" style={{ gap: 20 }} noValidate>
          <div className="flex w-full flex-col" style={{ gap: 12 }}>
            {/* Email */}
            <div className="flex w-full flex-col" style={{ gap: 8 }}>
              <label htmlFor="signup-email" style={labelStyle}>Email address</label>
              <div className="flex w-full items-center" style={fieldStyle}>
                <input id="signup-email" type="email" autoComplete="email" placeholder="Your email address" value={email} onChange={e => setEmail(e.target.value)} disabled={loading} required aria-invalid={!!fieldErrors.email} aria-describedby={fieldErrors.email ? 'signup-email-error' : undefined} className="figma-auth-input h-full w-full min-w-0 bg-transparent outline-none disabled:cursor-not-allowed disabled:opacity-50" style={inputStyle} />
              </div>
              {fieldErrors.email && <p id="signup-email-error" style={{ ...fontUi, margin: 0, fontSize: 12, lineHeight: '16px', color: '#F87171' }}>{fieldErrors.email}</p>}
            </div>

            {/* Password */}
            <div className="flex w-full flex-col" style={{ gap: 8 }}>
              <label htmlFor="signup-password" style={labelStyle}>Password</label>
              <div className="flex w-full items-center" style={fieldStyle}>
                <input id="signup-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Create a password" value={password} onChange={e => setPassword(e.target.value)} disabled={loading} required aria-invalid={!!fieldErrors.password} aria-describedby={fieldErrors.password ? 'signup-password-error' : 'signup-password-hint'} className="figma-auth-input h-full w-full min-w-0 bg-transparent outline-none disabled:cursor-not-allowed disabled:opacity-50" style={inputStyle} />
                <button type="button" onClick={() => setShowPassword(v => !v)} className="flex shrink-0 items-center justify-center disabled:opacity-50" aria-label={showPassword ? 'Hide password' : 'Show password'} style={{ width: 16, height: 16, padding: 0, background: 'transparent', border: 'none', cursor: 'pointer' }}>
                  <img src="/images/auth/eye-slash.svg" alt="" aria-hidden="true" style={{ width: 16, height: 16, display: 'block', opacity: showPassword ? 0.7 : 1 }} />
                </button>
              </div>
              {fieldErrors.password ? (
                <p id="signup-password-error" style={{ ...fontUi, margin: 0, fontSize: 12, lineHeight: '16px', color: '#F87171' }}>{fieldErrors.password}</p>
              ) : (
                <p id="signup-password-hint" style={{ ...fontUi, margin: 0, fontSize: 12, lineHeight: '16px', color: '#727272' }}>Use at least 6 characters.</p>
              )}
            </div>

            {/* Confirm password */}
            <div className="flex w-full flex-col" style={{ gap: 8 }}>
              <label htmlFor="signup-confirm" style={labelStyle}>Confirm password</label>
              <div className="flex w-full items-center" style={fieldStyle}>
                <input id="signup-confirm" type={showConfirm ? 'text' : 'password'} autoComplete="new-password" placeholder="Re-enter your password" value={confirm} onChange={e => setConfirm(e.target.value)} disabled={loading} required aria-invalid={!!fieldErrors.confirm} aria-describedby={fieldErrors.confirm ? 'signup-confirm-error' : undefined} className="figma-auth-input h-full w-full min-w-0 bg-transparent outline-none disabled:cursor-not-allowed disabled:opacity-50" style={inputStyle} />
                <button type="button" onClick={() => setShowConfirm(v => !v)} className="flex shrink-0 items-center justify-center disabled:opacity-50" aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'} style={{ width: 16, height: 16, padding: 0, background: 'transparent', border: 'none', cursor: 'pointer' }}>
                  <img src="/images/auth/eye-slash.svg" alt="" aria-hidden="true" style={{ width: 16, height: 16, display: 'block', opacity: showConfirm ? 0.7 : 1 }} />
                </button>
              </div>
              {fieldErrors.confirm && <p id="signup-confirm-error" style={{ ...fontUi, margin: 0, fontSize: 12, lineHeight: '16px', color: '#F87171' }}>{fieldErrors.confirm}</p>}
            </div>
          </div>

          {error && (
            <div role="alert" style={{ ...fontUi, borderRadius: 12, border: '1px solid rgba(248, 113, 113, 0.3)', background: 'rgba(248, 113, 113, 0.08)', color: '#FCA5A5', fontSize: 14, lineHeight: '20px', padding: '10px 14px' }}>
              {error}
            </div>
          )}

          <button type="submit" disabled={loading} className="flex w-full items-center justify-center disabled:cursor-not-allowed disabled:opacity-60" style={{ ...fontUi, height: 48, borderRadius: 30, background: '#0088FF', border: 'none', padding: 10, gap: 10, cursor: loading ? 'not-allowed' : 'pointer' }}>
            {loading ? (
              <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            ) : (
              <span style={{ fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#FFFFFF' }}>Create account</span>
            )}
          </button>
        </form>

        {/* Bottom actions */}
        <div className="flex w-full flex-col" style={{ gap: 16 }}>
          <div className="flex w-full flex-col" style={{ gap: 12 }}>
            <button
              type="button"
              onClick={() => { void onGoogleSignIn() }}
              disabled={loading || googleLoading}
              aria-disabled={loading || googleLoading}
              className="flex w-full items-center justify-center disabled:cursor-not-allowed disabled:opacity-60"
              style={{ ...fontUi, height: 48, borderRadius: 40, background: '#161616', border: '1px solid rgba(98, 98, 98, 0.15)', padding: '10px 16px', gap: 10, cursor: loading || googleLoading ? 'not-allowed' : 'pointer' }}
            >
              {googleLoading ? (
                <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ color: '#FFFFFF' }}>
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : (
                <img src="/images/auth/google-icon.svg" alt="" aria-hidden="true" style={{ width: 16, height: 16, display: 'block' }} />
              )}
              <span style={{ fontWeight: 500, fontSize: 14, lineHeight: '18px', color: '#FFFFFF' }}>{googleLoading ? 'Connecting to Google…' : 'Sign in with Google'}</span>
            </button>
          </div>
          <p style={{ ...fontUi, margin: 0, fontSize: 14, lineHeight: '18px', color: '#727272' }}>
            Already have an account?{' '}
            <Link to="/signin" state={location.state} style={{ color: '#0088FF', fontWeight: 500, textDecoration: 'none' }}>Sign in</Link>
          </p>
        </div>
      </div>
    </FigmaAuthShell>
  )
}

export default SignUp
