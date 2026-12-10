import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { User, Mail, Shield, TrendingUp, Wallet, Target, CheckCircle2, AlertCircle } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { useApp } from '../context/AppContext'
import { useIdentity } from '../lib/auth/useIdentity'

const isSafeAvatarUrl = (value: string | null | undefined): value is string => {
  if (!value) return false
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

const initialsFor = (name: string): string => {
  const trimmed = name.trim()
  if (!trimmed) return 'U'
  return trimmed.charAt(0).toUpperCase()
}

/**
 * Profile page reached from the sidebar account menu.
 *
 * Surfaces the authenticated account identity plus read-only trading totals.
 * Trading records, portfolios, journals and other app data remain local to this browser.
 */
const Profile: React.FC = () => {
  const navigate = useNavigate()
  const { trades, portfolios, goals } = useApp()
  const identityState = useIdentity()
  const [avatarError, setAvatarError] = useState(false)

  const identity = identityState.status === 'ready' ? identityState.identity : null
  const displayName = identity?.displayName ?? 'Account'
  const displayEmail = identity?.email ?? 'Not available'
  const showLoading = identityState.status === 'loading'
  const showError = identityState.status === 'error'
  const avatarUrl = !showLoading && !avatarError && isSafeAvatarUrl(identity?.avatarUrl) ? identity.avatarUrl : null

  useEffect(() => {
    setAvatarError(false)
  }, [identity?.avatarUrl, identity?.userId, identityState.status])

  const closed = trades.filter(t => t.status === 'closed')
  const netPnl = Math.round(closed.reduce((s, t) => s + t.pnl, 0) * 100) / 100

  const stats = [
    { label: 'Trades logged', value: String(trades.length), icon: TrendingUp },
    { label: 'Portfolios', value: String(portfolios.length), icon: Wallet },
    { label: 'Active goals', value: String(goals.filter(g => g.status === 'active').length), icon: Target },
    { label: 'Realized P&L', value: `${netPnl >= 0 ? '+' : ''}$${netPnl.toLocaleString('en-US')}`, icon: TrendingUp },
  ]

  return (
    <div>
      <PageHeader
        title="Profile"
        subtitle="Your Monovise account"
        actions={
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-500"
          >
            Edit profile
          </button>
        }
      />

      <div className="max-w-2xl">
        <div className="flex items-center gap-4 rounded-xl border border-line bg-elevated p-5">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt=""
              aria-hidden="true"
              className="h-14 w-14 shrink-0 rounded-full object-cover"
              onError={() => setAvatarError(true)}
              referrerPolicy="no-referrer"
            />
          ) : showLoading ? (
            <span className="h-14 w-14 shrink-0 animate-pulse rounded-full bg-gray-200" aria-hidden="true" />
          ) : (
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary-600 text-xl font-bold text-white">
              {initialsFor(displayName)}
            </span>
          )}
          <div className="min-w-0">
            {showLoading ? (
              <>
                <div className="h-5 w-40 animate-pulse rounded bg-gray-200" aria-hidden="true" />
                <div className="mt-2 h-4 w-56 animate-pulse rounded bg-gray-100" aria-hidden="true" />
                <div className="mt-2 h-4 w-32 animate-pulse rounded bg-gray-100" aria-hidden="true" />
                <span className="sr-only">Loading account identity</span>
              </>
            ) : (
              <>
                <p className="text-base font-semibold text-gray-900">{displayName}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-sm text-gray-500">
                  <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{displayEmail}</span>
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-sm text-gray-500">
                  {identity?.emailVerified ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-green-600" aria-hidden="true" />
                  ) : (
                    <Shield className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {identity?.emailVerified ? 'Email verified' : 'Email not verified'}
                    {identity?.profileMissing ? ' · Profile details unavailable' : ''}
                  </span>
                </p>
                {showError && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-amber-700">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Some account details could not be loaded.
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map(s => (
            <div key={s.label} className="rounded-xl border border-line bg-elevated p-4">
              <s.icon className="h-4 w-4 text-gray-500" aria-hidden="true" />
              <p className="mt-2 text-lg font-bold tabular-nums text-gray-900">{s.value}</p>
              <p className="text-xs text-gray-500">{s.label}</p>
            </div>
          ))}
        </div>

        <p className="mt-4 flex items-center gap-1.5 text-xs text-gray-500">
          <User className="h-3.5 w-3.5" aria-hidden="true" />
          Account identity is managed by your sign-in. Trading records, journals, portfolios, and goals remain stored locally in this browser.
        </p>
      </div>
    </div>
  )
}

export default Profile
