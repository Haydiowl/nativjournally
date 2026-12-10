import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Mail } from 'lucide-react'
import Button from '../ui/Button'
import { getSupabaseClient } from '../../lib/supabase/client'
import { getUserEmail, isEmailVerified } from '../../lib/auth/helpers'
import { classifyOtpError } from '../../lib/auth/otp'
import { getAuthSession, getSession, subscribeSession } from '../../lib/session'

const COOLDOWN_SEC = 60

const VerificationBanner: React.FC = () => {
  const [session, setSessionState] = useState(getAuthSession())
  const [state, setState] = useState(getSession())
  const [sending, setSending] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    const update = () => { setSessionState(getAuthSession()); setState(getSession()) }
    update()
    return subscribeSession(update)
  }, [])

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const email = useMemo(() => getUserEmail(session), [session])
  const unverified = state === 'active' && session && !isEmailVerified(session)

  if (!unverified) return null

  const resend = async () => {
    if (!email || sending || cooldown > 0) return
    setErr(null); setMsg(null); setSending(true)
    try {
      const supabase = getSupabaseClient()
      const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${window.location.origin}/auth/callback` } })
      if (error) {
        const mapped = classifyOtpError(error)
        setErr(mapped.kind === 'rate_limit' ? 'Too many requests. Please wait before trying again.' : mapped.message)
        if (mapped.kind === 'rate_limit') setCooldown(COOLDOWN_SEC)
      } else {
        setMsg('Verification code sent. Enter it on the verification page.')
        setCooldown(COOLDOWN_SEC)
      }
    } catch (e: any) {
      const mapped = classifyOtpError(e)
      setErr(mapped.message || 'Network error. Please try again.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 sm:px-5 lg:px-6" role="status" aria-live="polite">
      <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Verify your email to enable changes</p>
            <p className="text-amber-800">Your account is in read-only mode until {email ? <strong>{email}</strong> : 'your email address'} is verified. You can view your data, but saving changes is disabled.</p>
            {msg && <p className="mt-1 text-green-700">{msg}</p>}
            {err && <p className="mt-1 text-red-700">{err}</p>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button size="sm" variant="outline" onClick={resend} disabled={sending || cooldown > 0 || !email} isLoading={sending} leftIcon={<Mail className="h-4 w-4" />}>
            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
          </Button>
          <Link to="/verify-email" state={email ? { email } : undefined} className="text-sm font-medium text-amber-900 underline hover:text-amber-700">Enter code</Link>
        </div>
      </div>
    </div>
  )
}

export default VerificationBanner
