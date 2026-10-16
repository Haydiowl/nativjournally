import React from 'react'
import { useApp } from '../../context/AppContext'
import EntryEditorModal from './EntryEditorModal'

/**
 * Global host for the ONE journal entry dialog (Phase 1 §1).
 *
 * `EntryEditorModal` is the existing Phase 3 component. It is NOT duplicated or
 * re-implemented — it already owns saving, validation and the voice note. This
 * component only decides *when* it is open, from store state, so the same dialog
 * can be opened from the Dashboard toolbar and from the Journal page.
 *
 * Mounting it once (here, in `Layout`) rather than per page matters: `Modal`
 * renders a hard-coded `id="modal-title"`, so two mounted instances would
 * collide. The Journal page therefore uses the store instead of holding its own
 * copy of the modal.
 *
 * Opening the dialog does not create or save anything — it only reveals the form.
 */
const JournalEntryOverlay: React.FC = () => {
  const {
    journalEntryOpen,
    journalEntrySection,
    journalEntryTarget,
    journalEntryTradeId,
    closeJournalEntry,
  } = useApp()

  return (
    <EntryEditorModal
      isOpen={journalEntryOpen}
      onClose={closeJournalEntry}
      section={journalEntrySection}
      entry={journalEntryTarget}
      defaultTradeId={journalEntryTradeId ?? undefined}
    />
  )
}

export default JournalEntryOverlay