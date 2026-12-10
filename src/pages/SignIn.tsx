import React, { useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import FigmaAuthShell from '../components/auth/FigmaAuthShell'
import { getSupabaseClient } from '../lib/supabase/client'
import { getUnverifiedSignInRedirect, isUnconfirmedEmailSignInError, mapAuthError } from '../lib/auth/helpers'
import { clearRecoveryAuthorization } from '../lib/auth/recoveryAuthorization'
import { getGoogleOAuthRedirectTo, requestGoogleOAuth } from '../lib/auth/oauth'
import { sanitizeRedirect } from '../lib/auth/safeRedirect'

const getRedirectTo = (location: ReturnType<typeof useLocation>): string => {
  const params = new URLSearchParams(location.search)
  const q = params.get('redirect')
  const from = (location.state as any)?.from?.pathname
  return sanitizeRedirect(from, '') || sanitizeRedirect(q, '') || '/dashboard'
}

/**
 * Phase B/C: Sign-in screen implemented to match Figma frame 1478:2 ("SIGN IN")
 * using shared Figma auth shell. Visual design derived from extracted Figma specs/assets.
 * Google OAuth uses Supabase signInWithOAuth; email/password auth remains unchanged.
 */
const SignIn: React.FC = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTo = getRedirectTo(location)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({})
  const googleSubmittingRef = useRef(false)

  const validate = () => {
    const errs: { email?: string; password?: string } = {}
    if (!email.trim()) errs.email = 'Email address is required.'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.email = 'Enter a valid email address.'
    if (!password) errs.password = 'Password is required.'
    setFieldErrors(errs)
    return Object.keys(errs).length === 0
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!validate()) return
    setLoading(true)
    try {
      const supabase = getSupabaseClient()
      const { error: err } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (err) {
        if (isUnconfirmedEmailSignInError(err)) {
          const redirect = getUnverifiedSignInRedirect(email, (location.state as any)?.from)
          navigate(redirect.to, { replace: redirect.replace, state: redirect.state })
          return
        }
        setError(mapAuthError(err))
        return
      }
      // An ordinary password sign-in must never inherit a recovery authorization.
      clearRecoveryAuthorization()
      navigate(redirectTo, { replace: true })
    } catch (err: any) {
      setError(err?.message?.includes('Supabase client configuration') ? err.message : 'Network error. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  const onGoogleSignIn = async () => {
    if (googleSubmittingRef.current || loading) return
    googleSubmittingRef.current = true
    setError(null)
    setGoogleLoading(true)
    try {
      const supabase = getSupabaseClient()
      const redirectTo = getGoogleOAuthRedirectTo(window.location.origin, getRedirectTo(location))
      const result = await requestGoogleOAuth(supabase, { redirectTo })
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

  return (
    <FigmaAuthShell>
      <div className="flex w-full flex-col" style={{ gap: 24 }}>
        {/* Heading */}
        <div className="flex w-full flex-col" style={{ gap: 12 }}>
          <h1 style={{ ...fontUi, margin: 0, fontWeight: 600, fontSize: 40, lineHeight: '41px', letterSpacing: 0, color: '#FFFFFF', textAlign: 'left' }}>
            Sign in
          </h1>
          <p style={{ ...fontUi, margin: 0, fontWeight: 400, fontSize: 18, lineHeight: '22px', letterSpacing: 0, color: '#727272', textAlign: 'left' }}>
            Access your Monovies account
          </p>
        </div>

        {/* Form */}
        <form onSubmit={onSubmit} className="flex w-full flex-col" style={{ gap: 20 }} noValidate>
          <div className="flex w-full flex-col" style={{ gap: 12 }}>
            {/* Email */}
            <div className="flex w-full flex-col" style={{ gap: 8 }}>
              <label htmlFor="signin-email" style={{ ...fontUi, fontWeight: 400, fontSize: 16, lineHeight: '18px', color: '#AFAFAF', textAlign: 'left' }}>Email address</label>
              <div className="flex w-full items-center" style={{ height: 48, borderRadius: 40, background: '#161616', border: '1px solid rgba(98, 98, 98, 0.15)', padding: '10px 16px', gap: 10, boxSizing: 'border-box' }}>
                <input
                  id="signin-email"
                  type="email"
                  autoComplete="email"
                  placeholder="Your email address"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  disabled={loading}
                  required
                  aria-invalid={!!fieldErrors.email}
                  aria-describedby={fieldErrors.email ? 'signin-email-error' : undefined}
                  className="figma-auth-input h-full w-full min-w-0 bg-transparent outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  style={{ ...fontUi, fontWeight: 400, fontSize: 15, lineHeight: '18px' }}
                />
              </div>
              {fieldErrors.email && <p id="signin-email-error" style={{ ...fontUi, margin: 0, fontSize: 12, lineHeight: '16px', color: '#F87171' }}>{fieldErrors.email}</p>}
            </div>

            {/* Password */}
            <div className="flex w-full flex-col" style={{ gap: 8 }}>
              <label htmlFor="signin-password" style={{ ...fontUi, fontWeight: 400, fontSize: 16, lineHeight: '18px', color: '#AFAFAF', textAlign: 'left' }}>Password</label>
              <div className="flex w-full items-center" style={{ height: 48, borderRadius: 40, background: '#161616', border: '1px solid rgba(98, 98, 98, 0.15)', padding: '10px 16px', gap: 10, boxSizing: 'border-box' }}>
                <input
                  id="signin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="**************"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  disabled={loading}
                  required
                  aria-invalid={!!fieldErrors.password}
                  aria-describedby={fieldErrors.password ? 'signin-password-error' : undefined}
                  className="figma-auth-input h-full w-full min-w-0 bg-transparent outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  style={{ ...fontUi, fontWeight: 400, fontSize: 15, lineHeight: '18px' }}
                />
                <button type="button" onClick={() => setShowPassword(v => !v)} className="flex shrink-0 items-center justify-center disabled:opacity-50" aria-label={showPassword ? 'Hide password' : 'Show password'} style={{ width: 16, height: 16, padding: 0, background: 'transparent', border: 'none', cursor: 'pointer' }}>
                  <img src="/images/auth/eye-slash.svg" alt="" aria-hidden="true" style={{ width: 16, height: 16, display: 'block', opacity: showPassword ? 0.7 : 1 }} />
                </button>
              </div>
              {fieldErrors.password && <p id="signin-password-error" style={{ ...fontUi, margin: 0, fontSize: 12, lineHeight: '16px', color: '#F87171' }}>{fieldErrors.password}</p>}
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
              <span style={{ fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#FFFFFF' }}>Sign in</span>
            )}
          </button>
        </form>

        {/* Bottom actions */}
        <div className="flex w-full flex-col" style={{ gap: 16 }}>
          <Link to="/forgot-password" style={{ ...fontUi, fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#0088FF', textAlign: 'left', textDecoration: 'none', width: '100%' }}>Forgot password?</Link>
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
            Don&apos;t have an account?{' '}
            <Link to="/signup" state={location.state} style={{ color: '#0088FF', fontWeight: 500, textDecoration: 'none' }}>Sign up</Link>
          </p>
        </div>
      </div>
    </FigmaAuthShell>
  )
}

export default SignIn
