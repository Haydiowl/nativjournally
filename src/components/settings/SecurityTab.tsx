import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, AlertCircle, LogOut, Mail, ShieldCheck, ShieldAlert } from 'lucide-react'
import { useToast } from '../ui/Toast'
import Button from '../ui/Button'
import { useIdentity } from '../../lib/auth/useIdentity'
import { getSupabaseClient } from '../../lib/supabase/client'
import { getAuthSession, getSession, signOut as providerSignOut, subscribeSession } from '../../lib/session'
import { clearRecoveryAuthorization } from '../../lib/auth/recoveryAuthorization'

const SecurityTab: React.FC = () => {
  const toast = useToast()
  const identityState = useIdentity()

  const [sessionLoading, setSessionLoading] = useState(getSession() === 'loading')
  const [sessionEmail, setSessionEmail] = useState<string | null>(getAuthSession()?.user?.email ?? null)
  const [hasSession, setHasSession] = useState(getSession() === 'active' && !!getAuthSession())
  const [signingOut, setSigningOut] = useState(false)
  const [sendingReset, setSendingReset] = useState(false)
  const [resetMessage, setResetMessage] = useState<string | null>(null)
  const [resetError, setResetError] = useState<string | null>(null)
  const [resetCooldown, setResetCooldown] = useState(0)
  const signingOutRef = useRef(false)
  const sendingResetRef = useRef(false)

  useEffect(() => {
    const sync = () => {
      const state = getSession()
      const session = getAuthSession()
      setSessionLoading(state === 'loading')
      setHasSession(state === 'active' && !!session)
      setSessionEmail(session?.user?.email ?? null)
    }
    sync()
    return subscribeSession(sync)
  }, [])

  useEffect(() => {
    if (resetCooldown <= 0) return
    const t = setTimeout(() => setResetCooldown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [resetCooldown])

  const identity = identityState.status === 'ready' ? identityState.identity : null
  const canonicalEmail = identity?.email ?? sessionEmail
  const emailVerified = identity?.emailVerified === true
  const accountStatus = identity?.accountStatus ?? null

  const statusLabel = useMemo(() => {
    if (accountStatus === 'suspended') return 'Account suspended'
    if (accountStatus === 'deleted') return 'Account unavailable'
    return 'Active account session'
  }, [accountStatus])

  const handleSignOut = async () => {
    if (signingOutRef.current) return
    signingOutRef.current = true
    setSigningOut(true)
    try {
      const ok = await providerSignOut()
      if (!ok) {
        toast.addToast({
          title: 'Sign out failed',
          description: 'Your session could not be ended. Please try again.',
          variant: 'error',
        })
        return
      }
      toast.addToast({
        title: 'Signed out',
        description: 'You have been signed out on this device.',
        variant: 'success',
      })
      // Fallback: session gate should move to signed-out routes; navigate defensively.
      window.location.assign('/signin')
    } finally {
      signingOutRef.current = false
      setSigningOut(false)
    }
  }

  const handlePasswordReset = async () => {
    if (sendingResetRef.current || resetCooldown > 0) return
    sendingResetRef.current = true
    setSendingReset(true)
    setResetError(null)
    setResetMessage(null)

    const email = (canonicalEmail || '').trim()
    if (!email) {
      setResetError('No authenticated email is available for password reset right now.')
      sendingResetRef.current = false
      setSendingReset(false)
      return
    }

    // Requesting a new recovery code invalidates any earlier authorization.
    clearRecoveryAuthorization()
    try {
      const supabase = getSupabaseClient()
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      })
      if (error) {
        const msg = (error.message || '').toLowerCase()
        if (msg.includes('rate limit') || msg.includes('too many') || (error as any).status === 429) {
          setResetError('Too many requests. Please wait before trying again.')
          setResetCooldown(60)
        } else if (msg.includes('network') || msg.includes('fetch')) {
          setResetError('Network error. Check your connection and try again.')
        } else {
          setResetError(error.message || 'Could not request a password verification code. Please try again.')
        }
        return
      }
      setResetMessage(`A verification code was sent to ${email}. Enter it to continue changing your password.`)
      setResetCooldown(60)
      toast.addToast({
        title: 'Verification code sent',
        description: 'Check your email for the numeric verification code.',
        variant: 'success',
      })
    } catch (err: any) {
      setResetError(err?.message?.includes('Supabase client configuration') ? err.message : 'Network error. Check your connection and try again.')
    } finally {
      sendingResetRef.current = false
      setSendingReset(false)
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <section aria-label="Account security" className="rounded-xl border border-gray-200 bg-panel p-6">
        <h2 className="mb-4 text-base font-semibold text-gray-900">Account security</h2>

        {identityState.status === 'error' && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800" role="status">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Some account security details could not be loaded. Session actions below still use your current sign-in.</span>
          </div>
        )}

        <div className="space-y-3 rounded-lg border border-line bg-elevated p-4">
          <div className="flex items-start gap-3">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-gray-900">
                {sessionLoading || identityState.status === 'loading' ? 'Loading account…' : (canonicalEmail || 'Signed-in account')}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-500">
                {emailVerified ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-green-600" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                )}
                <span className={emailVerified ? 'text-green-700' : 'text-amber-700'}>
                  {sessionLoading || identityState.status === 'loading' ? 'Checking verification…' : (emailVerified ? 'Email verified' : 'Email not verified')}
                </span>
              </p>
              <p className="mt-1 text-xs text-gray-500">{statusLabel}</p>
              {accountStatus === 'suspended' && (
                <p className="mt-1 text-xs text-red-600">This account is suspended. Protected actions may be restricted until the account is restored.</p>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-line bg-elevated p-4">
          <h3 className="text-sm font-medium text-gray-900">Current session (this device)</h3>
          <p className="mt-1 text-sm text-gray-500">
            This shows the account currently signed in on this browser. Monovise does not display a full device/location login history here and cannot revoke other sessions from this screen.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => { void handleSignOut() }}
              isLoading={signingOut}
              leftIcon={<LogOut className="h-4 w-4" />}
              disabled={!hasSession || signingOut}
            >
              {signingOut ? 'Signing out…' : 'Sign out on this device'}
            </Button>
            {!hasSession && !sessionLoading && (
              <span className="text-xs text-gray-500">No active session detected.</span>
            )}
          </div>
        </div>
      </section>

      <section aria-label="Password and sign-in" className="rounded-xl border border-gray-200 bg-panel p-6">
        <h2 className="mb-2 text-base font-semibold text-gray-900">Password and sign-in</h2>
        <p className="text-sm text-gray-500">
          Your Monovise account password is managed by Supabase Auth. Monovise does not store or display your account password.
          {` `}
          To change your password, request a verification code sent to your authenticated email and complete verification in-app.
        </p>

        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              onClick={() => { void handlePasswordReset() }}
              isLoading={sendingReset}
              disabled={sendingReset || !canonicalEmail || resetCooldown > 0}
            >
              {sendingReset ? 'Sending verification code…' : resetCooldown > 0 ? `Try again in ${resetCooldown}s` : 'Send verification code'}
            </Button>
            <Link
              to="/verify-recovery"
              state={canonicalEmail ? { email: canonicalEmail } : undefined}
              className="inline-flex items-center text-sm font-medium text-primary-600 hover:text-primary-500"
            >
              Enter verification code
            </Link>
          </div>

          {!canonicalEmail && !sessionLoading && identityState.status !== 'loading' && (
            <p className="text-sm text-amber-700">A signed-in email is required to request a password change.</p>
          )}

          {resetMessage && (
            <div className="flex items-start gap-2 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800" role="status">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{resetMessage}</span>
            </div>
          )}

          {resetError && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{resetError}</span>
            </div>
          )}

          <p className="text-xs text-gray-500">
            For security, password changes are completed through an email verification code. We do not collect your current Supabase password in this screen.
          </p>
        </div>
      </section>
    </div>
  )
}

export default SecurityTab
