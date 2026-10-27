import React, { useEffect, useRef, useState } from 'react'
import { Lock, Eye, EyeOff } from 'lucide-react'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
import { adminLogin, AdminApiError } from '../../lib/admin/api'
import { useAdminStore } from '../../store/adminStore'

/**
 * Admin sign-in (PRD Phase 1 §2).
 *
 * Not the trading app's local sign-in: here the password is sent to the
 * server, verified with a timing-safe compare, and exchanged for an
 * HttpOnly session cookie. There is deliberately no registration flow and
 * no way to reach admin UI without the server's approval — unauthorized
 * visitors learn nothing more than this screen.
 *
 * Deep links keep working: AdminLayout renders the target admin route at
 * the current URL the moment the session becomes valid.
 */
const AdminSignIn: React.FC = () => {
  const setAuth = useAdminStore(s => s.setAuth)

  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting || password.length === 0) return
    setSubmitting(true)
    setError(null)
    try {
      await adminLogin(password)
      setAuth('signedin')
      setPassword('')
    } catch (err) {
      if (err instanceof AdminApiError) {
        setError(err.message)
      } else {
        setError('Unexpected error. Please try again.')
      }
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-panel px-4">
      <div className="w-full max-w-sm rounded-xl border border-line bg-elevated p-8 text-center shadow-sm">
        <img
          src="/images/monovies-mark.png"
          alt=""
          aria-hidden="true"
          draggable={false}
          className="mx-auto h-12 w-auto select-none"
        />
        <h1 className="mt-4 text-xl font-bold text-gray-900">Monovies</h1>
        <p className="mt-1 text-sm text-gray-500">Admin Panel</p>
        <p className="mt-6 text-sm text-gray-600">
          Restricted area. Sign in with the operator password — the server
          verifies every admin request against the session it issues.
        </p>
        <form onSubmit={handleSubmit} className="mt-6 text-left">
          <Input
            ref={inputRef}
            id="admin-password"
            label="Operator password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={e => { setPassword(e.target.value); if (error) setError(null) }}
            error={error ?? undefined}
            isError={!!error}
            disabled={submitting}
            rightIcon={
              <button
                type="button"
                onClick={() => setShowPassword(s => !s)}
                className="rounded p-0.5 transition-colors hover:text-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            }
          />
          <Button
            type="submit"
            variant="primary"
            size="md"
            className="mt-5 w-full"
            isLoading={submitting}
            leftIcon={!submitting ? <Lock className="h-4 w-4" /> : undefined}
          >
            Sign in to Admin Panel
          </Button>
        </form>
      </div>
    </div>
  )
}

export default AdminSignIn
