import React from 'react'
import { useNavigate } from 'react-router-dom'
import { User, Mail, Shield, TrendingUp, Wallet, Target } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { useApp } from '../context/AppContext'

/**
 * Profile page reached from the sidebar account menu.
 *
 * Surfaces the existing stored user record plus read-only account totals so
 * the destination is a real, functional page rather than a dead link.
 */
const Profile: React.FC = () => {
  const navigate = useNavigate()
  const { user, trades, portfolios, goals } = useApp()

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
        subtitle="Your nativJournal account"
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
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary-600 text-xl font-bold text-white">
            {user.name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="text-base font-semibold text-gray-900">{user.name}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-gray-500">
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {user.email}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-gray-500">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              {user.role} plan
            </p>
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
          Your profile is stored locally in this browser. Nothing is uploaded.
        </p>
      </div>
    </div>
  )
}

export default Profile
