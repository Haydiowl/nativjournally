import React, { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import Button from '../../components/ui/Button'
import PageHeader from '../../components/PageHeader'
import SectionCard from '../../components/dashboard/SectionCard'
import InfoHint from '../../components/ui/InfoHint'
import EmptyState from '../../components/ui/EmptyState'
import ErrorState from '../../components/ui/ErrorState'
import { SkeletonCard, SkeletonTable } from '../../components/ui/Skeleton'
import AdminDateBar, { AdminCustomRangeModal } from '../../components/admin/AdminDateBar'
import KpiCard from '../../components/admin/KpiCard'
import DeviceActivityChart from '../../components/admin/DeviceActivityChart'
import { useAdminAnalytics } from '../../hooks/useAdminAnalytics'
import { useAdminStore } from '../../store/adminStore'
import { adminLogout } from '../../lib/admin/api'
import type { AdminAnalyticsData } from '../../lib/admin/types'

/**
 * Growth & Product Analytics (PRD Phase 4).
 *
 * Every figure is computed by the server from the append-only product-event
 * log; the client renders it verbatim with the existing module conventions:
 * no event/unique conflation, no invented acquisition data, trailing
 * cohorts marked "observing" instead of 0%, and all qualifying events and
 * windows printed under Definitions. "Users" are labelled what they are:
 * anonymous local devices — this build has no account registry.
 */
const AdminAnalytics: React.FC = () => {
  const filters = useAdminStore(s => s.filters)
  const setAuth = useAdminStore(s => s.setAuth)
  const { status, data, error, range, rangeError, refreshing, retry } = useAdminAnalytics()

  const [customOpen, setCustomOpen] = useState(false)
  const [customTouched, setCustomTouched] = useState(filters.preset !== 'custom')
  useEffect(() => {
    if (filters.preset === 'custom' && !customTouched) setCustomOpen(true)
  }, [filters.preset, customTouched])

  const configured = data?.configured === true
  const k = data?.kpis ?? null
  const hasCohorts = (data?.cohorts.length ?? 0) > 0
  const hasTrend = (data?.trends.dailyActive ?? []).some(d => d.count > 0)

  const deltaPill = (c: { units: number; prevUnits: number } | undefined): string | undefined => {
    if (!c) return undefined
    return `${c.units - c.prevUnits >= 0 ? '+' : ''}${c.units - c.prevUnits} vs prev`
  }

  const onExport = async () => {
    if (!range) return
    try {
      const res = await fetch(
        `/api/admin/analytics/export?from=${new Date(range.fromMs).toISOString()}&to=${new Date(range.toMs).toISOString()}`,
        { credentials: 'same-origin' },
      )
      if (res.status === 401) {
        // The server revokes the session — the client only reacts (Phase 1).
        setAuth('signedout')
        analyticsLogoutSafe()
        return
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `monovise-analytics-${new Date(range.fromMs).toISOString().slice(0, 10)}-${new Date(range.toMs).toISOString().slice(0, 10)}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      // The export failed — say so instead of silently downloading nothing.
      window.alert('Could not download the export. Check that the Monovise server is running.')
    }
  }

  return (
    <div data-testid="admin-analytics">
      <PageHeader
        title="Analytics"
        subtitle="Acquisition, activation, retention and feature adoption — computed by the server from the product-event log"
        actions={
          <Button
            variant="default"
            size="sm"
            onClick={onExport}
            className="px-3 text-[13px]"
            leftIcon={<Download className="h-4 w-4" />}
          >
            Export aggregate CSV
          </Button>
        }
      />

      <AdminDateBar range={range} onCustomClick={() => setCustomOpen(true)} customDialogOpen={customOpen} />
      <AdminCustomRangeModal isOpen={customOpen} onClose={() => setCustomOpen(false)} />

      {rangeError && (
        <div className="mb-4 rounded-lg border border-yellow-500/30 bg-yellow-50 p-3 text-sm text-yellow-600" role="alert">
          {rangeError}
        </div>
      )}

      {error ? (
        <ErrorState title="Could not load analytics" description={error} onRetry={retry} />
      ) : status === 'loading' && !data ? (
        <div role="status" aria-label="Loading analytics">
          <SkeletonCard />
          <div className="mt-4">
            <SkeletonTable rows={4} cols={5} />
          </div>
        </div>
      ) : (
        <div className={refreshing ? 'opacity-70 transition-opacity' : ''}>

          {/* ---- Source state ---- */}
          <section aria-label="Analytics source status" className="mb-6">
            <div className="rounded-lg border border-gray-200 bg-panel p-4 sm:p-5">
              <h3 className="text-[15px] font-semibold text-gray-900">
                {configured
                  ? `Product-event log: ${data!.dataSource.totalEvents.toLocaleString()} event${data!.dataSource.totalEvents === 1 ? '' : 's'} recorded since ${data!.dataSource.coverageFrom?.slice(0, 10) ?? '—'}`
                  : 'No product events recorded yet'}
              </h3>
              <p className="mt-1.5 text-sm text-gray-600">
                {configured
                  ? `The unit of every count below is ${data!.dataSource.unitTerm}. No account registry exists, so user-level metrics are not claimed.`
                  : 'The tracking layer is wired to real product actions (app opens, trades, journal entries, goals). Charts stay honestly empty until real events arrive — nothing is seeded or backfilled.'}
              </p>
            </div>
          </section>

          {/* ---- KPIs: activation & retention ---- */}
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Engagement</h3>
          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Active devices"
              info={`${data?.definitions.active ?? ''} Distinct anonymous device ids inside the window — not event counts.`}
              value={k ? String(k.activeCurrent.units) : undefined}
              delta={deltaPill(k?.activeCurrent)}
              caption={k ? `Previous period: ${k.activeCurrent.prevUnits}` : undefined}
            />
            <KpiCard
              label="New devices"
              info={`${data?.definitions.new ?? ''} The closest honest "registrations" figure: first-ever events in the window. No account registry exists, so these are not claimed as registrations.`}
              value={k ? String(k.newUnits.units) : undefined}
              delta={deltaPill(k?.newUnits)}
              caption={k ? `Previous period: ${k.newUnits.prevUnits}` : undefined}
            />
            <KpiCard
              label="Returning devices"
              info={`${data?.definitions.returning ?? ''}`}
              value={k ? String(k.returningUnits.units) : undefined}
            />
            <KpiCard
              label="Inactive devices"
              info={`Previously active devices with no event in the window (PRD §3 "inactive users" at device level).`}
              value={k ? String(k.inactiveUnits.units) : undefined}
            />
          </div>
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Reactivated devices"
              info={`${data?.definitions.reactivated ?? ''}`}
              value={k && k.reactivatedUnits.units > 0 ? String(k.reactivatedUnits.units) : k ? '0' : undefined}
              caption={k ? `quiet ≥ ${k.reactivatedUnits.gapDays} days, active again` : undefined}
            />
            <KpiCard
              label="Activation rate"
              info={`${data?.definitions.activation ?? ''}`}
              value={data && data.activation.ratePct !== null ? `${data.activation.ratePct.toFixed(1)}%` : '—'}
              caption={data && data.activation.of > 0
                ? `${data.activation.activated} of ${data.activation.of} new devices`
                : 'No new-device cohort in this window'}
            />
            <KpiCard
              label="Events in window"
              info={`${data?.definitions.eventsVsUnits ?? ''}`}
              value={k ? String(k.totalEvents.events) : undefined}
              delta={k ? `${k.totalEvents.events - k.totalEvents.prevEvents >= 0 ? '+' : ''}${k.totalEvents.events - k.totalEvents.prevEvents} vs prev` : undefined}
              caption={k ? `Previous period: ${k.totalEvents.prevEvents}` : undefined}
            />
            <KpiCard
              label="Signup & checkout funnels"
              info="Not measurable in this build: registration, e-mail verification and checkout flows do not exist to instrument. See Definitions."
              unavailableReason={data?.definitions.notInstrumented}
            />
          </div>

          {/* ---- Panels: activity trend + funnel ---- */}
          <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SectionCard
              title="Activity trend"
              subtitle="Active devices (first series) and raw event volume (toggle) per UTC day."
              info={<InfoHint content="Daily buckets are UTC days, zero-filled. A trap: active-device counts and event counts are DIFFERENT quantities; use the toggle rather than comparing their heights." />}
            >
              {hasTrend && data ? (
                <DeviceActivityChart dailyActive={data.trends.dailyActive} dailyEvents={data.trends.dailyEvents} />
              ) : (
                <div className="flex h-[240px] items-center justify-center">
                  <EmptyState
                    title={configured ? 'No events in this window' : 'The module activates with real events'}
                    description={configured
                      ? 'No product events were recorded in the selected range.'
                      : 'Open the Monovise app (or log a trade) and real events will land here — nothing is fabricated.'}
                    className="py-0"
                  />
                </div>
              )}
            </SectionCard>

            <SectionCard
              title="Activation funnel"
              subtitle="App opened → first trade logged → first journal entry written."
              info={<InfoHint content="Unique devices per step at their FIRST qualifying event — a device converting at step 2 is never counted twice at step 3. Shares are vs step 1; step-through is vs the previous step." />}
            >
              {data && data.funnel.available && data.funnel.steps.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="text-xs text-gray-500">
                        <th className="pb-2 font-medium">Step</th>
                        <th className="pb-2 text-right font-medium">Devices</th>
                        <th className="pb-2 text-right font-medium">% of opened</th>
                        <th className="pb-2 text-right font-medium">Step-through</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {data.funnel.steps.map(s => (
                        <tr key={s.key}>
                          <td className="py-2 text-gray-900">{s.label}</td>
                          <td className="py-2 text-right tabular-nums text-gray-900">{s.units}</td>
                          <td className="py-2 text-right tabular-nums text-gray-600">{s.shareOfFirst.toFixed(1)}%</td>
                          <td className="py-2 text-right tabular-nums text-gray-600">{s.stepThrough.toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] leading-relaxed text-gray-500">
                    {data.definitions.funnel}
                  </p>
                </div>
              ) : (
                <div className="flex h-[240px] items-center justify-center">
                  <EmptyState
                    title="Funnel not measurable yet"
                    description={configured
                      ? data?.funnel.reason ?? 'Not all steps have events yet — see Definitions.'
                      : 'The funnel activates when real events exist for every step.'}
                    className="py-0"
                  />
                </div>
              )}
            </SectionCard>
          </div>

          {/* ---- Cohort retention ---- */}
          <SectionCard
            title="Cohort retention"
            subtitle="Devices grouped by first-seen week (UTC); share retained exactly 1 / 7 / 14 / 28 days after each cohort's week start."
            info={<InfoHint content={`${data?.definitions.retentionCohorts ?? ''} Each cell shows the retained device count AND the percentage — cohort size and retention rate are kept apart on purpose.`} />}
          >
            {hasCohorts && data ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]" data-testid="admin-cohorts">
                  <thead className="bg-elevated">
                    <tr className="text-xs text-gray-500">
                      <th className="p-3 font-medium">Cohort (week of)</th>
                      <th className="p-3 text-right font-medium">Devices</th>
                      <th className="p-3 text-right font-medium">Day 1</th>
                      <th className="p-3 text-right font-medium">Day 7</th>
                      <th className="p-3 text-right font-medium">Day 14</th>
                      <th className="p-3 text-right font-medium">Day 28</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {data.cohorts.map(row => (
                      <tr key={row.cohortStart}>
                        <td className="p-3 text-gray-900">{row.cohortStart}</td>
                        <td className="p-3 text-right tabular-nums text-gray-700">{row.size}</td>
                        {(['d1', 'd7', 'd14', 'd28'] as const).map(id => {
                          const cell = row.cells[id]
                          return (
                            <td key={id} className="p-3 text-right tabular-nums">
                              {cell && cell.complete === true ? (
                                <span className="text-gray-900">
                                  {cell.retained} <span className="text-gray-500">({cell.pct.toFixed(1)}%)</span>
                                </span>
                              ) : (
                                <span className="text-gray-400" title="Too recent to be fully observed — shown blank, never as 0%">observing</span>
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-[11px] leading-relaxed text-gray-500">
                  Each cell: the retained device count followed by the cohort share. Cells marked "observing" are
                  not time-ripe — a young cohort is never presented as if it had a full chance to return.
                </p>
              </div>
            ) : (
              <EmptyState
                title="No cohorts yet"
                description={configured
                  ? 'Cohorts form as devices return in later calendar weeks.'
                  : 'Cohort retention activates once real events exist.'}
                className="py-8"
              />
            )}
          </SectionCard>

          {/* ---- Feature adoption ---- */}
          <div className="mt-6">
            <SectionCard
              title="Feature adoption"
              subtitle="Unique devices and event volume per tracked feature, with the previous-window comparison."
              info={<InfoHint content={data?.disclaimer ?? 'Observational only.'} />}
            >
              {data && data.adoption.some(a => a.events > 0 || a.previousEvents > 0) ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="text-xs text-gray-500">
                        <th className="pb-2 font-medium">Feature</th>
                        <th className="pb-2 text-right font-medium">Devices</th>
                        <th className="pb-2 text-right font-medium">Events</th>
                        <th className="pb-2 text-right font-medium">Prev devices</th>
                        <th className="pb-2 text-right font-medium">Prev events</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {data.adoption.filter(a => a.events > 0 || a.previousEvents > 0).map(a => (
                        <tr key={a.type}>
                          <td className="py-2 capitalize text-gray-900">{a.label}</td>
                          <td className="py-2 text-right tabular-nums text-gray-900">{a.units}</td>
                          <td className="py-2 text-right tabular-nums text-gray-600">{a.events}</td>
                          <td className="py-2 text-right tabular-nums text-gray-500">{a.previousUnits}</td>
                          <td className="py-2 text-right tabular-nums text-gray-500">{a.previousEvents}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] leading-relaxed text-gray-500">
                    {data.disclaimer}
                  </p>
                </div>
              ) : (
                <EmptyState
                  title="No feature usage recorded"
                  description={configured
                    ? 'No feature events in this window or the previous one.'
                    : 'Feature adoption activates once real events exist.'}
                  className="py-6"
                />
              )}
            </SectionCard>
          </div>

          {/* ---- Definitions (PRD §8: documented in the interface) ---- */}
          {data?.definitions && (
            <div className="mt-6">
              <SectionCard
                title="Definitions"
                subtitle="Metric calculations, qualifying events and windows."
              >
                <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-[13px] sm:grid-cols-2">
                  {Object.entries(data.definitions).map(([term, def]) => (
                    <div key={term}>
                      <dt className="font-medium text-gray-900">{term}</dt>
                      <dd className="text-gray-600">{def}</dd>
                    </div>
                  ))}
                </dl>
              </SectionCard>
            </div>
          )}

          {data?.notes && (
            <p className="mt-3 text-[11px] leading-relaxed text-gray-500">
              {data.notes.join(' ')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

const analyticsLogoutSafe = async (): Promise<void> => {
  try { await adminLogout() } catch { /* signed out paths stay quiet */ }
}

export default AdminAnalytics
