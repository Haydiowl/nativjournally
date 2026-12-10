import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import FigmaAuthShell from '../components/auth/FigmaAuthShell'
import { getSupabaseClient } from '../lib/supabase/client'
import { getAuthSession, getSession, subscribeSession } from '../lib/session'
import {
  authorizeRecoveryPasswordUpdate,
  submitRecoveryPasswordUpdate,
} from '../lib/auth/passwordReset'

/**
 * Phase D: Reset password derived from Figma sign-in visual system (1478:2).
 * Recovery authorization is required in addition to a Supabase session: an
 * ordinary authenticated session or a signup-verification session cannot
 * change the password through this route.
 */
const ResetPassword: React.FC = () => {
  const navigate = useNavigate()
  const redirectTimer = useRef<number | null>(null)
  const [ready, setReady] = useState(false)
  const [hasSession, setHasSession] = useState<boolean | null>(null)
  const [session, setSession] = useState(getAuthSession())
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    const check = () => {
      const state = getSession()
      if (state === 'loading') return
      const nextSession = getAuthSession()
      setSession(nextSession)
      setHasSession(!!nextSession)
      setReady(true)
    }
    check()
    return subscribeSession(check)
  }, [])

  useEffect(() => {
    return () => {
      if (redirectTimer.current != null) window.clearTimeout(redirectTimer.current)
    }
  }, [])

  const validate = () => {
    const errs: Record<string, string> = {}
    if (!password) errs.password = 'Password is required.'
    else if (password.length < 6) errs.password = 'Password must be at least 6 characters.'
    if (!confirm) errs.confirm = 'Please confirm your password.'
    else if (password !== confirm) errs.confirm = 'Passwords do not match.'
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
      // Re-check recovery authorization inside the submit handler itself, not
      // only during render. A direct handler invocation without a verified
      // recovery marker is rejected before updateUser is called.
      const result = await submitRecoveryPasswordUpdate(password, {
        getSession: getAuthSession,
        updateUser: (attributes) => supabase.auth.updateUser(attributes),
      })
      if (!result.ok) {
        setError(result.error || 'Could not update password. Please try again.')
        return
      }
      setSuccess(true)
      if (redirectTimer.current != null) window.clearTimeout(redirectTimer.current)
      redirectTimer.current = window.setTimeout(() => navigate('/dashboard', { replace: true }), 1200)
    } catch {
      setError('Network error. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  const fontUi = { fontFamily: '"Google Sans Flex", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif' } as const
  const labelStyle = { ...fontUi, fontWeight: 400, fontSize: 16, lineHeight: '18px', color: '#AFAFAF', textAlign: 'left' as const }
  const fieldStyle = { height: 48, borderRadius: 40, background: '#161616', border: '1px solid rgba(98, 98, 98, 0.15)', padding: '10px 16px', gap: 10, boxSizing: 'border-box' as const }
  const inputStyle = { ...fontUi, fontWeight: 400, fontSize: 15, lineHeight: '18px' }

  const shell = (title: string, subtitle: string, body: React.ReactNode, footer?: React.ReactNode) => (
    <FigmaAuthShell>
      <div className="flex w-full flex-col" style={{ gap: 24 }}>
        <div className="flex w-full flex-col" style={{ gap: 12 }}>
          <h1 style={{ ...fontUi, margin: 0, fontWeight: 600, fontSize: 40, lineHeight: '41px', letterSpacing: 0, color: '#FFFFFF', textAlign: 'left' }}>{title}</h1>
          <p style={{ ...fontUi, margin: 0, fontWeight: 400, fontSize: 18, lineHeight: '22px', letterSpacing: 0, color: '#727272', textAlign: 'left' }}>{subtitle}</p>
        </div>
        {body}
        {footer && <div className="flex w-full flex-col" style={{ gap: 16 }}>{footer}</div>}
      </div>
    </FigmaAuthShell>
  )

  const authorization = authorizeRecoveryPasswordUpdate(session)

  if (!ready) {
    return shell('Reset password', 'Preparing secure reset…', <p style={{ ...fontUi, margin: 0, fontSize: 14, lineHeight: '20px', color: '#727272' }}>Loading…</p>)
  }

  if (success) {
    return shell(
      'Password updated',
      'You’re all set',
      <div role="status" style={{ ...fontUi, borderRadius: 12, border: '1px solid rgba(34, 197, 94, 0.3)', background: 'rgba(34, 197, 94, 0.08)', color: '#86EFAC', fontSize: 14, lineHeight: '20px', padding: '12px 14px' }}>
        Your password has been updated. Redirecting…
      </div>
    )
  }

  if (!hasSession) {
    return shell(
      'Reset password',
      'Recovery verification required',
      <div role="alert" style={{ ...fontUi, borderRadius: 12, border: '1px solid rgba(248, 113, 113, 0.3)', background: 'rgba(248, 113, 113, 0.08)', color: '#FCA5A5', fontSize: 14, lineHeight: '20px', padding: '12px 14px' }}>
        This recovery session is invalid or has expired. Verify a new recovery code to continue.
      </div>,
      <Link to="/forgot-password" style={{ ...fontUi, fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#0088FF', textDecoration: 'none' }}>Request a new code</Link>
    )
  }

  if (!authorization.ok) {
    const recoveryEmail = session?.user?.email
    return shell(
      'Reset password',
      'Recovery verification required',
      <div role="alert" style={{ ...fontUi, borderRadius: 12, border: '1px solid rgba(248, 113, 113, 0.3)', background: 'rgba(248, 113, 113, 0.08)', color: '#FCA5A5', fontSize: 14, lineHeight: '20px', padding: '12px 14px' }}>
        {error || authorization.error || 'Password reset requires a verified recovery code.'}
      </div>,
      <>
        <Link
          to="/verify-recovery"
          state={recoveryEmail ? { email: recoveryEmail } : undefined}
          style={{ ...fontUi, fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#0088FF', textDecoration: 'none' }}
        >
          Enter recovery code
        </Link>
        <Link to="/forgot-password" style={{ ...fontUi, fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#0088FF', textDecoration: 'none' }}>Request a new code</Link>
      </>
    )
  }

  return shell(
    'Set new password',
    'Choose a strong password for your account',
    <form onSubmit={onSubmit} className="flex w-full flex-col" style={{ gap: 20 }} noValidate>
      <div className="flex w-full flex-col" style={{ gap: 12 }}>
        <div className="flex w-full flex-col" style={{ gap: 8 }}>
          <label htmlFor="reset-password" style={labelStyle}>New password</label>
          <div className="flex w-full items-center" style={fieldStyle}>
            <input id="reset-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Create a new password" value={password} onChange={e => setPassword(e.target.value)} disabled={loading} required aria-invalid={!!fieldErrors.password} aria-describedby={fieldErrors.password ? 'reset-password-error' : 'reset-password-hint'} className="figma-auth-input h-full w-full min-w-0 bg-transparent outline-none disabled:cursor-not-allowed disabled:opacity-50" style={inputStyle} />
            <button type="button" onClick={() => setShowPassword(v => !v)} className="flex shrink-0 items-center justify-center disabled:opacity-50" aria-label={showPassword ? 'Hide password' : 'Show password'} style={{ width: 16, height: 16, padding: 0, background: 'transparent', border: 'none', cursor: 'pointer' }}>
              <img src="/images/auth/eye-slash.svg" alt="" aria-hidden="true" style={{ width: 16, height: 16, display: 'block', opacity: showPassword ? 0.7 : 1 }} />
            </button>
          </div>
          {fieldErrors.password ? <p id="reset-password-error" style={{ ...fontUi, margin: 0, fontSize: 12, lineHeight: '16px', color: '#F87171' }}>{fieldErrors.password}</p> : <p id="reset-password-hint" style={{ ...fontUi, margin: 0, fontSize: 12, lineHeight: '16px', color: '#727272' }}>Use at least 6 characters.</p>}
        </div>
        <div className="flex w-full flex-col" style={{ gap: 8 }}>
          <label htmlFor="reset-confirm" style={labelStyle}>Confirm new password</label>
          <div className="flex w-full items-center" style={fieldStyle}>
            <input id="reset-confirm" type={showConfirm ? 'text' : 'password'} autoComplete="new-password" placeholder="Re-enter your new password" value={confirm} onChange={e => setConfirm(e.target.value)} disabled={loading} required aria-invalid={!!fieldErrors.confirm} aria-describedby={fieldErrors.confirm ? 'reset-confirm-error' : undefined} className="figma-auth-input h-full w-full min-w-0 bg-transparent outline-none disabled:cursor-not-allowed disabled:opacity-50" style={inputStyle} />
            <button type="button" onClick={() => setShowConfirm(v => !v)} className="flex shrink-0 items-center justify-center disabled:opacity-50" aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'} style={{ width: 16, height: 16, padding: 0, background: 'transparent', border: 'none', cursor: 'pointer' }}>
              <img src="/images/auth/eye-slash.svg" alt="" aria-hidden="true" style={{ width: 16, height: 16, display: 'block', opacity: showConfirm ? 0.7 : 1 }} />
            </button>
          </div>
          {fieldErrors.confirm && <p id="reset-confirm-error" style={{ ...fontUi, margin: 0, fontSize: 12, lineHeight: '16px', color: '#F87171' }}>{fieldErrors.confirm}</p>}
        </div>
      </div>
      {error && <div role="alert" style={{ ...fontUi, borderRadius: 12, border: '1px solid rgba(248, 113, 113, 0.3)', background: 'rgba(248, 113, 113, 0.08)', color: '#FCA5A5', fontSize: 14, lineHeight: '20px', padding: '10px 14px' }}>{error}</div>}
      <button type="submit" disabled={loading} className="flex w-full items-center justify-center disabled:cursor-not-allowed disabled:opacity-60" style={{ ...fontUi, height: 48, borderRadius: 30, background: '#0088FF', border: 'none', padding: 10, gap: 10, cursor: loading ? 'not-allowed' : 'pointer' }}>
        {loading ? <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg> : <span style={{ fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#FFFFFF' }}>Update password</span>}
      </button>
    </form>,
    <Link to="/signin" style={{ ...fontUi, fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#0088FF', textDecoration: 'none' }}>Back to sign in</Link>
  )
}

export default ResetPassword
