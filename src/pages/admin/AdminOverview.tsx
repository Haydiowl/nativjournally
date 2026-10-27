import React, { useEffect, useState } from 'react'
import PageHeader from '../../components/PageHeader'
import SectionCard from '../../components/dashboard/SectionCard'
import InfoHint from '../../components/ui/InfoHint'
import EmptyState from '../../components/ui/EmptyState'
import ErrorState from '../../components/ui/ErrorState'
import { SkeletonCard, SkeletonTable } from '../../components/ui/Skeleton'
import AdminDateBar, { AdminCustomRangeModal } from '../../components/admin/AdminDateBar'
import KpiCard from '../../components/admin/KpiCard'
import ServerActivityChart from '../../components/admin/ServerActivityChart'
import RecentEvents from '../../components/admin/RecentEvents'
import UnavailablePanel from '../../components/admin/UnavailablePanel'
import { useAdminOverview } from '../../hooks/useAdminOverview'
import { useAdminStore } from '../../store/adminStore'
import {
  metricReason,
  isSystemEvents,
  isDisplayMetric,
  type SystemEventsMetric,
  type AvailableDisplayMetric,
} from '../../lib/admin/types'

/** A KPI tile wired to the server's metric block: rendering the ready-made
 *  display when the server computed one (Phase 3 billing convergence), the
 *  honest unavailable reason otherwise. */
const metricTile = (block: unknown): {
  value?: string
  caption?: string
  delta?: string
  unavailableReason?: string
} =>
  isDisplayMetric(block as AvailableDisplayMetric)
    ? { value: (block as AvailableDisplayMetric).display, caption: (block as AvailableDisplayMetric).caption, delta: (block as AvailableDisplayMetric).delta }
    : { unavailableReason: metricReason(block as never) }

const USER_GROUP_KPI: { key: string; label: string; info: string }[] = [
  { key: 'totalUsers', label: 'Registered users', info: 'Every user account that exists on the server. Requires a server-side account registry.' },
  { key: 'newRegistrations', label: 'New registrations', info: 'Accounts created within the selected period, compared with the previous equivalent period.' },
  { key: 'dau', label: 'Daily active users', info: 'Unique users active on any given day, deduplicated per user — never raw events.' },
  { key: 'wau', label: 'Weekly active users', info: 'Unique users active at least once per rolling 7-day window.' },
  { key: 'mau', label: 'Monthly active users', info: 'Unique users active at least once per rolling 30-day window.' },
  { key: 'inactiveUsers', label: 'Inactive users', info: 'Registered users with no recorded activity in an extended window.' },
  { key: 'premiumUsers', label: 'Premium subscribers', info: 'Users on a paid plan, from server-side billing or plan records.' },
  { key: 'freeUsers', label: 'Free-plan users', info: 'Users on the free plan, from server-side plan records.' },
]

const BUSINESS_GROUP_KPI: { key: string; label: string; info: string }[] = [
  { key: 'mrr', label: 'MRR', info: 'Monthly recurring revenue from verified billing records, not estimates.' },
  { key: 'newPaidSubscriptions', label: 'New paid subscriptions', info: 'Paid upgrades that began within the selected period.' },
  { key: 'churnedSubscriptions', label: 'Cancellations / churn', info: 'Active subscriptions that ended within the selected period.' },
  { key: 'failedPayments', label: 'Failed payments', info: 'Payment attempts requiring attention, from billing provider records.' },
]

/**
 * Admin Overview (PRD Phase 1 §4).
 *
 * Every tile/panel is wired to the response of /api/admin/overview. The
 * server declares each metric's status: `available` metrics render their
 * real numbers; `unavailable` metrics render the server's dependency reason
 * in an honest "Not yet tracked" state. Nothing here is invented, and a
 * fresh install legitimately shows an empty activity trail.
 */
const AdminOverview: React.FC = () => {
  const filters = useAdminStore(s => s.filters)
  const { status, data, error, range, rangeError, refreshing, retry } = useAdminOverview()

  const [customOpen, setCustomOpen] = useState(false)
  // First visit to Custom opens the dialog; polite, no dead dropdown.
  const [customTouched, setCustomTouched] = useState(filters.preset !== 'custom')
  useEffect(() => {
    if (filters.preset === 'custom' && !customTouched) setCustomOpen(true)
  }, [filters.preset, customTouched])

  const metrics = data?.metrics ?? null
  const events: SystemEventsMetric | null = isSystemEvents(metrics?.systemEvents) ? metrics!.systemEvents : null

  const onCustomClick = () => {
    setCustomTouched(true)
    setCustomOpen(true)
  }

  return (
    <div data-testid="admin-overview">
      <PageHeader
        title="Admin Overview"
        subtitle="Server-side metrics for the Monovies admin panel"
        actions={
          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-gray-500 sm:inline">
              Generated {data ? new Date(data.generatedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '—'}
            </span>
          </div>
        }
      />

      <AdminDateBar range={range} onCustomClick={onCustomClick} customDialogOpen={customOpen} />
      <AdminCustomRangeModal isOpen={customOpen} onClose={() => setCustomOpen(false)} />

      {rangeError && (
        <div className="mb-4 rounded-lg border border-yellow-500/30 bg-yellow-50 p-3 text-sm text-yellow-600" role="alert">
          {rangeError}
        </div>
      )}

      {error ? (
        <ErrorState
          title="Could not load admin data"
          description={error}
          onRetry={retry}
        />
      ) : status === 'loading' && !data ? (
        <div role="status" aria-label="Loading admin overview">
          <SkeletonCard />
          <div className="mt-4">
            <SkeletonTable rows={2} cols={4} />
          </div>
        </div>
      ) : (
        <div className={refreshing ? 'opacity-70 transition-opacity' : ''}>

          {/* ---- Users ---- */}
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Users</h3>
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {USER_GROUP_KPI.map(k => {
            const tile = metricTile(metrics?.[k.key])
            return (
              <KpiCard
                key={k.key}
                label={k.label}
                info={k.info}
                value={tile.value}
                caption={tile.caption}
                delta={tile.delta}
                unavailableReason={tile.unavailableReason}
              />
            )
          })}
        </div>

        {/* ---- Business ---- */}
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Business</h3>
        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {BUSINESS_GROUP_KPI.map(k => {
            const tile = metricTile(metrics?.[k.key])
            return (
              <KpiCard
                key={k.key}
                label={k.label}
                info={k.info}
                value={tile.value}
                caption={tile.caption}
                delta={tile.delta}
                unavailableReason={tile.unavailableReason}
              />
            )
          })}
        </div>

          {/* ---- System (the data the server actually has) ---- */}
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">System</h3>
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Server events"
              info="Every event the server actually handled and logged in the window (admin sign-ins, admin API denials, AI requests, server starts)."
              value={events ? events.total.toLocaleString('en-US') : undefined}
              caption={events
                ? `Previous period: ${events.previousTotal.toLocaleString('en-US')}`
                : 'Waiting for server data.'}
              delta={events ? `${events.delta >= 0 ? '+' : ''}${events.delta} vs prev` : undefined}
            />
            <KpiCard
              label="Admin sessions"
              info="Successful admin sign-ins in the window — a failed attempt always shows in the audit trail."
              value={events ? events.adminLogins.toLocaleString('en-US') : undefined}
              caption={events
                ? `Failed attempts: ${events.adminLoginFailures.toLocaleString('en-US')} (prev: ${events.previousAdminLoginFailures.toLocaleString('en-US')})`
                : 'Waiting for server data.'}
              delta={events ? `${events.adminLogins - events.previousAdminLogins >= 0 ? '+' : ''}${events.adminLogins - events.previousAdminLogins} vs prev` : undefined}
            />
            <KpiCard
              label="AI requests"
              info="Chart extraction and price-verification requests served in the window (successes and failures)."
              value={events ? events.aiRequests.toLocaleString('en-US') : undefined}
              caption="Logged from the /api AI endpoints."
            />
            <KpiCard
              label="Event types"
              info="Distinct kinds of server events observed in the window."
              value={events ? String(Object.keys(events.byType).length) : undefined}
              caption="Grows as new server features send events."
            />
          </div>

          {/* ---- Visual analytics ---- */}
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Visual analytics</h3>
          <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SectionCard
              title="Server activity"
              subtitle={`Events handled per UTC day, ${range?.label.toLowerCase() ?? 'in the selected period'}.`}
              info={
                <InfoHint content="Live server data: admin sign-in successes and failures, unauthorized admin API attempts, AI extraction/verification requests, and server starts. Days with no events stay on the axis at zero." />
              }
            >
              {events && events.total > 0 ? (
                <ServerActivityChart metric={events} />
              ) : (
                <div className="flex h-[240px] items-center justify-center">
                  <EmptyState
                    title="No server events yet"
                    description="Events appear here the moment the server records them — admin sign-ins, AI requests, and starts. Nothing is seeded or backfilled."
                    className="py-0"
                  />
                </div>
              )}
            </SectionCard>

            <UnavailablePanel
              title="Registration growth"
              reason={metricReason(metrics?.newRegistrations)}
            />
            <UnavailablePanel
              title="Active-user trends"
              reason={metricReason(metrics?.dau)}
            />
            <UnavailablePanel
              title="Free vs Premium distribution"
              reason={metricReason(metrics?.premiumUsers)}
            />
            <UnavailablePanel
              title="Subscription revenue trend"
              reason={metricReason(metrics?.mrr)}
            />
          </div>

          {/* ---- Recent events ---- */}
          <SectionCard
            title="Recent events"
            subtitle="The newest administrative and system events the server recorded, newest first."
            info={
              <InfoHint content="A compact audit trail of server-side activity. Event types: admin sign-ins (success/failure), unauthorized admin API attempts, AI extraction and verification calls, and server starts." />
            }
          >
            {events && events.recent.length > 0 ? (
              <RecentEvents events={events.recent} />
            ) : (
              <EmptyState
                title="Nothing to show yet"
                description="Once the server records events they are listed here, newest first."
                className="py-6"
              />
            )}
          </SectionCard>
        </div>
      )}
    </div>
  )
}

export default AdminOverview
