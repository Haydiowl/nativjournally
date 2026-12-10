import React, { useState, useSyncExternalStore } from 'react'
import { clearDiagnosticEvents, getDiagnosticEvents, subscribeDiagnosticEvents } from '../../lib/sync/diagnosticEvents'

/**
 * Temporary development-only diagnostic panel for the trade image sync flow
 * (MONOVISE DAY 4: TRADE IMAGE DIAGNOSTICS). Surfaces the in-memory diagnostic
 * events emitted by the sync instrumentation so the user can capture and copy
 * a report without opening browser DevTools.
 *
 * Security: only structured event names/timestamps/safe details are displayed.
 * Image bytes / data URLs, tokens, keys and private records are redacted before
 * retention (see src/lib/sync/diagnosticEvents.ts).
 */

const TradeImageDiagnosticPanel: React.FC = () => {
  const events = useSyncExternalStore(subscribeDiagnosticEvents, getDiagnosticEvents)
  const [copied, setCopied] = useState(false)
  const [exported, setExported] = useState(false)

  const reportText = (): string =>
    events.map((e) => `[MONOVISE-TRADE-IMAGE-DIAG] ${e.name} @ ${e.at}\n${JSON.stringify(e.details)}`).join('\n')

  const clearReport = (): void => clearDiagnosticEvents()

  const copyReport = async (): Promise<void> => {
    try {
      const text = reportText()
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        throw new Error('clipboard-unavailable')
      }
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard unavailable — nothing to surface in the panel.
    }
  }

  const exportReport = (): void => {
    const text = reportText()
    const blob = new Blob([text], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `monovise-trade-image-diag-${new Date().toISOString().slice(0, 10)}.txt`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
    setExported(true)
    setTimeout(() => setExported(false), 2000)
  }

  if (!import.meta.env.DEV) return null

  return (
    <div
      className="fixed bottom-4 right-4 z-[9999] flex max-h-[40vh] w-[420px] max-w-[calc(100vw-2rem)] flex-col rounded-lg border border-slate-300 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
      data-testid="trade-image-diagnostic-panel"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-700">
        <div className="text-xs font-semibold">Trade Image Sync Diagnostics (dev)</div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded border border-slate-400 px-2 py-0.5 text-[11px] hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
            onClick={clearReport}
          >
            Clear Report
          </button>
          <button
            type="button"
            className="rounded border border-slate-400 px-2 py-0.5 text-[11px] hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
            onClick={() => void copyReport()}
          >
            {copied ? 'Copied!' : 'Copy Report'}
          </button>
          <button
            type="button"
            className="rounded border border-slate-400 px-2 py-0.5 text-[11px] hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
            onClick={exportReport}
          >
            {exported ? 'Exported!' : 'Export Report'}
          </button>
        </div>
      </div>
      <div className="overflow-y-auto px-3 py-2">
        {events.length === 0 ? (
          <div className="text-[11px] opacity-70">No diagnostic events yet.</div>
        ) : (
          events.map((e) => (
            <div key={e.id} className="mb-1 rounded border border-slate-200 p-1 text-[11px] dark:border-slate-700">
              <div className="font-mono">
                {e.name} <span className="opacity-70">{e.at}</span>
              </div>
              <div className="break-all opacity-80">{JSON.stringify(e.details)}</div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

export default TradeImageDiagnosticPanel
