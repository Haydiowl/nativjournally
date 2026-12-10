import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import FigmaAuthShell from './FigmaAuthShell'
import OtpCodeInput from './OtpCodeInput'
import { getSupabaseClient } from '../../lib/supabase/client'
import { getAuthSession, getSession, subscribeSession } from '../../lib/session'
import {
  OTP_RESEND_COOLDOWN_SEC,
  classifyOtpError,
  getOtpFlowDescription,
  getOtpFlowTitle,
  getOtpResendLabel,
  getOtpVerifyButtonLabel,
  isOtpComplete,
  maskEmail,
  normalizeOtp,
  type OtpFlow,
} from '../../lib/auth/otp'
import { resendSignupOtp, requestRecoveryOtp, verifyEmailOtp } from '../../lib/auth/otpFlow'
import {
  clearRecoveryAuthorization,
  getSessionId,
  grantRecoveryAuthorization,
} from '../../lib/auth/recoveryAuthorization'
import { sanitizeRedirect } from '../../lib/auth/safeRedirect'

type Props = {
  flow: OtpFlow
}

type LocationState = {
  email?: string
  pending?: boolean
  from?: any
  redirect?: string
  info?: string
}

const fontUi = { fontFamily: '"Google Sans Flex", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif' } as const

const getSafeRedirect = (location: ReturnType<typeof useLocation>): string => {
  const params = new URLSearchParams(location.search)
  const q = params.get('redirect')
  const from = (location.state as any)?.from?.pathname
  return sanitizeRedirect(from, '') || sanitizeRedirect(q, '') || '/dashboard'
}

const OtpVerificationPage: React.FC<Props> = ({ flow }) => {
  const navigate = useNavigate()
  const location = useLocation()
  const state = (location.state || {}) as LocationState
  const [sessionState, setSessionState] = useState(getSession())
  const [session, setSession] = useState(getAuthSession())
  const [email, setEmail] = useState(() => String(state.email || getAuthSession()?.user?.email || '').trim())
  const [emailInput, setEmailInput] = useState(() => String(state.email || getAuthSession()?.user?.email || '').trim())
  const [needsEmail, setNeedsEmail] = useState(() => !String(state.email || getAuthSession()?.user?.email || '').trim())
  const [otp, setOtp] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const verifyingRef = useRef(false)
  const resendingRef = useRef(false)
  const [cooldown, setCooldown] = useState(state.pending ? OTP_RESEND_COOLDOWN_SEC : 0)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(() => {
    if (typeof state.info === 'string' && state.info.trim()) return state.info.trim()
    return state.pending ? 'We sent a verification code to your email.' : null
  })
  const [success, setSuccess] = useState<string | null>(null)

  const redirectTo = getSafeRedirect(location)

  useEffect(() => {
    const sync = () => { setSessionState(getSession()); setSession(getAuthSession()) }
    sync()
    return subscribeSession(sync)
  }, [])

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const verified = useMemo(() => {
    if (!session?.user) return false
    const u = session.user as any
    return Boolean(u.email_confirmed_at || u.confirmed_at)
  }, [session])

  useEffect(() => {
    if (flow === 'signup' && sessionState === 'active' && verified) {
      navigate(redirectTo, { replace: true })
    }
  }, [flow, sessionState, verified, navigate, redirectTo])

  const title = getOtpFlowTitle(flow)
  const description = getOtpFlowDescription(flow)
  const verifyLabel = getOtpVerifyButtonLabel(flow)
  const resendLabel = getOtpResendLabel(flow)
  const masked = maskEmail(email)

  const submitEmail = (e: React.FormEvent) => {
    e.preventDefault()
    const next = emailInput.trim()
    if (!next || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) {
      setError('Enter a valid email address to continue.')
      return
    }
    setEmail(next)
    setNeedsEmail(false)
    setError(null)
    setInfo('Enter the code from your email, or request a new code.')
  }

  const resend = async () => {
    if (resendingRef.current || verifyingRef.current || cooldown > 0) return
    const targetEmail = email.trim()
    if (!targetEmail) { setNeedsEmail(true); setError('Email address is required.'); return }
    resendingRef.current = true
    setResending(true)
    // A new code invalidates any prior recovery authorization in this tab.
    clearRecoveryAuthorization()
    setError(null); setInfo(null); setSuccess(null)
    try {
      const supabase = getSupabaseClient()
      const result = flow === 'signup'
        ? await resendSignupOtp(supabase, targetEmail, `${window.location.origin}/auth/callback`)
        : await requestRecoveryOtp(supabase, targetEmail, `${window.location.origin}/auth/callback?next=/reset-password`)
      if (!result.ok) {
        setError(result.error || 'Could not resend code.')
        if (result.errorKind === 'rate_limit') setCooldown(OTP_RESEND_COOLDOWN_SEC)
        return
      }
      setInfo('A new verification code was sent to your email.')
      setCooldown(OTP_RESEND_COOLDOWN_SEC)
      setOtp('')
    } catch (err: any) {
      const mapped = classifyOtpError(err)
      setError(mapped.message)
    } finally {
      resendingRef.current = false
      setResending(false)
    }
  }

  const verify = async (e: React.FormEvent) => {
    e.preventDefault()
    if (verifyingRef.current || resendingRef.current) return
    const targetEmail = email.trim()
    if (!targetEmail) { setNeedsEmail(true); setError('Email address is required.'); return }
    const token = normalizeOtp(otp)
    if (!isOtpComplete(token)) { setError('Enter the complete 6-digit code.'); return }
    verifyingRef.current = true
    setVerifying(true)
    // Do not let a previous recovery authorization survive a new verification
    // attempt. It is granted again only after a successful recovery verify.
    clearRecoveryAuthorization()
    setError(null); setInfo(null); setSuccess(null)
    try {
      const supabase = getSupabaseClient()
      const result = await verifyEmailOtp(supabase, flow, targetEmail, token)
      if (!result.ok) {
        setError(result.error || 'Verification failed.')
        if (result.errorKind === 'invalid' || result.errorKind === 'expired' || result.errorKind === 'used') {
          setOtp('')
        }
        return
      }

      if (flow === 'recovery') {
        // Only the session returned by the recovery verifyOtp call is accepted.
        // An ordinary pre-existing session must never be treated as recovery.
        const recoverySession = result.session
        if (!recoverySession?.user?.id) {
          setError('Code verified, but a secure recovery session could not be established. Please request a new code.')
          return
        }
        const recoverySessionId = getSessionId(recoverySession)
        if (!recoverySessionId) {
          setError('Code verified, but a secure recovery session could not be established. Please request a new code.')
          return
        }
        grantRecoveryAuthorization(recoverySession.user.id, { sessionId: recoverySessionId })
        setSuccess('Code verified. Redirecting to password reset…')
        navigate('/reset-password', { replace: true })
        return
      }

      clearRecoveryAuthorization()
      setSuccess('Email verified. Redirecting…')
      const hasSession = !!(result.session || getAuthSession())
      if (hasSession) {
        navigate(redirectTo, { replace: true })
      } else {
        navigate('/signin?verified=1', { replace: true, state: { verifiedEmail: targetEmail } })
      }
    } catch (err: any) {
      const mapped = classifyOtpError(err)
      setError(mapped.message)
    } finally {
      verifyingRef.current = false
      setVerifying(false)
    }
  }

  const backLink = flow === 'signup' ? '/signup' : '/forgot-password'
  const backLabel = flow === 'signup' ? 'Back to registration' : 'Back to forgot password'

  return (
    <FigmaAuthShell>
      <div className="flex w-full flex-col" style={{ gap: 24 }}>
        <div className="flex w-full flex-col" style={{ gap: 12 }}>
          <h1 style={{ ...fontUi, margin: 0, fontWeight: 600, fontSize: 40, lineHeight: '41px', letterSpacing: 0, color: '#FFFFFF', textAlign: 'left' }}>{title}</h1>
          <p style={{ ...fontUi, margin: 0, fontWeight: 400, fontSize: 18, lineHeight: '22px', letterSpacing: 0, color: '#727272', textAlign: 'left' }}>
            {description}{' '}
            <span style={{ color: '#AFAFAF' }}>{masked}</span>
          </p>
        </div>

        {needsEmail ? (
          <form onSubmit={submitEmail} className="flex w-full flex-col" style={{ gap: 16 }} noValidate>
            <div className="flex w-full flex-col" style={{ gap: 8 }}>
              <label htmlFor={`${flow}-otp-email`} style={{ ...fontUi, fontWeight: 400, fontSize: 16, lineHeight: '18px', color: '#AFAFAF' }}>Email address</label>
              <div className="flex w-full items-center" style={{ height: 48, borderRadius: 40, background: '#161616', border: '1px solid rgba(98, 98, 98, 0.15)', padding: '10px 16px', boxSizing: 'border-box' }}>
                <input id={`${flow}-otp-email`} type="email" value={emailInput} onChange={e => setEmailInput(e.target.value)} className="figma-auth-input h-full w-full min-w-0 bg-transparent outline-none" style={{ ...fontUi, fontSize: 15, color: '#FFF' }} placeholder="Your email address" autoComplete="email" />
              </div>
            </div>
            {error && <div role="alert" style={{ ...fontUi, borderRadius: 12, border: '1px solid rgba(248, 113, 113, 0.3)', background: 'rgba(248, 113, 113, 0.08)', color: '#FCA5A5', fontSize: 14, lineHeight: '20px', padding: '10px 14px' }}>{error}</div>}
            <button type="submit" className="flex w-full items-center justify-center" style={{ ...fontUi, height: 48, borderRadius: 30, background: '#0088FF', border: 'none', color: '#FFF', fontWeight: 500, fontSize: 16, cursor: 'pointer' }}>Continue</button>
          </form>
        ) : (
          <form onSubmit={verify} className="flex w-full flex-col" style={{ gap: 20 }} noValidate>
            <div className="flex w-full flex-col" style={{ gap: 12 }}>
              <label style={{ ...fontUi, fontWeight: 400, fontSize: 16, lineHeight: '18px', color: '#AFAFAF', textAlign: 'left' }}>Verification code</label>
              <OtpCodeInput value={otp} onChange={setOtp} disabled={verifying || resending} autoFocus error={!!error} idPrefix={`${flow}-code`} />
              <p style={{ ...fontUi, margin: 0, fontSize: 13, lineHeight: '18px', color: '#727272' }}>Enter the 6-digit code from your email. It may expire quickly.</p>
            </div>

            {error && <div role="alert" style={{ ...fontUi, borderRadius: 12, border: '1px solid rgba(248, 113, 113, 0.3)', background: 'rgba(248, 113, 113, 0.08)', color: '#FCA5A5', fontSize: 14, lineHeight: '20px', padding: '10px 14px' }}>{error}</div>}
            {info && !error && <div role="status" style={{ ...fontUi, borderRadius: 12, border: '1px solid rgba(0, 136, 255, 0.25)', background: 'rgba(0, 136, 255, 0.08)', color: '#93C5FD', fontSize: 14, lineHeight: '20px', padding: '10px 14px' }}>{info}</div>}
            {success && <div role="status" style={{ ...fontUi, borderRadius: 12, border: '1px solid rgba(74, 222, 128, 0.25)', background: 'rgba(74, 222, 128, 0.08)', color: '#86EFAC', fontSize: 14, lineHeight: '20px', padding: '10px 14px' }}>{success}</div>}

            <button type="submit" disabled={verifying || resending || !isOtpComplete(otp)} className="flex w-full items-center justify-center disabled:cursor-not-allowed disabled:opacity-60" style={{ ...fontUi, height: 48, borderRadius: 30, background: '#0088FF', border: 'none', padding: 10, gap: 10, cursor: verifying || resending || !isOtpComplete(otp) ? 'not-allowed' : 'pointer' }}>
              {verifying ? <span style={{ fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#FFFFFF' }}>Verifying…</span> : <span style={{ fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#FFFFFF' }}>{verifyLabel}</span>}
            </button>

            <div className="flex w-full flex-col" style={{ gap: 12 }}>
              <button type="button" onClick={() => { void resend() }} disabled={resending || verifying || cooldown > 0} className="flex w-full items-center justify-center disabled:cursor-not-allowed disabled:opacity-60" style={{ ...fontUi, height: 48, borderRadius: 40, background: '#161616', border: '1px solid rgba(98, 98, 98, 0.15)', padding: '10px 16px', color: '#FFFFFF', fontSize: 14, fontWeight: 500, cursor: resending || verifying || cooldown > 0 ? 'not-allowed' : 'pointer' }}>
                {resending ? 'Sending…' : cooldown > 0 ? `${resendLabel} in ${cooldown}s` : resendLabel}
              </button>
              <div className="flex items-center justify-between" style={{ gap: 12 }}>
                <Link to={backLink} style={{ ...fontUi, fontSize: 14, lineHeight: '18px', color: '#0088FF', textDecoration: 'none', fontWeight: 500 }}>{backLabel}</Link>
                {flow === 'signup' && <button type="button" onClick={() => { setNeedsEmail(true); setError(null); setInfo(null) }} style={{ ...fontUi, background: 'transparent', border: 'none', padding: 0, fontSize: 14, lineHeight: '18px', color: '#727272', cursor: 'pointer', textDecoration: 'underline' }}>Change email</button>}
              </div>
            </div>
          </form>
        )}
      </div>
    </FigmaAuthShell>
  )
}

export default OtpVerificationPage
