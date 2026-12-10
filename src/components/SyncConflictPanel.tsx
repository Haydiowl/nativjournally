import React, { useMemo, useState, useSyncExternalStore } from 'react'
import { getConflicts } from '../lib/sync/conflictStore'
import { getStorageScope } from '../lib/storageScope'
import { subscribeSyncStatus, syncStatusVersion } from '../lib/sync/syncStatus'
import { resolveConflictFromUI } from '../store/useTradeStore'

/** Conflict review: both versions are preserved until the user chooses. */
const SyncConflictPanel: React.FC = () => {
  const version = useSyncExternalStore(subscribeSyncStatus, syncStatusVersion, () => 0)
  const [open, setOpen] = useState(false)
  const scope = getStorageScope()
  const conflicts = useMemo(() => scope.kind === 'user' ? getConflicts(scope.userId) : [], [version, scope.kind, scope.kind === 'user' ? scope.userId : ''])
  if (!conflicts.length) return null

  return (
    <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200" role="alert">
      <button type="button" className="font-semibold underline underline-offset-2" onClick={() => setOpen((v) => !v)}>
        {conflicts.length} synchronization conflict{conflicts.length > 1 ? 's' : ''} — review local and remote versions
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {conflicts.map((c) => (
            <div key={c.id} className="rounded-md border border-amber-300 p-2 dark:border-amber-800">
              <div className="font-medium">{c.entity} / {c.sourceLocalId}</div>
              <div className="text-[11px] opacity-80">Local saved {c.localUpdatedAt ?? 'unknown'} · Remote updated {c.remoteUpdatedAt ?? 'unknown'}</div>
              <div className="mt-1 flex flex-wrap gap-2">
                <button type="button" className="rounded border border-amber-400 px-2 py-0.5 hover:bg-amber-100 dark:hover:bg-amber-900/40" onClick={() => resolveConflictFromUI(c, 'local')}>Keep local</button>
                <button type="button" className="rounded border border-amber-400 px-2 py-0.5 hover:bg-amber-100 dark:hover:bg-amber-900/40" onClick={() => resolveConflictFromUI(c, 'remote')}>Use remote</button>
                <button type="button" className="rounded border border-amber-400 px-2 py-0.5 hover:bg-amber-100 dark:hover:bg-amber-900/40" onClick={() => resolveConflictFromUI(c, 'combine')}>Combine safe fields</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default SyncConflictPanel
