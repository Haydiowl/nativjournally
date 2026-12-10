import React, { useMemo, useState, useSyncExternalStore } from 'react'
import { getSyncSnapshot, retrySyncOperation, subscribeSyncStatus, syncStatusVersion, type SyncState } from '../lib/sync/syncStatus'

const label: Record<SyncState, string> = {
  idle: 'Idle',
  pending: 'Waiting to sync',
  syncing: 'Syncing…',
  synced: 'All changes synced',
  failed: 'Sync failed',
  conflict: 'Conflict — review needed',
}

/** Global, non-intrusive sync status surface. Local saves succeed regardless of remote state. */
const SyncStatusBar: React.FC = () => {
  const version = useSyncExternalStore(subscribeSyncStatus, syncStatusVersion, () => 0)
  const [busy, setBusy] = useState<string | null>(null)
  const records = useMemo(() => Object.values(getSyncSnapshot()), [version])
  const problems = records.filter((r) => r.status === 'failed' || r.status === 'conflict')
  const inFlight = records.filter((r) => r.status === 'syncing' || r.status === 'pending')
  const last = records.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]

  if (!records.length) return null

  const retry = async (key: string) => {
    setBusy(key)
    try { await retrySyncOperation(key) } finally { setBusy(null) }
  }

  if (problems.length) {
    return (
      <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200" role="status" aria-live="polite">
        <span className="font-semibold">{problems.length} item{problems.length > 1 ? 's' : ''} could not be synchronized. Your local changes are saved.</span>
        {problems.slice(0, 3).map((r) => (
          <span key={r.key} className="flex items-center gap-1 rounded-full border border-amber-300 px-2 py-0.5 dark:border-amber-800">
            {label[r.status]}: {r.entity}/{r.sourceLocalId}
            {r.status === 'failed' && r.retryable && (
              <button type="button" disabled={busy === r.key} onClick={() => void retry(r.key)} className="underline underline-offset-2 disabled:opacity-50">
                {busy === r.key ? 'Retrying…' : 'Retry'}
              </button>
            )}
          </span>
        ))}
      </div>
    )
  }

  if (inFlight.length) {
    return <div className="border-b border-sky-200 bg-sky-50 px-4 py-1.5 text-xs text-sky-900 dark:border-sky-900/40 dark:bg-sky-950/30 dark:text-sky-200" role="status" aria-live="polite">{label.syncing} ({inFlight.length})</div>
  }

  return <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-1 text-[11px] text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-300" role="status" aria-live="polite">{label[last?.status ?? 'synced']}</div>
}

export default SyncStatusBar
