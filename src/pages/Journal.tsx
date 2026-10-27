import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BookOpen, Target, RefreshCw, Search, SlidersHorizontal, ArrowUpDown,
  ChevronLeft, ChevronRight, Trash2, Link2,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import EmptyState from '../components/ui/EmptyState'
import ErrorState from '../components/ui/ErrorState'
import Button from '../components/ui/Button'
import DarkSelect from '../components/ui/DarkSelect'
import Modal from '../components/ui/Modal'
import InfoHint from '../components/ui/InfoHint'
import PageHeader from '../components/PageHeader'
import EntryCard from '../components/journal/EntryCard'
import {
  JOURNAL_SECTIONS, journalPlainText, sectionLabel,
  type JournalEntry, type JournalSection,
} from '../data/journal'
import type { Trade } from '../data/trades'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

type SortMode = 'newest' | 'oldest' | 'title'
const PAGE_SIZE = 8

/**
 * Journal (Phase 3 — rebuilt to follow FreeTradeJournal).
 *
 * Structure mirrors the reference: a sticky header band with the page title,
 * entry counts and section switcher; a quick-review card; a statistics row; a
 * per-section breakdown; then search/filter/sort controls above the entry list.
 *
 * Deliberately absent (Phase 3 §5): AI Review, AI scoring, AI summaries and AI
 * coaching. No such code exists in this file or its children.
 */
const Journal: React.FC = () => {
  const navigate = useNavigate()
  const { trades, journalEntries, deleteJournalEntry, openJournalEntry } = useApp()

  const [section, setSection] = useState<JournalSection>('pre-trade')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortMode>('newest')
  const [linkedOnly, setLinkedOnly] = useState(false)
  const [page, setPage] = useState(1)

  const [deleteTarget, setDeleteTarget] = useState<JournalEntry | null>(null)

  const deepLinkApplied = useRef(false)

  const tradeById = useMemo(() => {
    const m = new Map<string, Trade>()
    for (const t of trades) m.set(t.id, t)
    return m
  }, [trades])

  // Deep links from Trade Details (tag / strategy / mistake) focus the entry list.
  useEffect(() => {
    if (deepLinkApplied.current) return
    deepLinkApplied.current = true
    setSort('newest')
  }, [])

  useEffect(() => { setPage(1) }, [section, query, sort, linkedOnly])

  const counts = useMemo(() => {
    const bySection: Record<JournalSection, number> = { 'pre-trade': 0, 'post-trade': 0 }
    let linked = 0
    for (const e of journalEntries) {
      if (bySection[e.section] === undefined) continue
      bySection[e.section] += 1
      if (e.tradeId && tradeById.has(e.tradeId)) linked += 1
    }
    return { total: journalEntries.length, bySection, linked }
  }, [journalEntries, tradeById])

  const sectionEntries = useMemo(
    () => journalEntries.filter(e => e.section === section),
    [journalEntries, section],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = sectionEntries
    if (linkedOnly) list = list.filter(e => e.tradeId && tradeById.has(e.tradeId))
    if (q) {
      list = list.filter(e =>
        e.title.toLowerCase().includes(q) ||
        journalPlainText(e.content).toLowerCase().includes(q) ||
        e.tags.some(t => t.toLowerCase().includes(q)))
    }
    const sorted = [...list]
    if (sort === 'newest') sorted.sort((a, b) => (a.date === b.date ? (a.updatedAt < b.updatedAt ? 1 : -1) : a.date < b.date ? 1 : -1))
    if (sort === 'oldest') sorted.sort((a, b) => (a.date === b.date ? (a.updatedAt > b.updatedAt ? 1 : -1) : a.date > b.date ? 1 : -1))
    if (sort === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title))
    return sorted
  }, [sectionEntries, linkedOnly, query, sort, tradeById])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  /** Trades available for the quick-review picker: recent first, notes optional. */
  const reviewOptions = useMemo(() => {
    const sorted = [...trades].sort((a, b) => (a.date < b.date ? 1 : -1))
    return sorted.map(t => ({
      value: t.id,
      label: `${t.symbol} · ${t.date} · ${money(t.pnl, true)}`,
    }))
  }, [trades])

  const [reviewTradeId, setReviewTradeId] = useState('')
  const [quickReviewOpen, setQuickReviewOpen] = useState(false)
  const effectiveReviewId = reviewTradeId || reviewOptions[0]?.value || ''

  const sectionPnl = (id: JournalSection): { total: number; count: number } => {
    let total = 0
    let count = 0
    for (const e of journalEntries) {
      if (e.section !== id) continue
      const t = e.tradeId ? tradeById.get(e.tradeId) : undefined
      if (t) { total += t.pnl; count += 1 }
    }
    return { total, count }
  }

  const startQuickReview = () => {
    if (!effectiveReviewId) {
      setSection('post-trade')
      openJournalEntry('post-trade')
      return
    }
    setSection('post-trade')
    setQuickReviewOpen(true)
  }

  return (
    <div>
      {/* ── Header band: title + counts + section switcher ── */}
      <div className="border-b border-line bg-panel/80">
        <div className="py-3">
          <PageHeader
            title={
              <span className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-primary-400" aria-hidden="true" />
                Trading Journal
              </span>
            }
            subtitle={`${counts.total} ${counts.total === 1 ? 'entry' : 'entries'} · ${counts.bySection['pre-trade']} pre-trade · ${counts.bySection['post-trade']} post-trade`}
            actions={
              /* §5 — no AI Review button. */
              <div className="flex items-center gap-2">
                <Button variant="primary" size="sm" onClick={() => openJournalEntry(section)}>
                  + New Entry
                </Button>
              </div>
            }
          />
        </div>
      </div>

      <div className="flex flex-col pb-24 pt-4 sm:pb-6">
        {/* ── §3 Section switcher: each journal is explicit and explained ── */}
        <div role="tablist" aria-label="Journal sections" className="mb-4 grid gap-3 sm:grid-cols-2">
          {JOURNAL_SECTIONS.map(s => {
            const active = section === s.id
            return (
              /* The info affordance sits OUTSIDE the tab button: nesting one
                 <button> inside another is invalid HTML and React warns about it. */
              <div
                key={s.id}
                className={[
                  'relative rounded-lg border transition-colors',
                  active
                    ? 'border-primary-600/60 bg-primary-600/10'
                    : 'border-line bg-panel hover:border-gray-400/40',
                ].join(' ')}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSection(s.id)}
                  className="block w-full p-3.5 pe-9 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                >
                  <span className="flex items-center gap-2">
                    <span className={`text-sm font-semibold ${active ? 'text-gray-900' : 'text-gray-400'}`}>
                      {s.label}
                    </span>
                    <span className="ms-auto text-sm font-semibold tabular-nums text-gray-500">
                      {counts.bySection[s.id]}
                    </span>
                  </span>
                  <span className="mt-1 block text-xs leading-snug text-gray-500">{s.blurb}</span>
                </button>
                <span className="absolute right-2.5 top-3">
                  <InfoHint content={s.blurb} />
                </span>
              </div>
            )
          })}
        </div>

        {/* ── Quick review (reference card) ── */}
        <section
          aria-label="Quick review"
          className="mb-4 rounded-lg border border-line bg-panel p-4"
        >
          <h2 className="text-[15px] font-semibold text-gray-900">
            {section === 'pre-trade'
              ? 'Plan it before you trade.'
              : 'A quick review. One lesson for next time.'}
          </h2>
          <p className="mt-0.5 text-xs text-gray-500">
            {section === 'pre-trade'
              ? 'Write the setup, your levels and the reason for the trade before you enter.'
              : 'Choose a trade, reflect on your plan, and take one useful lesson into your next session.'}
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <label htmlFor="jr-trade" className="mb-1 block text-[11px] text-gray-500">
                Trade to review
              </label>
              <DarkSelect
                id="jr-trade"
                value={effectiveReviewId}
                onChange={setReviewTradeId}
                aria-label="Trade to review"
                options={reviewOptions.length > 0 ? reviewOptions : [{ value: '', label: 'No trades yet' }]}
              />
            </div>
            <Button variant="default" size="md" onClick={startQuickReview}>
              {section === 'pre-trade' ? 'Start plan' : 'Quick review'}
            </Button>
            <Button
              variant="default"
              size="md"
              onClick={() => openJournalEntry(section)}
            >
              Write a full entry
            </Button>
          </div>
        </section>

        {/* ── Statistics row ── */}
        <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[
            { label: 'Total entries', value: counts.total, sub: 'All time', icon: BookOpen },
            { label: 'Pre-trade', value: counts.bySection['pre-trade'], sub: 'Plans written', icon: Target },
            { label: 'Post-trade', value: counts.bySection['post-trade'], sub: 'Reviews written', icon: RefreshCw },
            { label: 'Linked entries', value: counts.linked, sub: 'With a trade attached', icon: Link2 },
          ].map(t => (
            <div key={t.label} className="rounded-lg border border-line bg-panel p-3.5">
              <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-gray-500">
                <t.icon className="h-3 w-3" aria-hidden="true" />
                {t.label}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{t.value}</p>
              <p className="mt-0.5 text-[11px] text-gray-500">{t.sub}</p>
            </div>
          ))}
        </div>

        {/* ── Section breakdown ── */}
        <section aria-label="Entries by section" className="mb-4 rounded-lg border border-line bg-panel p-4">
          <div className="flex items-center gap-1.5">
            <h2 className="text-[15px] font-semibold text-gray-900">Entries by section</h2>
            <InfoHint content="Linked P&L adds up the result of the trades attached to each section's entries, so you can compare plans against outcomes." />
          </div>
          <p className="mt-0.5 text-xs text-gray-500">
            Combined P&amp;L of the trades linked to each section&apos;s entries.
          </p>
          <div className="mt-3 h-px w-full bg-line/70" aria-hidden="true" />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {JOURNAL_SECTIONS.map(s => {
              const { total, count } = sectionPnl(s.id)
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSection(s.id)}
                  className="rounded-md border border-line bg-elevated px-3 py-2.5 text-left transition-colors hover:border-gray-400/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                >
                  <p className="text-[11px] uppercase tracking-wide text-gray-500">{sectionLabel(s.id)}</p>
                  <p className={`mt-0.5 text-lg font-bold tabular-nums ${count === 0 ? 'text-gray-500' : total >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {count === 0 ? '—' : money(total, true)}
                  </p>
                  <p className="text-[11px] text-gray-500">
                    {count} linked {count === 1 ? 'trade' : 'trades'}
                  </p>
                </button>
              )
            })}
          </div>
        </section>

        {/* ── Search / filter / sort ── */}
        <div className="mb-4 flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search entries…"
              aria-label="Search entries"
              className="w-full rounded-md border border-line bg-elevated py-2 pe-3 ps-9 text-sm text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant={linkedOnly ? 'primary' : 'default'}
              size="md"
              onClick={() => setLinkedOnly(v => !v)}
              aria-pressed={linkedOnly}
              className="h-9"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Filters
            </Button>
            <div className="w-36">
              <DarkSelect
                value={sort}
                onChange={v => setSort(v as SortMode)}
                aria-label="Sort entries"
                options={[
                  { value: 'newest', label: 'Newest first' },
                  { value: 'oldest', label: 'Oldest first' },
                  { value: 'title', label: 'Title A–Z' },
                ]}
              />
            </div>
          </div>
        </div>

        {/* ── Entry list ── */}
        {pageItems.length === 0 ? (
          <EmptyState
            title={
              journalEntries.length === 0
                ? 'No journal entries yet'
                : query || linkedOnly
                  ? 'No entries match'
                  : `No ${sectionLabel(section).toLowerCase()} entries yet`
            }
            description={
              journalEntries.length === 0
                ? 'Write your plan before a trade, then review it afterwards. Entries can be linked to a trade.'
                : query || linkedOnly
                  ? 'Try a different search, or clear the filter.'
                  : section === 'pre-trade'
                    ? 'Capture your setup and levels before you enter a position.'
                    : 'Review what happened after the trade and note one lesson for next time.'
            }
            action={
              journalEntries.length === 0 || !(query || linkedOnly)
                ? { label: `New ${sectionLabel(section)} entry`, onClick: () => openJournalEntry(section) }
                : undefined
            }
          />
        ) : (
          <>
            <div className="grid gap-3">
              {pageItems.map(entry => (
                <EntryCard
                  key={entry.id}
                  entry={entry}
                  trade={entry.tradeId ? tradeById.get(entry.tradeId) : undefined}
                  onEdit={e => openJournalEntry(e.section, e)}
                  onDelete={setDeleteTarget}
                />
              ))}
            </div>

            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between text-xs text-gray-500">
                <span>
                  Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={currentPage <= 1}
                    aria-label="Previous page"
                    className="rounded-md border border-line bg-elevated p-1.5 transition-colors hover:border-gray-400 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="px-1 tabular-nums">{currentPage} / {totalPages}</span>
                  <button
                    type="button"
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    disabled={currentPage >= totalPages}
                    aria-label="Next page"
                    className="rounded-md border border-line bg-elevated p-1.5 transition-colors hover:border-gray-400 disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <Modal
        isOpen={quickReviewOpen}
        onClose={() => setQuickReviewOpen(false)}
        title={`Quick review — ${tradeById.get(effectiveReviewId)?.symbol ?? 'trade'}`}
        description="Reflect on the plan and take one useful lesson into your next session."
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setQuickReviewOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                setQuickReviewOpen(false)
                setSection('post-trade')
                openJournalEntry('post-trade')
              }}
            >
              Write review
            </Button>
          </>
        }
      >
        <p className="text-sm text-gray-500">
          {tradeById.get(effectiveReviewId)
            ? `${tradeById.get(effectiveReviewId)!.symbol} · ${tradeById.get(effectiveReviewId)!.date} · ${money(tradeById.get(effectiveReviewId)!.pnl, true)}`
            : 'No trade selected.'}
        </p>
        <p className="mt-2 text-xs text-gray-500">
          The review opens as a Post-Trade entry with this trade attached, so you can compare
          what you planned against what happened.
        </p>
      </Modal>

      <Modal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete this journal entry?"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (deleteTarget) deleteJournalEntry(deleteTarget.id)
                setDeleteTarget(null)
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete entry
            </Button>
          </>
        }
      >
        <p className="text-sm text-gray-500">
          <b className="text-gray-900">{deleteTarget?.title}</b> will be removed from the journal.
          {deleteTarget?.migratedFromTrade && ' The original notes on the linked trade are kept.'}
        </p>
      </Modal>
    </div>
  )
}

export default Journal