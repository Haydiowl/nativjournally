import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import DarkSelect from '../ui/DarkSelect'
import EmptyState from '../ui/EmptyState'
import Modal from '../ui/Modal'
import { useToast } from '../ui/Toast'
import { useApp } from '../../context/AppContext'
import { generateWeeklyReview, mondayOf } from '../../lib/edge/weekly'
import type { WeeklyReview as WeeklyReviewT } from '../../data/experiments'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

/**
 * Weekly Review section (My Edge → Progress, Phase 5).
 *
 * Generates a draft from actual trades/journal-linked data for the chosen
 * week, lets the user edit notes and save a FROZEN snapshot. Reopening a
 * saved review loads the snapshot verbatim — it is never regenerated.
 * Optionally copies the summary into the Journal system (one entry, linked).
 */
const WeeklyReview: React.FC = () => {
  const { trades, portfolios, experiments, reviews, journalEntries, saveReview, updateReview, deleteReview, addJournalEntry } = useApp()
  const toast = useToast()
  const [weekInput, setWeekInput] = useState(() => mondayOf(new Date().toISOString().slice(0, 10)))
  const [portfolio, setPortfolio] = useState('all')
  const [notes, setNotes] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [editNotes, setEditNotes] = useState<Record<string, string>>({})
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)

  const portfolioOptions = useMemo(() => {
    const names = new Set<string>(portfolios.map(p => p.name))
    for (const t of trades) names.add(t.portfolio ?? 'Default Portfolio')
    return [
      { value: 'all', label: 'All portfolios' },
      ...[...names].sort((a, b) => a.localeCompare(b)).map(n => ({ value: n, label: n })),
    ]
  }, [portfolios, trades])

  const weekStart = mondayOf(weekInput) || mondayOf(new Date().toISOString().slice(0, 10))
  const draft = useMemo(
    () => generateWeeklyReview({ trades, experiments, weekStart, portfolio, journalEntries }),
    [trades, experiments, weekStart, portfolio, journalEntries]
  )
  const existing = reviews.find(r => r.weekStart === weekStart && r.portfolio === portfolio)

  const save = () => {
    if (existing) return
    saveReview({ weekStart: draft.weekStart, weekEnd: draft.weekEnd, portfolio, snapshot: draft, notes: notes.trim() })
    setNotes('')
    toast.addToast({ title: 'Review saved', description: `Week of ${draft.weekStart} saved — reopening it will never regenerate the numbers.`, variant: 'success' })
  }

  const saveToJournal = (review: WeeklyReviewT) => {
    if (review.journalEntryId) return
    const s = review.snapshot
    const lines = [
      `<p>Week ${s.weekStart} → ${s.weekEnd}: ${s.count} closed trades, net ${money(s.net, true)}, win rate ${s.winRate.toFixed(1)}%.</p>`,
      s.bestStrategy ? `<p>Strongest setup: ${s.bestStrategy.key} (${money(s.bestStrategy.total, true)}). Weakest: ${s.worstStrategy?.key ?? '—'} (${s.worstStrategy ? money(s.worstStrategy.total, true) : '—'}).</p>` : '<p>No setup comparison cleared the bar this week.</p>',
      `<p>Priority for next week: ${s.priority.title} — ${s.priority.reason}</p>`,
      review.notes ? `<p>Notes: ${review.notes}</p>` : '',
    ].join('')
    const entry = addJournalEntry({
      section: 'post-trade',
      title: `Weekly review ${review.weekStart}`,
      content: lines,
      date: review.weekEnd,
      tags: ['weekly-review'],
    })
    updateReview(review.id, { journalEntryId: entry.id })
    toast.addToast({ title: 'Saved to Journal', description: 'The summary was copied as a journal entry.', variant: 'success' })
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3" aria-label="Review generator">
        <div>
          <label htmlFor="rev-week" className="mb-1.5 block text-sm font-medium text-gray-700">Week of</label>
          <input
            id="rev-week"
            type="date"
            value={weekInput}
            onChange={e => setWeekInput(e.target.value)}
            className="rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-gray-700">Portfolio</span>
          <DarkSelect value={portfolio} onChange={setPortfolio} aria-label="Review portfolio" options={portfolioOptions} className="min-w-44" />
        </div>
      </div>

      <section aria-label="Review draft" className="rounded-xl border border-gray-200 bg-panel p-5 sm:p-6">
        <h3 className="text-base font-semibold text-gray-900">
          Week of {draft.weekStart} → {draft.weekEnd}
        </h3>
        {draft.count === 0 ? (
          <p className="mt-2 text-sm text-gray-500">
            No closed trades this week. A review with no activity still saves — it records that the week was quiet.
          </p>
        ) : (
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {[
              ['Trades', String(draft.count)],
              ['Net P&L', money(draft.net, true)],
              ['Win rate', `${draft.winRate.toFixed(1)}%`],
              ['Fees', money(draft.feeTotal, true)],
            ].map(([k, v]) => (
              <div key={k} className="min-w-0 rounded-lg bg-elevated px-3 py-2">
                <dt className="truncate text-xs text-gray-500">{k}</dt>
                <dd className="truncate text-sm font-bold tabular-nums text-gray-900" title={v}>{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-3 rounded-lg bg-elevated px-3 py-2 text-sm">
          <p className="font-medium text-gray-900">Suggested priority: {draft.priority.title}</p>
          <p className="mt-0.5 text-xs text-gray-500">{draft.priority.reason}</p>
          <p className="mt-1 text-xs text-gray-500">
            Journal: {draft.journalLinked} {draft.journalLinked === 1 ? 'entry' : 'entries'} linked to this week&rsquo;s trades
            ({draft.journalTotal} total).
          </p>
        </div>
        <label htmlFor="rev-notes" className="mb-1.5 mt-3 block text-sm font-medium text-gray-700">Review notes (saved with the review)</label>
        <textarea
          id="rev-notes"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          rows={2}
          placeholder="What mattered this week, in your own words."
          className="w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
        />
        <div className="mt-3">
          {existing ? (
            <p className="text-sm text-gray-500">
              A review for this week and scope already exists — open it below instead of saving twice.
            </p>
          ) : (
            <Button variant="primary" size="sm" type="button" onClick={save}>Save review</Button>
          )}
        </div>
      </section>

      <SavedReviews
        openId={openId}
        setOpenId={setOpenId}
        editNotes={editNotes}
        setEditNotes={setEditNotes}
        deleteTarget={deleteTarget}
        setDeleteTarget={setDeleteTarget}
        saveToJournal={saveToJournal}
      />
    </div>
  )
}

interface SavedProps {
  openId: string | null
  setOpenId: (id: string | null) => void
  editNotes: Record<string, string>
  setEditNotes: (v: Record<string, string>) => void
  deleteTarget: string | null
  setDeleteTarget: (id: string | null) => void
  saveToJournal: (r: WeeklyReviewT) => void
}

const SavedReviews: React.FC<SavedProps> = ({
  openId, setOpenId, editNotes, setEditNotes, deleteTarget, setDeleteTarget, saveToJournal,
}) => {
  const { reviews, updateReview, deleteReview, trades } = useApp()
  const byId = new Map(trades.map(t => [t.id, t]))

  if (reviews.length === 0) {
    return (
      <EmptyState
        title="No saved reviews yet"
        description="Generate a week above, add notes, and save it. Saved reviews keep their original numbers forever."
      />
    )
  }

  return (
    <div className="mt-4 grid gap-3">
      {reviews.map(r => {
        const open = openId === r.id
        const s = r.snapshot
        return (
          <article key={r.id} aria-label={`Weekly review ${r.weekStart}`} data-review={r.id} className="rounded-xl border border-gray-200 bg-panel p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-gray-900">Week of {r.weekStart} → {r.weekEnd}</h3>
              <span className="text-xs text-gray-500">{r.portfolio === 'all' ? 'All portfolios' : r.portfolio}</span>
              <span className="ml-auto text-xs tabular-nums text-gray-500">{s.count} trades · {money(s.net, true)}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="default" size="sm" type="button" onClick={() => setOpenId(open ? null : r.id)} aria-expanded={open}>
                {open ? 'Hide' : 'Open review'}
              </Button>
            </div>
            {open && (
              <div className="mt-3 space-y-3 text-sm">
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    ['Net P&L', money(s.net, true)],
                    ['Win rate', `${s.winRate.toFixed(1)}%`],
                    ['Profit factor', s.profitFactor === null ? '—' : s.profitFactor.toFixed(2)],
                    ['Avg R', s.avgR === null ? '—' : `${s.avgR >= 0 ? '+' : ''}${s.avgR.toFixed(2)}R`],
                    ['Drawdown', money(s.maxDrawdown, true)],
                    ['Fees', money(s.feeTotal, true)],
                    ['Adherence', s.adherence.rate === null ? `${s.adherence.unknown} unknown` : `${s.adherence.rate.toFixed(0)}% (${s.adherence.adherent}/${s.adherence.evaluated})`],
                    ['Mistakes', s.mistakeCounts.length > 0 ? s.mistakeCounts.map(m => `${m.label} ${m.count}`).join(', ') : 'none tagged'],
                  ].map(([k, v]) => (
                    <div key={k} className="min-w-0 rounded-lg bg-elevated px-3 py-2">
                      <dt className="truncate text-xs text-gray-500">{k}</dt>
                      <dd className="truncate text-sm font-bold tabular-nums text-gray-900" title={v}>{v}</dd>
                    </div>
                  ))}
                </dl>
                {s.bestStrategy && (
                  <p className="text-xs text-gray-500">
                    Strongest setup: {s.bestStrategy.key} ({money(s.bestStrategy.total, true)}) ·
                    Weakest: {s.worstStrategy?.key ?? '—'} ({s.worstStrategy ? money(s.worstStrategy.total, true) : '—'})
                  </p>
                )}
                <p className="text-xs text-gray-500">
                  Priority set at save time: <b>{s.priority.title}</b> — {s.priority.reason}
                </p>
                {s.tradeIds.length > 0 && (
                  <ul className="divide-y divide-line/60 overflow-hidden rounded-lg border border-line" aria-label="Reviewed trades">
                    {s.tradeIds.map(id => {
                      const t = byId.get(id)
                      if (!t) return null
                      return (
                        <li key={id} className="flex items-center gap-2 px-3 py-1.5 text-[13px]">
                          <span className="shrink-0 tabular-nums text-gray-500">{t.date}</span>
                          <Link to={`/trade/${t.id}`} className="min-w-0 flex-1 truncate font-semibold text-gray-900 hover:text-primary-400">
                            {t.symbol}
                          </Link>
                          <span className="shrink-0 tabular-nums text-gray-800">{money(t.pnl, true)}</span>
                        </li>
                      )
                    })}
                  </ul>
                )}
                <div>
                  <label htmlFor={`rev-edit-${r.id}`} className="mb-1.5 block text-sm font-medium text-gray-700">Notes</label>
                  <textarea
                    id={`rev-edit-${r.id}`}
                    value={editNotes[r.id] ?? r.notes}
                    onChange={e => setEditNotes({ ...editNotes, [r.id]: e.target.value })}
                    rows={2}
                    className="w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                  />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      variant="primary" size="sm" type="button"
                      disabled={(editNotes[r.id] ?? r.notes) === r.notes}
                      onClick={() => updateReview(r.id, { notes: editNotes[r.id] ?? r.notes })}
                    >
                      Save notes
                    </Button>
                    {r.journalEntryId ? (
                      <span className="inline-flex items-center px-1 text-xs text-gray-500">Saved to journal</span>
                    ) : (
                      <Button variant="default" size="sm" type="button" onClick={() => saveToJournal(r)}>
                        Save copy to Journal
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" type="button" className="ml-auto" onClick={() => setDeleteTarget(r.id)}>
                      Delete review
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </article>
        )
      })}
      <Modal
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Delete this review?"
        size="sm"
        footer={
          <>
            <Button variant="ghost" type="button" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              type="button"
              onClick={() => {
                if (deleteTarget) deleteReview(deleteTarget)
                setDeleteTarget(null)
              }}
            >
              Delete review
            </Button>
          </>
        }
      >
        <p className="text-sm text-gray-500">The saved snapshot will be permanently removed. The underlying trades are untouched.</p>
      </Modal>
    </div>
  )
}

export default WeeklyReview
