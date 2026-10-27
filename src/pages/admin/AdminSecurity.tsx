import React, { useEffect, useMemo, useState } from 'react'
import PageHeader from '../../components/PageHeader'
import SectionCard from '../../components/dashboard/SectionCard'
import InfoHint from '../../components/ui/InfoHint'
import EmptyState from '../../components/ui/EmptyState'
import ErrorState from '../../components/ui/ErrorState'
import Input from '../../components/ui/Input'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import DarkSelect from '../../components/ui/DarkSelect'
import { SkeletonCard, SkeletonTable } from '../../components/ui/Skeleton'
import KpiCard from '../../components/admin/KpiCard'
import AdminDateBar, { AdminCustomRangeModal } from '../../components/admin/AdminDateBar'
import { resolveAdminRange } from '../../lib/admin/range'
import { fetchAdminAudit, fetchAdminHealth, AdminApiError } from '../../lib/admin/api'
import { useAdminStore } from '../../store/adminStore'
import type { AdminAuditData, AdminAuditEvent, AdminHealthData } from '../../lib/admin/types'

const errorMeta: { key: keyof AdminHealthData['errors']; label: string; info: string }[] = [
  { key: 'aiExtract', label: 'AI extract errors', info: 'ai_extract:error events in the last 7 days — the AI extraction feature failing.' },
  { key: 'aiVerify', label: 'AI verify errors', info: 'ai_verify:error events in the last 7 days — the premium AI-verification feature failing.' },
  { key: 'adminLoginFailures', label: 'Failed admin logins', info: 'admin_login:failure events in the last 7 days.' },
  { key: 'adminDenied', label: 'Auth rejections', info: 'admin_denied events (bad or missing session credentials) in the last 7 days.' },
  { key: 'ingestRejected', label: 'Rejected telemetry', info: 'ingest_rejected events — product-event payloads that failed server validation in the last 7 days.' },
  { key: 'intakeRejected', label: 'Rejected intake', info: 'intake_rejected events — support-intake payloads that failed rate limiting or validation in the last 7 days.' },
]

const fmtTime = (ts: string): string => ts.replace('T', ' ').slice(0, 19)

const outcomeVariant = (outcome?: string): 'success' | 'warning' | 'danger' | 'default' =>
  outcome === 'success' ? 'success' : outcome === 'failure' || outcome === 'rejected' ? 'warning' : outcome === 'error' ? 'danger' : 'default'

const AdminSecurity: React.FC = () => {
  const filters = useAdminStore(s => s.filters)
  const setAuth = useAdminStore(s => s.setAuth)

  const [customOpen, setCustomOpen] = useState(false)
  const [customTouched, setCustomTouched] = useState(filters.preset !== 'custom')
  useEffect(() => {
    if (filters.preset === 'custom' && !customTouched) setCustomOpen(true)
  }, [filters.preset, customTouched])

  const range = useMemo(
    () =>
      resolveAdminRange(
        filters.preset,
        filters.preset === 'custom' ? { from: filters.customFrom, to: filters.customTo } : null,
      ),
    [filters.preset, filters.customFrom, filters.customTo],
  )

  const [health, setHealth] = useState<AdminHealthData | null>(null)
  const [healthBusy, setHealthBusy] = useState(true)
  const [healthError, setHealthError] = useState<string | null>(null)

  const [audit, setAudit] = useState<AdminAuditData | null>(null)
  const [auditBusy, setAuditBusy] = useState(true)
  const [auditError, setAuditError] = useState<string | null>(null)
  const [auditRetry, setAuditRetry] = useState(0)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')

  useEffect(() => {
    let cancelled = false
    setHealthBusy(true)
    setHealthError(null)
    fetchAdminHealth()
      .then(d => { if (!cancelled) { setHealth(d); setHealthError(null) } })
      .catch((e: unknown) => {
        if (cancelled) return
        if (e instanceof AdminApiError && e.status === 401) { setAuth('signedout'); return }
        setHealthError(e instanceof AdminApiError ? e.message : 'Could not load system health.')
      })
      .finally(() => { if (!cancelled) setHealthBusy(false) })
    return () => { cancelled = true }
  }, [])

  const refreshHealth = async (): Promise<void> => {
    setHealthBusy(true)
    setHealthError(null)
    try {
      const d = await fetchAdminHealth()
      setHealth(d)
    } catch (e) {
      if (e instanceof AdminApiError && e.status === 401) { setAuth('signedout'); return }
      setHealthError(e instanceof Error ? e.message : 'Could not load system health.')
    } finally {
      setHealthBusy(false)
    }
  }

  useEffect(() => {
    if (!range.ok || !range.range) return
    let cancelled = false
    setAuditBusy(true)
    setAuditError(null)
    fetchAdminAudit({ fromMs: range.range.fromMs, toMs: range.range.toMs, prevFromMs: range.range.prevFromMs, prevToMs: range.range.prevToMs, spanDays: range.range.spanDays, label: range.range.label })
      .then(d => { if (!cancelled) { setAudit(d); setAuditError(null) } })
      .catch((e: unknown) => {
        if (cancelled) return
        if (e instanceof AdminApiError && e.status === 401) { setAuth('signedout'); return }
        setAuditError(e instanceof AdminApiError ? e.message : 'Could not load the audit log.')
      })
      .finally(() => { if (!cancelled) setAuditBusy(false) })
    return () => { cancelled = true }
  }, [range, auditRetry, setAuth])

  const eventTypes = useMemo(() => {
    if (!audit) return [] as { value: string; label: string }[]
    const types = Array.from(new Set(audit.events.map(e => e.type))).sort()
    return types.map(t => ({ value: t, label: t }))
  }, [audit])

  const filteredEvents = useMemo<AdminAuditEvent[]>(() => {
    if (!audit) return []
    const q = search.trim().toLowerCase()
    return audit.events.filter(e => {
      if (typeFilter !== 'all' && e.type !== typeFilter) return false
      if (!q) return true
      return [e.type, e.outcome, e.refId, e.note, e.reqId].some(f => (f ?? '').toLowerCase().includes(q))
    })
  }, [audit, search, typeFilter])

  return (
    <div data-testid="admin-security">
      <PageHeader
        title="Security & Audit Logs"
        subtitle="Append-only server event log and system health — reviewed, never edited"
      />

      <SectionCard
        title="System health"
        subtitle={health ? `Snapshot from ${fmtTime(health.generatedAt)} UTC · ${health.windowDays}-day error window` : undefined}
        info={<InfoHint content="Operational truth read from the server: error counts from the append-only event log, integration states as the server genuinely sees them. A flat 'unreachable' panel is always labelled rather than papered over." />}
      >
        {healthError ? (
          <ErrorState title="Health check failed" description={healthError} onRetry={() => { void refreshHealth() }} />
        ) : healthBusy && !health ? (
          <div role="status" aria-label="Loading system health">
            <SkeletonCard />
          </div>
        ) : health ? (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
              {errorMeta.map(m => (
                <KpiCard key={m.key} label={m.label} info={m.info} value={String(health.errors[m.key])} />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard label="AI successes (7d)" info="ai_extract:success + ai_verify:success events in the last 7 days." value={String(health.aiSuccesses)} />
              <KpiCard
                label="Server uptime"
                info="Time since the most recent server_start event. This software is genuinely restarted often, so uptime is what the log says — nothing more."
                value={health.uptime.ms === null ? 'Unknown' : `${Math.floor(health.uptime.ms / 3600000)}h ${Math.floor((health.uptime.ms % 3600000) / 60000)}m`}
              />
              <KpiCard
                label="Billing loader"
                info="Whether the billing store loader is healthy (ok / unparseable / not configured right now)."
                value={health.integrations.billing.ok === null ? 'Not configured' : health.integrations.billing.ok ? 'OK' : 'Error'}
              />
              <KpiCard label="Announcements feed" info="State of the in-app announcements feed processor." value={health.integrations.announcementsFeed} />
            </div>
            {(health.unavailable.length > 0 || health.integrations.billing.ok === false) && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-yellow-500/30 bg-yellow-50 p-3 text-sm text-yellow-600" role="alert">
                <Badge variant="warning" size="xs" dot>Attention</Badge>
                <span>
                  {health.unavailable.length > 0 && (
                    <>Subsystems not observable in this build: <strong>{health.unavailable.join(', ')}</strong>. </>
                  )}
                  {health.integrations.billing.ok === false && <>Billing loader error: {health.integrations.billing.note}.</>}
                </span>
              </div>
            )}
            <div className="flex justify-end">
              <Button variant="default" size="sm" disabled={healthBusy} onClick={() => { void refreshHealth() }}>
                {healthBusy ? 'Refreshing…' : 'Refresh health'}
              </Button>
            </div>
          </div>
        ) : null}
      </SectionCard>

      <div className="mt-6">
        <SectionCard
          title="Auditable events"
          subtitle={audit ? `${audit.total} events in range · showing ${filteredEvents.length} · ${audit.actor} on the server side` : undefined}
          info={<InfoHint content="The append-only server event log, filtered by UTC range. Fields are timestamps, event types, outcomes and short integration notes only — never content or credentials. Exports and reads are themselves audited." />}
        >
          <AdminDateBar range={range.ok ? range.range : null} onCustomClick={() => setCustomOpen(true)} customDialogOpen={customOpen} />
          {range.ok ? (
            auditError ? (
              <ErrorState title="Could not load the audit log" description={auditError} onRetry={() => setAuditRetry(i => i + 1)} />
            ) : auditBusy && !audit ? (
              <div role="status" aria-label="Loading audit events">
                <SkeletonTable rows={6} cols={5} />
              </div>
            ) : audit ? (
              <div className="flex flex-col">
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <Input
                    id="admin-audit-search"
                    type="search"
                    placeholder="Search type, outcome, ref id…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="sm:w-64 flex-none"
                  />
                  <DarkSelect
                    inline
                    aria-label="Filter by event type"
                    value={typeFilter}
                    onChange={setTypeFilter}
                    options={[{ value: 'all', label: 'All event types' }, ...eventTypes]}
                  />
                </div>
                {filteredEvents.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-gray-200">
                    <table className="w-full text-left text-[13px]">
                      <thead className="bg-elevated">
                        <tr className="text-xs text-gray-500">
                          <th className="p-3 font-medium">Time (UTC)</th>
                          <th className="p-3 font-medium">Event</th>
                          <th className="p-3 font-medium">Outcome</th>
                          <th className="p-3 font-medium">Reference</th>
                          <th className="p-3 font-medium">Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredEvents.map(e => (
                          <tr key={`${e.ts}-${e.type}-${e.reqId ?? ''}-${Math.random()}`} data-testid="audit-row">
                            <td className="p-3 text-gray-500 whitespace-nowrap">{fmtTime(e.ts)}</td>
                            <td className="p-3 text-gray-900" data-testid="audit-event-type">{e.type}</td>
                            <td className="p-3">
                              {e.outcome ? <Badge variant={outcomeVariant(e.outcome)} size="xs">{e.outcome}</Badge> : <span className="text-gray-400">—</span>}
                            </td>
                            <td className="p-3 max-w-[220px] truncate text-gray-600" title={e.refId}>{e.refId ?? '—'}</td>
                            <td className="p-3 max-w-[320px] truncate text-gray-600" title={e.note}>{e.note ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyState
                    title="No events match"
                    description="No audited events match the current range, search and type filter. The event log only records what actually happened — an empty window is an honest result, not a failure."
                    className="py-8"
                  />
                )}
                <div className="mt-4 rounded-lg border border-gray-200 bg-panel p-4 text-xs text-gray-500">
                  <span className="font-medium text-gray-700">Append-only:</span> {audit.appendOnlyNote} Events are written by the server as
                  actions happen; nothing in this panel can edit, delete, or rewrite them ({audit.total} events in range, capped to the last 500 shown).
                </div>
              </div>
            ) : null
          ) : (
            <p className="text-sm text-red-500">{range.error}</p>
          )}
        </SectionCard>
      </div>

      <AdminCustomRangeModal isOpen={customOpen} onClose={() => { setCustomOpen(false); setCustomTouched(true) }} />
    </div>
  )
}

export default AdminSecurity
