import React, { useEffect, useMemo, useState } from 'react'
import PageHeader from '../../components/PageHeader'
import SectionCard from '../../components/dashboard/SectionCard'
import InfoHint from '../../components/ui/InfoHint'
import EmptyState from '../../components/ui/EmptyState'
import ErrorState from '../../components/ui/ErrorState'
import Input from '../../components/ui/Input'
import DarkSelect from '../../components/ui/DarkSelect'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { useToast } from '../../components/ui/Toast'
import { SkeletonCard, SkeletonTable } from '../../components/ui/Skeleton'
import KpiCard from '../../components/admin/KpiCard'
import { useAdminSupport } from '../../hooks/useAdminSupport'
import { adminSupportUpdate, is401 } from '../../lib/admin/api'
import { useAdminStore } from '../../store/adminStore'
import type { AdminSupportTicket, SupportStatus } from '../../lib/admin/types'

const categoryLabel = (c: AdminSupportTicket['category']): string =>
  c === 'support_request' ? 'Support request' : c === 'bug' ? 'Bug report' : 'Feedback'

const statusLabel: Record<SupportStatus, string> = {
  new: 'New',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
}

const statusVariant: Record<SupportStatus, 'info' | 'warning' | 'success' | 'default'> = {
  new: 'info',
  in_progress: 'warning',
  resolved: 'success',
  closed: 'default',
}

const statusPill = (s: SupportStatus): React.ReactNode => (
  <Badge variant={statusVariant[s]} size="xs" dot>{statusLabel[s]}</Badge>
)

const priorityBadge = (p: AdminSupportTicket['priority']): React.ReactNode => (
  <Badge variant={p === 'high' ? 'danger' : p === 'medium' ? 'warning' : 'default'} size="xs">
    {p.charAt(0).toUpperCase() + p.slice(1)}
  </Badge>
)

/**
 * Support & Feedback (PRD Phase 5 §2). Records come from the server-side
 * store (operator/integration-provided, or the rate-limited intake API).
 * Nothing is invented: an empty store is an honest, documented empty module.
 * All mutations re-authorize server-side and are audited there — this UI is
 * just the operator's hand on real records.
 */
const AdminSupport: React.FC = () => {
  const setAuth = useAdminStore(s => s.setAuth)
  const { status, data, error, retry } = useAdminSupport()
  const toast = useToast()

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<'all' | SupportStatus>('all')
  const [savingField, setSavingField] = useState<string | null>(null)

  const [openId, setOpenId] = useState<string | null>(null)
  const [statusDraft, setStatusDraft] = useState<SupportStatus>('new')
  const [assigneeDraft, setAssigneeDraft] = useState('')
  const [noteDraft, setNoteDraft] = useState('')

  const tickets = useMemo(() => data?.tickets ?? [], [data])
  const configured = data?.configured === true
  const open = useMemo(
    () => tickets.find(t => t.id === openId) ?? null,
    [tickets, openId],
  )

  useEffect(() => {
    if (open) {
      setStatusDraft(open.status)
      setAssigneeDraft(open.assignee ?? '')
      setNoteDraft('')
    }
  }, [open])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tickets.filter(t => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false
      if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (q) {
        const hay = [t.subject, t.userLabel, t.accountId, t.id, t.assignee ?? ''].join(' ').toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [tickets, search, categoryFilter, priorityFilter, statusFilter])

  const applyChange = async (
    payload: { id: string; status?: SupportStatus; assignee?: string | null; internalNote?: string },
  ): Promise<void> => {
    if (!open) return
    setSavingField('drawer')
    try {
      const { ticket } = await adminSupportUpdate(payload)
      setStatusDraft(ticket.status)
      setAssigneeDraft(ticket.assignee ?? '')
      setNoteDraft('')
      toast.addToast({
        variant: 'success',
        title: 'Ticket updated',
        description: 'The change is audited in the server event log.',
      })
    } catch (e) {
      if (is401(e)) {
        setAuth('signedout')
        return
      }
      toast.addToast({
        variant: 'error',
        title: 'Update failed',
        description: e instanceof Error ? e.message : 'Unexpected error.',
      })
    } finally {
      setSavingField(null)
    }
  }

  return (
    <div data-testid="admin-support">
      <PageHeader
        title="Support & Feedback"
        subtitle="Tickets, bugs and feature requests from the server-side records"
      />

      {error ? (
        <ErrorState title="Could not load support records" description={error} onRetry={retry} />
      ) : status === 'loading' && !data ? (
        <div role="status" aria-label="Loading support records">
          <SkeletonCard />
          <div className="mt-4">
            <SkeletonTable rows={4} cols={5} />
          </div>
        </div>
      ) : (
        <div>
          {!configured && (
            <section aria-label="Support source status" className="mb-6">
              <div className="rounded-lg border border-gray-200 bg-panel p-4 sm:p-5">
                <h3 className="text-[15px] font-semibold text-gray-900">
                  {data?.configError ? 'The support store could not be read' : 'No support records exist yet'}
                </h3>
                <p className="mt-1.5 text-sm text-gray-600">
                  {data?.configError ??
                    'Nothing collects feedback in the app yet, so there are no records to display. The persistence layer is ready: records arrive in server-data/support/tickets.json (operator/integration-provided) or through the rate-limited POST /api/support/intake endpoint (documented in ADMIN_PANEL.md §9).'}
                </p>
                <p className="mt-2 text-xs text-gray-500">No submissions are ever fabricated to populate this module.</p>
              </div>
            </section>
          )}

          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Case states</h3>
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {(['new', 'in_progress', 'resolved', 'closed'] as SupportStatus[]).map(s => (
              <KpiCard
                key={s}
                label={statusLabel[s]}
                info={`Tickets currently in ${statusLabel[s].toLowerCase()} state. Closed cases stay searchable; state transitions are validated server-side and audited.`}
                value={data ? String(data.counts[s] ?? 0) : undefined}
              />
            ))}
          </div>

          <SectionCard
            title="Support records"
            subtitle={
              configured
                ? `${tickets.length} record${tickets.length === 1 ? '' : 's'} · ${filtered.length} shown · click a row for details`
                : 'No support source is configured yet.'
            }
            info={
              <InfoHint content="Every record the support store carries. Search and filters are client-side over the server-validated list; status updates re-validate on the server and are audited." />
            }
          >
            {configured && tickets.length > 0 ? (
              <div className="flex flex-col">
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <Input
                    id="admin-support-search"
                    type="search"
                    placeholder="Search subject, user or id…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="sm:w-64 flex-none"
                  />
                  <DarkSelect
                    inline
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={setCategoryFilter}
                    options={[
                      { value: 'all', label: 'All categories' },
                      { value: 'feedback', label: 'Feedback' },
                      { value: 'bug', label: 'Bug reports' },
                      { value: 'support_request', label: 'Support requests' },
                    ]}
                  />
                  <DarkSelect
                    inline
                    aria-label="Filter by priority"
                    value={priorityFilter}
                    onChange={setPriorityFilter}
                    options={[
                      { value: 'all', label: 'All priorities' },
                      { value: 'high', label: 'High' },
                      { value: 'medium', label: 'Medium' },
                      { value: 'low', label: 'Low' },
                    ]}
                  />
                  <DarkSelect
                    inline
                    aria-label="Filter by status"
                    value={statusFilter}
                    onChange={v => setStatusFilter(v as 'all' | SupportStatus)}
                    options={[
                      { value: 'all', label: 'All statuses' },
                      { value: 'new', label: 'New' },
                      { value: 'in_progress', label: 'In progress' },
                      { value: 'resolved', label: 'Resolved' },
                      { value: 'closed', label: 'Closed' },
                    ]}
                  />
                </div>

                <div className="overflow-x-auto rounded-lg border border-gray-200">
                  <table className="w-full text-left text-[13px]">
                    <thead className="bg-elevated">
                      <tr className="text-xs text-gray-500">
                        <th className="p-3 font-medium">Subject</th>
                        <th className="p-3 font-medium">Category</th>
                        <th className="p-3 font-medium">Priority</th>
                        <th className="p-3 font-medium">Status</th>
                        <th className="p-3 font-medium">User</th>
                        <th className="p-3 font-medium">Assignee</th>
                        <th className="p-3 font-medium">Submitted</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {filtered.map(t => (
                        <tr
                          key={t.id}
                          onClick={() => setOpenId(t.id)}
                          className="cursor-pointer transition-colors hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500"
                          tabIndex={0}
                          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenId(t.id) } }}
                          aria-label={`Support record ${t.subject}`}
                        >
                          <td className="p-3">
                            <span className="block max-w-[320px] truncate text-gray-900">{t.subject}</span>
                            <span className="block text-[11px] text-gray-500">{t.id}</span>
                          </td>
                          <td className="p-3 text-gray-700">{categoryLabel(t.category)}</td>
                          <td className="p-3">{priorityBadge(t.priority)}</td>
                          <td className="p-3">{statusPill(t.status)}</td>
                          <td className="p-3 text-gray-600">{t.userLabel ?? t.accountId ?? '—'}</td>
                          <td className="p-3 text-gray-600">{t.assignee ?? '—'}</td>
                          <td className="p-3 text-gray-500">{t.createdAt.slice(0, 10)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {filtered.length === 0 && (
                  <EmptyState
                    title="No records match"
                    description="No support records match the current search and filters. Clear the search term or pick a different status to widen the view."
                    className="mt-2"
                  />
                )}
              </div>
            ) : (
              <EmptyState
                title={configured ? 'Nothing to display yet' : 'Not configured'}
                description={
                  configured
                    ? 'The support store exists but contains no records. Nothing in the app collects feedback yet, so this is an honest empty module — records will appear here as soon as real submissions exist in the server-side store.'
                    : data?.configError
                      ? data.configError
                      : 'The support module is idle until records exist. See ADMIN_PANEL.md §9 for the intake API and store schema.'
                }
                className="py-8"
              />
            )}
          </SectionCard>
        </div>
      )}

      <Modal
        isOpen={open !== null}
        onClose={() => setOpenId(null)}
        title={open ? 'Support record' : ''}
        description={open ? open.subject : undefined}
        size="lg"
      >
        {open && (
          <div className="flex flex-col gap-5">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
              <div className="col-span-2 sm:col-span-1">
                <dt className="text-xs text-gray-500">Status</dt>
                <dd className="mt-0.5">{statusPill(open.status)}</dd>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <dt className="text-xs text-gray-500">Priority</dt>
                <dd className="mt-0.5">{priorityBadge(open.priority)}</dd>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <dt className="text-xs text-gray-500">Category</dt>
                <dd className="mt-0.5 text-gray-800">{categoryLabel(open.category)}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">Created</dt>
                <dd className="mt-0.5 text-gray-800">{open.createdAt.slice(0, 10)}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">Last updated</dt>
                <dd className="mt-0.5 text-gray-800">{open.updatedAt.slice(0, 10)}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">Submitted by</dt>
                <dd className="mt-0.5 text-gray-800">
                  {open.userLabel ?? '—'}
                  {open.accountId && <span className="block text-[11px] text-gray-500">{open.accountId}</span>}
                </dd>
              </div>
            </dl>

            {open.body !== null && (
              <div>
                <h4 className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">Message</h4>
                <div className="whitespace-pre-wrap rounded-lg bg-elevated p-3 text-sm text-gray-800">{open.body}</div>
              </div>
            )}

            <div className="rounded-lg border border-gray-200 p-4">
              <h4 className="text-[15px] font-semibold text-gray-900">Case management</h4>
              <p className="mt-0.5 text-xs text-gray-500">
                Changes re-validate server-side and are audited in the event log.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="admin-support-status" className="mb-1 block text-xs text-gray-500">
                    Status
                  </label>
                  <DarkSelect
                    aria-label="Ticket status"
                    value={statusDraft}
                    onChange={v => setStatusDraft(v as SupportStatus)}
                    options={(Object.keys(statusLabel) as SupportStatus[]).map(s => ({ value: s, label: statusLabel[s] }))}
                  />
                </div>
                <div>
                  <label htmlFor="admin-support-assignee" className="mb-1 block text-xs text-gray-500">
                    Assignee (optional)
                  </label>
                  <Input
                    id="admin-support-assignee"
                    type="text"
                    placeholder="operator name"
                    value={assigneeDraft}
                    onChange={e => setAssigneeDraft(e.target.value)}
                  />
                </div>
              </div>
              <div className="mt-3">
                <label htmlFor="admin-support-note" className="mb-1 block text-xs text-gray-500">
                  Add internal note (optional)
                </label>
                <Input
                  id="admin-support-note"
                  type="text"
                  placeholder="visible to operators only"
                  value={noteDraft}
                  onChange={e => setNoteDraft(e.target.value)}
                />
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <Button
                  variant="default"
                  disabled={savingField === 'drawer' || statusDraft === open.status}
                  onClick={() =>
                    applyChange({
                      id: open.id,
                      status: statusDraft,
                    })
                  }
                >
                  Update status
                </Button>
                <Button
                  variant="default"
                  disabled={savingField === 'drawer'}
                  onClick={() => {
                    const trimmed = assigneeDraft.trim()
                    if (trimmed === (open.assignee ?? '')) {
                      toast.addToast({ variant: 'info', title: 'No change', description: 'Assignee is unchanged.' })
                      return
                    }
                    void applyChange({ id: open.id, assignee: trimmed === '' ? null : trimmed })
                  }}
                >
                  Save assignee
                </Button>
                <Button
                  variant="default"
                  disabled={savingField === 'drawer' || noteDraft.trim() === ''}
                  onClick={() =>
                    applyChange({ id: open.id, internalNote: noteDraft.trim() })
                  }
                >
                  Append note
                </Button>
              </div>
            </div>

            <div>
              <h4 className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">
                Internal notes ({open.internalNotes.length})
              </h4>
              {open.internalNotes.length > 0 ? (
                <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                  {open.internalNotes.map((n, i) => (
                    <li key={i} className="p-3 text-sm">
                      <span className="text-gray-800">{n.note}</span>
                      <span className="block text-[11px] text-gray-500">
                        {n.author} · {n.ts.slice(0, 16).replace('T', ' ')}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg bg-elevated p-3 text-sm text-gray-600">No internal notes on this record.</p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

export default AdminSupport
