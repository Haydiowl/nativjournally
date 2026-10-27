import React from 'react'
import { Plus, BookOpen } from 'lucide-react'
import Button from '../ui/Button'
import { useTradeStore } from '../../store/useTradeStore'

/**
 * Dashboard primary actions (Phase 1 §1).
 *
 * Two actions, in the required order:
 *
 *     New Entry    Log Trade
 *
 * `New Entry` opens the EXISTING journal entry dialog (`JournalEntryOverlay`,
 * which hosts the same `EntryEditorModal` the Journal page uses). It only reveals
 * the form — nothing is written until the user saves.
 *
 * `Log Trade` is unchanged: it still opens the shared Log Trade overlay via
 * `openLogTrade('manual')`.
 *
 * Phase 2 §1/§2 still holds — no search, filter, date-range or portfolio
 * controls live here; those belong to the sidebar or to the pages that own them.
 */
const DashboardToolbar: React.FC = () => {
  const openLogTrade = useTradeStore(s => s.openLogTrade)
  const openJournalEntry = useTradeStore(s => s.openJournalEntry)

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button
        variant="default"
        size="sm"
        leftIcon={<BookOpen className="h-4 w-4" />}
        onClick={() => openJournalEntry('post-trade')}
        className="h-9"
        aria-label="New Entry"
      >
        New Entry
      </Button>

      <Button
        variant="primary"
        size="sm"
        leftIcon={<Plus className="h-4 w-4" />}
        onClick={() => openLogTrade('manual')}
        className="h-9"
        aria-label="Log Trade"
      >
        Log Trade
      </Button>
    </div>
  )
}

export default DashboardToolbar
