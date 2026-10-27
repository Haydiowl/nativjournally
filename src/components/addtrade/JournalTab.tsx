import React, { useEffect, useMemo, useState } from 'react'
import { Trash2, PenLine } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import EmptyState from '../ui/EmptyState'
import EntryCard from '../journal/EntryCard'
import type { JournalEntry } from '../../data/journal'

const sectionClass = 'rounded-xl border border-gray-200 bg-panel p-5 sm:p-6'
const sectionTitleClass = 'text-sm font-bold uppercase tracking-wider text-gray-400'
const headingDivider = <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />

interface JournalTabProps {
  /** Trade being edited — its entries are the ones listed here. */
  tradeId?: string
  /** Lets the Edit Trade modal know a nested dialog is open (Escape guard). */
  onNestedDialogChange?: (open: boolean) => void
}

/**
 * Phase 2 — the Journal tab of the Edit Trade modal.
 *
 * Does NOT re-implement journal writing: it lists the entries already linked to
 * this trade (`JournalEntry.tradeId`) and hands editing back to the single
 * `EntryEditorModal` via the store, so the same dialog, templates, voice note
 * and images behave exactly as they do on the Journal page. With no entry yet
 * it shows an empty state whose "Write Journal Entry" button opens that dialog
 * pre-linked to this trade.
 */
const JournalTab: React.FC<JournalTabProps> = ({ tradeId, onNestedDialogChange }) => {
  const { trades, journalEntries, deleteJournalEntry, openJournalEntry } = useApp()
  const [deleteTarget, setDeleteTarget] = useState<JournalEntry | null>(null)

  // The delete-confirm dialog owns Escape while open — tell the modal.
  useEffect(() => {
    onNestedDialogChange?.(!!deleteTarget)
  }, [deleteTarget, onNestedDialogChange])
  useEffect(() => () => onNestedDialogChange?.(false), [onNestedDialogChange])

  const trade = tradeId ? trades.find(t => t.id === tradeId) : undefined

  const entries = useMemo(() => {
    if (!tradeId) return []
    return journalEntries
      .filter(e => e.tradeId === tradeId)
      .slice()
      .sort((a, b) => (a.date === b.date ? (a.updatedAt < b.updatedAt ? 1 : -1) : a.date < b.date ? 1 : -1))
  }, [journalEntries, tradeId])

  // The nested delete dialog clears body overflow when it closes; the Edit
  // Trade modal is still open, so restore the lock on every render.
  useEffect(() => {
    if (document.body.style.overflow !== 'hidden') document.body.style.overflow = 'hidden'
  })

  return (
    <section aria-label="Journal" className={sectionClass}>
      <h2 className={sectionTitleClass}>Journal</h2>
      {headingDivider}

      {entries.length === 0 ? (
        <EmptyState
          icon={<PenLine className="h-8 w-8" />}
          title="No journal entry yet"
          description="Write what you planned, what happened and what you would do differently — the entry stays linked to this trade."
          action={{
            label: 'Write Journal Entry',
            onClick: () => openJournalEntry('post-trade', null, tradeId),
          }}
        />
      ) : (
        <div className="grid gap-3">
          {entries.map(entry => (
            <EntryCard
              key={entry.id}
              entry={entry}
              trade={trade}
              onEdit={e => openJournalEntry(e.section, e)}
              onDelete={setDeleteTarget}
            />
          ))}
        </div>
      )}

      <Modal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete this journal entry?"
        size="sm"
        footer={
          <>
            <Button variant="ghost" type="button" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              type="button"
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
    </section>
  )
}

export default JournalTab
