import React, { useMemo, useState } from 'react'
import PageHeader from '../../components/PageHeader'
import SectionCard from '../../components/dashboard/SectionCard'
import InfoHint from '../../components/ui/InfoHint'
import EmptyState from '../../components/ui/EmptyState'
import ErrorState from '../../components/ui/ErrorState'
import Input from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { useToast } from '../../components/ui/Toast'
import { SkeletonCard, SkeletonTable } from '../../components/ui/Skeleton'
import KpiCard from '../../components/admin/KpiCard'
import { useAdminAnnouncements } from '../../hooks/useAdminAnnouncements'
import { adminAnnouncementCreate, adminAnnouncementUpdate, adminAnnouncementSend, is401 } from '../../lib/admin/api'
import { useAdminStore } from '../../store/adminStore'
import { Plus } from 'lucide-react'
import type { AdminAnnouncement } from '../../lib/admin/types'

type ComposeMode = { kind: 'closed' } | { kind: 'compose' } | { kind: 'edit'; id: string } | {
  kind: 'preview'
  title: string
  body: string
  audienceNote: string | null
  id: string | null
}

const annStatusVariant: Record<AdminAnnouncement['status'], 'info' | 'success' | 'default'> = {
  draft: 'info',
  published: 'success',
  cancelled: 'default',
}

const annStatusLabel: Record<AdminAnnouncement['status'], string> = {
  draft: 'Draft',
  published: 'Published',
  cancelled: 'Cancelled',
}

const TITLE_MAX = 120
const BODY_MAX = 2000

const AdminAnnouncements: React.FC = () => {
  const setAuth = useAdminStore(s => s.setAuth)
  const { status, data, error, retry } = useAdminAnnouncements()
  const toast = useToast()

  const [compose, setCompose] = useState<ComposeMode>({ kind: 'closed' })
  const [titleDraft, setTitleDraft] = useState('')
  const [bodyDraft, setBodyDraft] = useState('')
  const [audienceDraft, setAudienceDraft] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [sendConfirmed, setSendConfirmed] = useState(false)

  const announcements = useMemo(() => data?.announcements ?? [], [data])
  const configured = data?.configured === true

  const startCompose = (): void => {
    setTitleDraft('')
    setBodyDraft('')
    setAudienceDraft('')
    setCompose({ kind: 'compose' })
  }

  const startEdit = (a: AdminAnnouncement): void => {
    setTitleDraft(a.title)
    setBodyDraft(a.body)
    setAudienceDraft(a.audienceNote ?? '')
    setCompose({ kind: 'edit', id: a.id })
  }

  const runAction = async (key: string, action: () => Promise<AdminAnnouncement>, doneMsg: string): Promise<void> => {
    setBusy(key)
    try {
      await action()
      toast.addToast({ variant: 'success', title: doneMsg, description: 'Recorded in the audited event log.' })
      setCompose({ kind: 'closed' })
      setTitleDraft('')
      setBodyDraft('')
      setAudienceDraft('')
    } catch (e) {
      if (is401(e)) {
        setAuth('signedout')
        return
      }
      toast.addToast({
        variant: 'error',
        title: 'Action failed',
        description: e instanceof Error ? e.message : 'Unexpected error.',
      })
    } finally {
      setBusy(null)
    }
  }

  const canSaveCompose = titleDraft.trim().length > 0 && bodyDraft.trim().length > 0

  return (
    <div data-testid="admin-announcements">
      <PageHeader
        title="Notification Composer"
        subtitle="In-app announcements: drafts, preview, confirmed send and served metrics"
      />

      {error ? (
        <ErrorState title="Could not load announcements" description={error} onRetry={retry} />
      ) : status === 'loading' && !data ? (
        <div role="status" aria-label="Loading announcements">
          <SkeletonCard />
          <div className="mt-4">
            <SkeletonTable rows={3} cols={5} />
          </div>
        </div>
      ) : (
        <div>
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-baseline">
            <p className="max-w-3xl text-sm text-gray-600 leading-relaxed">
              Messages are delivered inside the Monovies app only, on the public <code className="text-[12px]">GET /api/announcements</code> feed.
              There is no email or push delivery, no scheduling, and no audience targeting — the audit log and the served counter are the honest ground truth (see Admin&nbsp;Panel&nbsp;§9).
            </p>
            <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={startCompose} className="flex-none sm:ml-auto">
              New announcement
            </Button>
          </div>

          {!configured && (
            <section aria-label="Announcements source status" className="mb-6">
              <div className="rounded-lg border border-gray-200 bg-panel p-4 sm:p-5">
                <h3 className="text-[15px] font-semibold text-gray-900">
                  {data?.configError ? 'The announcements store could not be read' : 'No announcements have been written yet'}
                </h3>
                <p className="mt-1.5 text-sm text-gray-600">
                  {data?.configError ??
                    'The module is a genuine zero until something is composed here. The persistence layer is ready at server-data/announcements/store.json and is intentionally not seeded — nothing is invented.'}
                </p>
              </div>
            </section>
          )}

          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Announcement states</h3>
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(['draft', 'published', 'cancelled'] as const).map(s => (
              <KpiCard
                key={s}
                label={annStatusLabel[s]}
                info={
                  s === 'draft'
                    ? 'Drafts are mutable and can be edited freely. Publishing is a one-way action that requires explicit confirmation.'
                    : s === 'published'
                      ? 'Published messages are live on the in-app feed and can never be edited or unpublished again.'
                      : 'Cancelled drafts were deliberately withdrawn and can never be published.'
                }
                value={data ? String(data.counts[s] ?? 0) : undefined}
              />
            ))}
          </div>

          <SectionCard
            title="Announcements"
            subtitle={
              configured
                ? `${announcements.length} record${announcements.length === 1 ? '' : 's'} · drafts are editable, published are permanent`
                : 'No announcements store is configured yet.'
            }
            info={
              <InfoHint content="Every announcement in the server-side store, newest first. 'Served' counts anonymous feed fetches of the in-app channel — it is never labelled as delivered because the app cannot confirm individual reads." />
            }
          >
            {configured && announcements.length > 0 ? (
              <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-elevated">
                    <tr className="text-xs text-gray-500">
                      <th className="p-3 font-medium">Title</th>
                      <th className="p-3 font-medium">Status</th>
                      <th className="p-3 font-medium">Created</th>
                      <th className="p-3 font-medium">Published</th>
                      <th className="p-3 font-medium">Served</th>
                      <th className="p-3 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {announcements.map(a => (
                      <tr key={a.id} data-testid={`announcement-row-${a.id}`}>
                        <td className="p-3">
                          <span className="block max-w-[280px] truncate text-gray-900">{a.title}</span>
                          <span className="block max-w-[280px] truncate text-[11px] text-gray-500">{a.body}</span>
                        </td>
                        <td className="p-3">
                          <Badge variant={annStatusVariant[a.status]} size="xs" dot>{annStatusLabel[a.status]}</Badge>
                          {a.audienceNote !== null && (
                            <span className="mt-1 block max-w-[140px] truncate text-[11px] text-gray-500" title={a.audienceNote}>
                              {a.audienceNote}
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-gray-500">{a.createdAt.slice(0, 10)}</td>
                        <td className="p-3 text-gray-500">{a.publishedAt ? a.publishedAt.slice(0, 10) : '—'}</td>
                        <td className="p-3 text-gray-700">
                          {a.publishedAt ? (
                            <span title={a.lastServedAt ? `last served ${a.lastServedAt}` : 'never served'}>
                              {a.servedCount.toLocaleString()}
                              {a.lastServedAt !== null && (
                                <span className="ml-1 text-[11px] text-gray-500">({a.lastServedAt.slice(0, 10)})</span>
                              )}
                            </span>
                          ) : (
                            <span className="text-gray-400">Not served yet</span>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="flex gap-1.5">
                            {a.status === 'draft' && (
                              <>
                                <Button variant="default" size="xs" onClick={() => startEdit(a)}>Edit</Button>
                                <Button
                                  variant="primary"
                                  size="xs"
                                  onClick={() => setCompose({ kind: 'preview', id: a.id, title: a.title, body: a.body, audienceNote: a.audienceNote })}
                                >
                                  Preview
                                </Button>
                              </>
                            )}
                            {a.status !== 'draft' && (
                              <span className="text-gray-400 text-xs italic">{a.status === 'published' ? 'Final — read-only' : 'Withdrawn'}</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title={configured ? 'Nothing composed yet' : 'Not configured'}
                description={
                  configured
                    ? 'No announcement has been created so far. This is an honest empty module: compose a draft to see it here, then preview and explicitly confirm before publishing.'
                    : data?.configError
                      ? data.configError
                      : 'The announcements store has not been created yet. See ADMIN_PANEL.md §9 for the schema.'
                }
                className="py-8"
              />
            )}
          </SectionCard>

          <div className="mt-4 rounded-lg border border-gray-200 bg-panel p-4 text-xs text-gray-500">
            <span className="font-medium text-gray-700">Dirty-usage note:</span> {data?.notes[0] ?? 'Publishing is exactly-once: a published announcement can never be edited, unpublished, or re-sent (409 ALREADY_PUBLISHED on any retry). Cancelled drafts can never be published. There is no email or push delivery and no scheduling — the in-app feed is the only channel, and the "served" counter is the only usage metric.'}
          </div>
        </div>
      )}

      <Modal
        isOpen={compose.kind === 'compose' || compose.kind === 'edit'}
        onClose={() => setCompose({ kind: 'closed' })}
        title={compose.kind === 'edit' ? 'Edit draft' : 'New announcement draft'}
        description="Drafts are mutable until you preview and explicitly confirm publication."
        size="lg"
      >
        <div className="flex flex-col gap-4">
          <div>
            <label htmlFor="ann-title" className="mb-1 block text-xs text-gray-500">Title (required, {TITLE_MAX} max)</label>
            <Input
              id="ann-title"
              type="text"
              maxLength={TITLE_MAX}
              placeholder="What changed and why it matters"
              value={titleDraft}
              onChange={e => setTitleDraft(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-gray-400">{titleDraft.length}/{TITLE_MAX}</p>
          </div>
          <div>
            <label htmlFor="ann-body" className="mb-1 block text-xs text-gray-500">Body (required, {BODY_MAX} max)</label>
            <textarea
              id="ann-body"
              maxLength={BODY_MAX}
              rows={6}
              placeholder="Plain text — rendered as-is in the in-app feed"
              value={bodyDraft}
              onChange={e => setBodyDraft(e.target.value)}
              className="w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
            <p className="mt-1 text-[11px] text-gray-400">{bodyDraft.length}/{BODY_MAX}</p>
          </div>
          <div>
            <label htmlFor="ann-audience" className="mb-1 block text-xs text-gray-500">Audience note (optional, free text)</label>
            <Input
              id="ann-audience"
              type="text"
              maxLength={120}
              placeholder="e.g. 'Everyone on the free plan reading trade sync'"
              value={audienceDraft}
              onChange={e => setAudienceDraft(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="default" onClick={() => setCompose({ kind: 'closed' })} disabled={busy !== null}>Cancel</Button>
            <Button
              variant="primary"
              disabled={busy !== null || !canSaveCompose}
              onClick={() =>
                runAction('save', () => {
                  const payload = {
                    title: titleDraft.trim(),
                    body: bodyDraft.trim(),
                    audienceNote: audienceDraft.trim() === '' ? null : audienceDraft.trim(),
                  }
                  if (compose.kind === 'edit' && compose.id) return adminAnnouncementUpdate({ id: compose.id, ...payload })
                  return adminAnnouncementCreate(payload)
                }, compose.kind === 'edit' ? 'Draft updated' : 'Draft created')
              }
            >
              {compose.kind === 'edit' ? 'Save draft' : 'Create draft'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={compose.kind === 'preview'}
        onClose={() => setCompose({ kind: 'closed' })}
        title="Preview & send"
        description="Publishing is permanent: a published announcement can never be edited or unpublished."
        size="lg"
      >
        {compose.kind === 'preview' && (
          <div className="flex flex-col gap-4">
            <div className="rounded-lg border border-gray-200 bg-elevated p-4">
              <h3 className="text-[15px] font-semibold text-gray-900">{compose.title}</h3>
              {compose.audienceNote !== null && <p className="text-xs text-gray-500">{compose.audienceNote}</p>}
              <div className="mt-2 whitespace-pre-wrap text-sm text-gray-800">{compose.body}</div>
            </div>
            <p className="text-xs text-gray-500">
              This publishes to the in-app feed only (no email, no push, no scheduling). The action is audited with
              server-side authorization and re-validation; retrying a published send refails with 409 ALREADY_PUBLISHED.
            </p>
            <label className="flex items-start gap-2 text-sm text-gray-800">
              <input
                id="ann-send-confirm"
                type="checkbox"
                checked={sendConfirmed}
                onChange={e => setSendConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
              />
              <span>I confirm: publish this exact text to the in-app announcement feed. This cannot be undone.</span>
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="default" onClick={() => { setCompose({ kind: 'closed' }); setSendConfirmed(false) }} disabled={busy !== null}>
                Go back
              </Button>
              <Button
                variant="primary"
                disabled={busy !== null || !sendConfirmed}
                onClick={() =>
                  compose.id &&
                  runAction('send', () => adminAnnouncementSend({ id: compose.id as string, confirmed: true }), 'Announcement published').then(
                    () => setSendConfirmed(false),
                  )
                }
              >
                Publish
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

export default AdminAnnouncements
