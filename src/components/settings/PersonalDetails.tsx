import React, { useEffect, useRef, useState } from 'react'
import { Save, RotateCcw, Check, AlertCircle, ShieldCheck, ShieldAlert } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useToast } from '../ui/Toast'
import Button from '../ui/Button'
import Input from '../ui/Input'
import { useIdentity } from '../../lib/auth/useIdentity'
import { updateAuthenticatedProfile } from '../../lib/auth/profile'

const friendlyProfileError = (code?: string, message?: string): string => {
  switch (code) {
    case 'EMAIL_NOT_VERIFIED':
    case 'PROFILE_UPDATE_NOT_ALLOWED':
      return 'Your email must be verified before updating your profile.'
    case 'INVALID_DISPLAY_NAME':
      return 'Enter a valid display name.'
    case 'NO_SESSION':
      return 'Your session is no longer active. Please sign in again.'
    case 'PROFILE_NOT_FOUND':
      return 'Your profile could not be found.'
    case 'PROFILE_FETCH_FAILED':
    case 'PROFILE_UPDATE_FAILED':
    case 'IDENTITY_UNAVAILABLE':
      return 'Could not update your profile right now. Please try again.'
    default:
      return message || 'Could not update your profile right now. Please try again.'
  }
}

const PersonalDetails: React.FC = () => {
  const { user, setUser } = useApp()
  const toast = useToast()
  const identityState = useIdentity()

  const identity = identityState.status === 'ready' ? identityState.identity : null
  const identityLoading = identityState.status === 'loading'
  const identityUserId = identity?.userId ?? null
  const identityDisplayName = identity?.displayName ?? ''
  const canonicalEmail = identity?.email ?? ''
  const emailVerified = identity?.emailVerified === true

  const [name, setName] = useState('')
  const [initializedForUserId, setInitializedForUserId] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedFlash, setSavedFlash] = useState(false)
  const requestSeqRef = useRef(0)

  // Load/reset draft name from authenticated identity and clear stale feedback on account changes/loading transitions.
  useEffect(() => {
    if (identityState.status === 'loading') {
      setSaveError(null)
      setErrors({})
      setSavedFlash(false)
      if (identityUserId == null) {
        setName('')
        setInitializedForUserId(null)
      }
      return
    }

    if (identityState.status === 'ready' && identity) {
      if (initializedForUserId !== identity.userId) {
        setName(identity.displayName)
        setInitializedForUserId(identity.userId)
        setErrors({})
        setSaveError(null)
        setSavedFlash(false)
      }
      return
    }

    // signedout or error: clear edit state to avoid stale identity display
    setName('')
    setInitializedForUserId(null)
    setErrors({})
    setSaveError(null)
    setSavedFlash(false)
  }, [identityState.status, identityUserId, identity, initializedForUserId])

  const nameReady = identityState.status === 'ready' && initializedForUserId === identityUserId
  const trimmedName = name.trim()
  const dirty = nameReady && trimmedName !== identityDisplayName
  const planLabel = user.role || 'Free'

  const handleSave = async () => {
    if (saving || !nameReady || !identity) return

    const nextErrors: Record<string, string> = {}
    if (!trimmedName) nextErrors.name = 'Name is required'
    setErrors(nextErrors)
    setSaveError(null)
    if (Object.keys(nextErrors).length > 0) return

    const requestId = ++requestSeqRef.current
    const targetUserId = identity.userId
    setSaving(true)

    try {
      const result = await updateAuthenticatedProfile({ display_name: trimmedName })

      // Ignore stale responses (account switch or superseded request).
      if (requestSeqRef.current !== requestId) return
      const current = useIdentity ? null : null
      // Re-check latest identity state via closure inputs is insufficient; rely on current identityState-derived guards below.

      if (!result.ok) {
        setSaveError(friendlyProfileError(result.error?.code, result.error?.message))
        toast.addToast({ title: 'Could not save profile', description: friendlyProfileError(result.error?.code, result.error?.message), variant: 'error' })
        return
      }

      // Only apply if still on the same authenticated user.
      if (initializedForUserId !== targetUserId || !result.identity || result.identity.userId !== targetUserId) {
        return
      }

      const savedName = result.identity.displayName
      setName(savedName)
      setErrors({})
      setSaveError(null)

      // Preserve existing local user structure/fields; update only the local name mirror if present.
      // Do not overwrite unrelated local data (email, role/plan, avatar, preferences stored elsewhere).
      if (user.name !== savedName) {
        setUser({ ...user, name: savedName })
      }

      setSavedFlash(true)
      setTimeout(() => setSavedFlash(false), 1800)
      toast.addToast({ title: 'Profile updated', description: 'Your display name has been saved.', variant: 'success' })
    } finally {
      if (requestSeqRef.current === requestId) {
        setSaving(false)
      }
    }
  }

  const handleReset = () => {
    if (!nameReady || !identity) return
    setName(identity.displayName)
    setErrors({})
    setSaveError(null)
  }

  const verificationLabel = emailVerified ? 'Email verified' : 'Email not verified'
  const canEditName = identityState.status === 'ready'
  const showIdentityError = identityState.status === 'error'

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-primary-600 text-2xl font-bold text-white">
          {(trimmedName.charAt(0) || identityDisplayName.charAt(0) || 'U').toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="text-base font-semibold text-gray-900">{identityDisplayName || (identityLoading ? 'Loading account…' : 'Account')}</p>
          <p className="text-sm text-gray-500">{planLabel} plan</p>
          <p className="text-xs text-gray-500">Local plan label. Subscription status is not verified here.</p>
        </div>
      </div>

      {showIdentityError && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800" role="status">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Some account details could not be loaded. You can still review local settings.</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Full Name"
          value={identityLoading ? '' : name}
          onChange={e => { setName(e.target.value); if (errors.name) setErrors(prev => ({ ...prev, name: '' })); if (saveError) setSaveError(null) }}
          error={errors.name}
          disabled={!canEditName || saving}
          placeholder={identityLoading ? 'Loading…' : 'Your name'}
        />

        <div>
          <Input
            label="Email"
            type="email"
            value={identityLoading ? '' : canonicalEmail}
            readOnly
            disabled
            hint="Your sign-in email is managed by your account and cannot be changed here."
          />
          <div className="mt-2 flex items-center gap-1.5 text-xs">
            {emailVerified ? (
              <ShieldCheck className="h-3.5 w-3.5 text-green-600" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            )}
            <span className={emailVerified ? 'text-green-700' : 'text-amber-700'}>{identityLoading ? 'Checking verification…' : verificationLabel}</span>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-gray-700">Plan</label>
          <div className="w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900">
            {planLabel}
          </div>
          <p className="mt-1 text-xs text-gray-500">Local plan label shown for this workspace. This is not your account authorization role.</p>
        </div>
      </div>

      {saveError && (
        <p className="text-sm text-red-600" role="alert">{saveError}</p>
      )}

      <div className="flex items-center gap-2">
        <Button
          onClick={() => { void handleSave() }}
          disabled={!dirty || saving || !canEditName}
          isLoading={saving}
          leftIcon={savedFlash && !saving ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
        >
          {saving ? 'Saving…' : savedFlash ? 'Saved' : 'Save changes'}
        </Button>
        <Button variant="outline" onClick={handleReset} disabled={!dirty || saving || !canEditName} leftIcon={<RotateCcw className="h-4 w-4" />}>
          Reset
        </Button>
      </div>
    </div>
  )
}

export default PersonalDetails
