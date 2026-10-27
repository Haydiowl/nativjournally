import React, { useEffect, useMemo, useState } from 'react'
import PageHeader from '../../components/PageHeader'
import SectionCard from '../../components/dashboard/SectionCard'
import InfoHint from '../../components/ui/InfoHint'
import EmptyState from '../../components/ui/EmptyState'
import ErrorState from '../../components/ui/ErrorState'
import Input from '../../components/ui/Input'
import DarkSelect from '../../components/ui/DarkSelect'
import Badge from '../../components/ui/Badge'
import { SkeletonCard, SkeletonTable } from '../../components/ui/Skeleton'
import AdminDateBar, { AdminCustomRangeModal } from '../../components/admin/AdminDateBar'
import KpiCard from '../../components/admin/KpiCard'
import UnavailablePanel from '../../components/admin/UnavailablePanel'
import SubscriptionGrowthChart from '../../components/admin/SubscriptionGrowthChart'
import SubscriptionDetailDrawer, { SubStatusBadge } from '../../components/admin/SubscriptionDetailDrawer'
import { useAdminBilling } from '../../hooks/useAdminBilling'
import { useAdminStore } from '../../store/adminStore'
import {
  intervalLabel,
  type AdminBillingSub,
} from '../../lib/admin/types'

/** Explicit per-currency display: ISO code first, local thousand grouping.
 *  Currencies are never combined and never converted — no exchange-rate
 *  source exists, a rule the server enforces too. */
const fmtAmount = (n: number): string =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

type WindowFilter = 'all' | 'active-during' | 'started-in'

/**
 * Admin Subscriptions (PRD Phase 3).
 *
 * Everything on this page is server-computed from the operator-provided
 * billing export; the client renders the server's metric statuses verbatim.
 * With no billing source this page stays an honest, clearly-identified
 * integration placeholder — it never invents subscriptions.
 */
const AdminSubscriptions: React.FC = () => {
  const filters = useAdminStore(s => s.filters)
  const { status, data, error, range, rangeError, refreshing, retry } = useAdminBilling()

  const [customOpen, setCustomOpen] = useState(false)
  const [customTouched, setCustomTouched] = useState(filters.preset !== 'custom')
  useEffect(() => {
    if (filters.preset === 'custom' && !customTouched) setCustomOpen(true)
  }, [filters.preset, customTouched])

  const onCustomClick = () => {
    setCustomTouched(true)
    setCustomOpen(true)
  }

  // Directory filters (client-side over the server-provided, sanitized list).
  const [search, setSearch] = useState('')
  const [planFilter, setPlanFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [intervalFilter, setIntervalFilter] = useState('all')
  const [windowFilter, setWindowFilter] = useState<WindowFilter>('all')
  const [openSub, setOpenSub] = useState<AdminBillingSub | null>(null)

  useEffect(() => { setOpenSub(null) }, [data])

  const configured = data?.configured === true
  const subs = useMemo(() => data?.subscriptions ?? [], [data])
  const m = data?.metrics ?? null

  const planOptions = useMemo(() => {
    const names = [...new Set(subs.map(s => s.planName))].sort()
    return [{ value: 'all', label: 'All plans' }, ...names.map(n => ({ value: n, label: n }))]
  }, [subs])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const fromMs = range?.fromMs ?? 0
    const toMs = range?.toMs ?? Number.MAX_SAFE_INTEGER
    return subs.filter(s => {
      if (planFilter !== 'all' && s.planName !== planFilter) return false
      if (statusFilter !== 'all' && s.status !== statusFilter) return false
      if (intervalFilter !== 'all' && s.interval !== intervalFilter) return false
      if (q) {
        const hay = [s.userLabel, s.userId, s.accountId, s.id, s.planName].filter(Boolean).join(' ').toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (windowFilter === 'active-during') {
        const started = Date.parse(s.startTime ?? '')
        const ended = Date.parse(s.canceledAt ?? '')
        const endCandidate = Number.isNaN(ended) ? Number.MAX_SAFE_INTEGER : ended
        if (!Number.isFinite(started) || started > toMs || endCandidate < fromMs) return false
      } else if (windowFilter === 'started-in') {
        const started = Date.parse(s.startTime ?? '')
        if (!Number.isFinite(started) || started < fromMs || started >= toMs) return false
      }
      return true
    })
  }, [subs, search, planFilter, statusFilter, intervalFilter, windowFilter, range])

  return (
    <div data-testid="admin-subscriptions">
      <PageHeader
        title="Subscriptions"
        subtitle="Billing plans, renewals, churn and revenue — computed by the server from the billing source of truth"
      />

      <AdminDateBar range={range} onCustomClick={onCustomClick} customDialogOpen={customOpen} />
      <AdminCustomRangeModal isOpen={customOpen} onClose={() => setCustomOpen(false)} />

      {rangeError && (
        <div className="mb-4 rounded-lg border border-yellow-500/30 bg-yellow-50 p-3 text-sm text-yellow-600" role="alert">
          {rangeError}
        </div>
      )}

      {error ? (
        <ErrorState title="Could not load subscription data" description={error} onRetry={retry} />
      ) : status === 'loading' && !data ? (
        <div role="status" aria-label="Loading subscriptions">
          <SkeletonCard />
          <div className="mt-4">
            <SkeletonTable rows={4} cols={5} />
          </div>
        </div>
      ) : (
        <div className={refreshing ? 'opacity-70 transition-opacity' : ''}>

          {/* ---- Integration-state notice (honest placeholder) ---- */}
          {!configured && (
            <section aria-label="Billing source status" className="mb-6">
              <div className="rounded-lg border border-gray-200 bg-panel p-4 sm:p-5">
                <h3 className="text-[15px] font-semibold text-gray-900">No billing source is configured yet</h3>
                <p className="mt-1.5 text-sm text-gray-600">
                  Monovise has no billing provider integration in this build, so there are no
                  customer billing records. The metrics below stay "Not yet tracked" until one exists.
                </p>
                <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />
                <p className="text-xs leading-relaxed text-gray-500">
                  This module is integration-ready: it activates automatically when the
                  operator-provided billing file exists at
                  <code className="mx-1 rounded bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-gray-700">
                    server-data/billing/subscriptions.json
                  </code>
                  (schema documented in <span className="font-medium text-gray-600">ADMIN_PANEL.md, §7</span>).
                  {data?.configError && (
                    <> The current export could not be processed: <span className="text-red-600">{data.configError}</span></>
                  )}
                </p>
              </div>
            </section>
          )}

          {/* ---- KPI: revenue & subscription states ---- */}
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Subscription states</h3>
          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Active paid subscriptions"
              info="Live paid subscriptions (active and past-due) at generation time. De-duplicated records; trials and one-time plans excluded."
              value={isAvail(m?.activePaid) ? String(m!.activePaid.count) : undefined}
              unavailableReason={unavailReason(m?.activePaid)}
            />
            <KpiCard
              label="Active free-plan accounts"
              info="Free-plan accounts require the server-side user account registry, which does not exist yet."
              unavailableReason={unavailReason(m?.activeFreeAccounts)}
            />
            <KpiCard
              label="Active trials"
              info="Subscriptions currently in a trialing state. Trials contribute no revenue until they convert."
              value={isAvail(m?.trials) ? String(m!.trials.count) : undefined}
              unavailableReason={unavailReason(m?.trials)}
            />
            <KpiCard
              label="Past-due"
              info="Subscriptions whose latest payment failed but whose billing cycle is still open (dunning). Included in MRR during recovery."
              value={isAvail(m?.pastDue) ? String(m!.pastDue.count) : undefined}
              unavailableReason={unavailReason(m?.pastDue)}
            />
          </div>
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="New paid subscriptions"
              info="Paid subscriptions that started inside the selected window, compared with the previous window when the export covers it."
              value={isAvail(m?.newPaid) ? String(m!.newPaid.count) : undefined}
              delta={
                isAvail(m?.newPaid) && m!.newPaid.comparisonAvailable && m!.newPaid.previousCount !== null
                  ? `${m!.newPaid.count - m!.newPaid.previousCount >= 0 ? '+' : ''}${m!.newPaid.count - m!.newPaid.previousCount} vs prev`
                  : undefined
              }
              caption={isAvail(m?.newPaid) && m!.newPaid.comparisonAvailable
                ? `Previous period: ${m!.newPaid.previousCount}`
                : 'Previous period not covered by the export data'}
              unavailableReason={unavailReason(m?.newPaid)}
            />
            <KpiCard
              label="Canceled"
              info="Subscriptions whose effective end date (canceledAt or period end) fell inside the selected window."
              value={isAvail(m?.canceled) ? String(m!.canceled.count) : undefined}
              unavailableReason={unavailReason(m?.canceled)}
            />
            <KpiCard
              label="Failed payments"
              info="Subscription records whose latest payment attempt failed — recovery status lives on each subscription."
              value={isAvail(m?.failedPayments) ? String(m!.failedPayments.count) : undefined}
              unavailableReason={unavailReason(m?.failedPayments)}
            />
            <KpiCard
              label="Free → paid conversion"
              info="Requires the free cohort from the server-side user registry, which does not exist yet."
              unavailableReason={unavailReason(m?.conversionRate)}
            />
          </div>

          {configured && (
            <>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Revenue</h3>
              <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                  label="MRR (gross, recurring)"
                  info={`MRR is gross recurring revenue normalized monthly, one row per currency — currencies are never combined because no verifiable exchange-rate source exists. ${m && isAvail(m.mrr) ? m.mrr.note : ''}`}
                  value={
                    isAvail(m?.mrr) && m!.mrr.byCurrency.length > 0
                      ? m!.mrr.byCurrency.map(r => `${r.currency} ${fmtAmount(r.amount)}`).join('  ·  ')
                      : isAvail(m?.mrr) ? 'No qualifying subscriptions' : undefined
                  }
                  caption={isAvail(m?.mrr)
                    ? `${m!.mrr.subscribers} recurring subscriber${m!.mrr.subscribers === 1 ? '' : 's'}${m!.mrr.pastDueIncluded > 0 ? ` · ${m!.mrr.pastDueIncluded} past-due included` : ''}`
                    : undefined}
                  unavailableReason={unavailReason(m?.mrr)}
                />
                <KpiCard
                  label="Subscription churn"
                  info="Canceled in the window ÷ paid-and-live subscriptions at the window start. A zero cohort reports no rate rather than a fabricated 0%."
                  value={isAvail(m?.churn) && m!.churn.rate !== null ? `${m!.churn.rate.toFixed(1)}%` : undefined}
                  caption={isAvail(m?.churn)
                    ? m!.churn.rate !== null
                      ? `${m!.churn.canceledInWindow} of ${m!.churn.cohortStart} window-start subscribers`
                      : `No subscribers were live at the window start (${m!.churn.canceledInWindow} canceled)`
                    : undefined}
                  unavailableReason={unavailReason(m?.churn)}
                />
                <KpiCard
                  label="Paying accounts"
                  info="Distinct user accounts behind live paid subscriptions, de-duplicated by user id. Billing-record view only — not a user-registry metric."
                  value={isAvail(m?.premiumUsers) ? String(m!.premiumUsers.count) : undefined}
                  unavailableReason={unavailReason(m?.premiumUsers)}
                />
                <KpiCard
                  label="Net revenue"
                  info="Not available: the export contains no fees, refunds, taxes or discounts, so net revenue is undefined — never estimated from gross."
                  unavailableReason={m
                    ? (isAvail(m.mrr)
                      ? 'No fees, refunds, taxes or discounts exist in the billing source; only gross recurring revenue exists.'
                      : unavailReason(m.mrr))
                    : 'Billing source not configured.'}
                />
              </div>
            </>
          )}

          {/* ---- Visual panels ---- */}
          <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SectionCard
              title="Plan distribution"
              subtitle="Live paid and trialing subscriptions per plan and currency."
              info={
                <InfoHint content="Counts of live paid (active + past-due) and trialing subscriptions, grouped by plan and currency, with the monthly revenue each group contributes. Trialing records contribute zero revenue." />
              }
            >
              {m && isAvail(m.planDistribution) && m.planDistribution.rows.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="text-xs text-gray-500">
                        <th className="pb-2 font-medium">Plan</th>
                        <th className="pb-2 font-medium">Currency</th>
                        <th className="pb-2 text-right font-medium">Active</th>
                        <th className="pb-2 text-right font-medium">Trialing</th>
                        <th className="pb-2 text-right font-medium">MRR / month</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {m.planDistribution.rows.map(r => (
                        <tr key={`${r.plan}-${r.currency}`}>
                          <td className="py-2 text-gray-900">{r.plan}</td>
                          <td className="py-2 text-gray-600">{r.currency}</td>
                          <td className="py-2 text-right tabular-nums text-gray-900">{r.active}</td>
                          <td className="py-2 text-right tabular-nums text-gray-600">{r.trialing}</td>
                          <td className="py-2 text-right tabular-nums text-gray-900">{r.currency} {fmtAmount(r.monthly)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] text-gray-500">
                    Revenue rows are per currency — never summed across currencies.
                  </p>
                </div>
              ) : (
                <div className="flex h-[240px] items-center justify-center">
                  <EmptyState title="No plan data" description={unavailReason(m?.planDistribution)} className="py-0" />
                </div>
              )}
            </SectionCard>

            <SectionCard
              title="Subscription growth"
              subtitle="Starts and effective cancellations per UTC day, from real export timestamps."
              info={
                <InfoHint content="Only events the billing export actually records: subscription starts (their startTime) and effective cancellations (canceledAt or period end) inside the selected window. The export is a snapshot — no historical MRR trend exists in it, so none is shown." />
              }
            >
              {m && m.growthDaily.daily.some(d => d.starts > 0 || d.cancels > 0) ? (
                <SubscriptionGrowthChart daily={m.growthDaily.daily} />
              ) : (
                <div className="flex h-[240px] items-center justify-center">
                  <EmptyState
                    title="No subscription activity in this window"
                    description={
                      configured
                        ? 'No starts or effective cancellations were recorded in the selected range.'
                        : 'This panel activates with the billing source.'
                    }
                    className="py-0"
                  />
                </div>
              )}
            </SectionCard>
          </div>

          {/* ---- Directory ---- */}
          <SectionCard
            title="Subscription directory"
            subtitle={
              configured
                ? `${subs.length} record${subs.length === 1 ? '' : 's'} · ${filtered.length} shown · click a row for details`
                : 'No billing source is configured yet.'
            }
            info={
              <InfoHint content="Every record the billing export carries, shape-validated and de-duplicated by subscription id. Filters are client-side; the server already did the authoritative metric math." />
            }
          >
            {configured && subs.length > 0 ? (
              <div className="flex flex-col">
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <Input
                    id="admin-subscriptions-search"
                    type="search"
                    placeholder="Search user, account or subscription id…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="min-w-[220px] flex-none sm:w-64"
                  />
                  <DarkSelect
                    inline
                    aria-label="Filter by plan"
                    value={planFilter}
                    onChange={setPlanFilter}
                    options={planOptions}
                  />
                  <DarkSelect
                    inline
                    aria-label="Filter by status"
                    value={statusFilter}
                    onChange={setStatusFilter}
                    options={[
                      { value: 'all', label: 'All statuses' },
                      { value: 'active', label: 'Active' },
                      { value: 'trialing', label: 'Trialing' },
                      { value: 'past_due', label: 'Past due' },
                      { value: 'canceled', label: 'Canceled' },
                      { value: 'incomplete', label: 'Incomplete' },
                    ]}
                  />
                  <DarkSelect
                    inline
                    aria-label="Filter by billing interval"
                    value={intervalFilter}
                    onChange={setIntervalFilter}
                    options={[
                      { value: 'all', label: 'All intervals' },
                      { value: 'month', label: 'Monthly' },
                      { value: 'quarter', label: 'Quarterly' },
                      { value: 'year', label: 'Yearly' },
                      { value: 'one_time', label: 'One-time' },
                    ]}
                  />
                  <DarkSelect
                    inline
                    aria-label="Filter by date window"
                    value={windowFilter}
                    onChange={v => setWindowFilter(v as WindowFilter)}
                    options={[
                      { value: 'all', label: 'All time' },
                      { value: 'started-in', label: `Started in ${range?.label.toLowerCase() ?? 'window'}` },
                      { value: 'active-during', label: `Active during ${range?.label.toLowerCase() ?? 'window'}` },
                    ]}
                  />
                </div>

                <div className="overflow-x-auto rounded-lg border border-gray-200">
                  <table className="w-full text-left text-[13px]">
                    <thead className="bg-elevated">
                      <tr className="text-xs text-gray-500">
                        <th className="p-3 font-medium">User · Account</th>
                        <th className="p-3 font-medium">Plan</th>
                        <th className="p-3 font-medium">Status</th>
                        <th className="p-3 font-medium">Interval</th>
                        <th className="p-3 font-medium">Started</th>
                        <th className="p-3 font-medium">Period / trial end</th>
                        <th className="p-3 font-medium">Latest payment</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {filtered.map(s => (
                        <tr
                          key={s.id}
                          onClick={() => setOpenSub(s)}
                          className="cursor-pointer transition-colors hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500"
                          tabIndex={0}
                          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenSub(s) } }}
                          aria-label={`Subscription ${s.planName} for ${s.userLabel ?? s.id}`}
                        >
                          <td className="p-3">
                            <span className="block truncate text-gray-900">{s.userLabel ?? s.userId ?? '—'}</span>
                            <span className="block truncate text-[11px] text-gray-500">{s.accountId ?? s.id}</span>
                          </td>
                          <td className="p-3 text-gray-900">{s.planName}</td>
                          <td className="p-3"><SubStatusBadge sub={s} /></td>
                          <td className="p-3 text-gray-600">{intervalLabel(s.interval)}</td>
                          <td className="p-3 text-gray-600 tabular-nums">
                            {s.startTime ? new Date(s.startTime).toISOString().slice(0, 10) : '—'}
                          </td>
                          <td className="p-3 text-gray-600 tabular-nums">
                            {s.status === 'trialing' && s.trialEnd
                              ? (new Date(s.trialEnd).toISOString().slice(0, 10) + ' (trial)')
                              : s.currentPeriodEnd
                                ? new Date(s.currentPeriodEnd).toISOString().slice(0, 10)
                                : '—'}
                          </td>
                          <td className="p-3">
                            {s.latestPayment.status === 'paid' ? (
                              <Badge variant="success" size="xs" dot>Paid</Badge>
                            ) : s.latestPayment.status === 'failed' ? (
                              <Badge variant="danger" size="xs" dot>Failed</Badge>
                            ) : s.latestPayment.status === 'refunded' ? (
                              <Badge variant="warning" size="xs" dot>Refunded</Badge>
                            ) : (
                              <Badge variant="default" size="xs">None</Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                      {filtered.length === 0 && (
                        <tr>
                          <td colSpan={7} className="p-6 text-center text-sm text-gray-500">
                            No subscriptions match the current filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-gray-500">
                  {data?.provider ? `Provider: ${data.provider}. ` : ''}
                  Period-over-period comparisons exist only when both windows are covered by the
                  export; currency amounts are never combined across currencies.
                </p>
              </div>
            ) : (
              <EmptyState
                title="No subscriptions to list"
                description={
                  configured
                    ? 'The billing export is configured but carries no subscription records.'
                    : data?.configError
                      ? 'The billing export exists but is malformed and could not be read.'
                      : 'The directory activates once the billing export exists on the server.'
                }
                className="py-8"
              />
            )}
          </SectionCard>

          {configured && data?.notes && (
            <p className="mt-3 text-[11px] leading-relaxed text-gray-500">
              {data.notes.join(' ')}
            </p>
          )}

          <SubscriptionDetailDrawer
            sub={openSub}
            onClose={() => setOpenSub(null)}
            providerName={data?.provider ?? null}
          />
        </div>
      )}
    </div>
  )
}

type MetricBlock = { status?: unknown } | undefined

const isAvail = (b: unknown): b is { status: 'available' } & Record<string, any> =>
  !!b && typeof b === 'object' && (b as MetricBlock)?.status === 'available'

const unavailReason = (b: unknown): string | undefined =>
  isAvail(b) ? undefined
    : b && typeof b === 'object' && typeof (b as { reason?: unknown }).reason === 'string'
      ? (b as { reason: string }).reason
      : undefined

export default AdminSubscriptions
