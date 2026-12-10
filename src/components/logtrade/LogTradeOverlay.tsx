import React, { useEffect, useRef } from 'react'
import { X, PenLine, FileUp, RefreshCw, FileSpreadsheet, ImagePlus } from 'lucide-react'
import { useTradeStore, type LogTradeTab } from '../../store/useTradeStore'
import ManualLogFlow from './ManualLogFlow'
import EmptyState from '../ui/EmptyState'

/**
 * Part 17: Log Trade opens as an overlay over whatever screen is active, so the
 * user never lands on an empty route.
 * Part 18/19: three top-level tabs — Manual Entry, Imports, Broker / Exchange
 * Sync — with Imports containing the CSV and Screenshot sub-flows.
 *
 * Phase 6 (Voice-First Journaling + Import Restrictions): only Manual Entry is
 * currently available. The Imports and Broker / Exchange Sync methods are
 * disabled and display "Coming soon". The underlying import implementations are
 * intentionally left untouched for future re-enablement.
 */

const TABS: Array<{ id: LogTradeTab; label: string; icon: typeof PenLine; disabled?: boolean }> = [
  { id: 'manual', label: 'Manual Entry', icon: PenLine },
  { id: 'imports', label: 'Imports', icon: FileUp, disabled: true },
  { id: 'broker', label: 'Broker / Exchange Sync', icon: RefreshCw, disabled: true },
]

const ComingSoonPanel: React.FC<{ title: string; description: string; icon?: React.ReactNode }> = ({ title, description, icon }) => (
  <div className="rounded-lg border border-gray-200 bg-elevated p-4">
    <EmptyState
      icon={icon}
      title={title}
      description={description}
    />
  </div>
)

const panelBase =
  'relative flex max-h-[90vh] w-full flex-col overflow-hidden border border-gray-200 bg-elevated shadow-[0_10px_15px_-3px_rgba(0,0,0,0.5),0_4px_6px_-4px_rgba(0,0,0,0.5)] animate-[scaleIn_150ms_ease-out] sm:rounded-lg'

const LogTradeOverlay: React.FC = () => {
  const { logTradeOpen, logTradeTab, closeLogTrade, setLogTradeTab } = useTradeStore()
  const onCloseRef = useRef(closeLogTrade)
  onCloseRef.current = closeLogTrade

  useEffect(() => {
    if (!logTradeOpen) return
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current() }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      document.removeEventListener('keydown', onKey)
    }
  }, [logTradeOpen])

  if (!logTradeOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-trade-overlay-title"
    >
      <div
        className="absolute inset-0 bg-black/50 animate-[fadeIn_150ms_ease-out]"
        onClick={closeLogTrade}
        aria-hidden="true"
      />

      <div className={[panelBase, logTradeTab === 'manual' ? 'max-w-3xl' : 'max-w-2xl'].join(' ')}>
        <header className="shrink-0 border-b border-line px-5 py-4 sm:px-6">
          <button
            type="button"
            onClick={closeLogTrade}
            aria-label="Close"
            className="absolute right-4 top-4 rounded-md p-1 text-gray-700 opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          <h2 id="log-trade-overlay-title" className="pr-8 text-lg font-semibold leading-none text-gray-900">
            Log Trade
          </h2>

          <div role="tablist" aria-label="Log Trade methods" className="mt-4 flex flex-wrap gap-1">
            {TABS.map(t => {
              const active = logTradeTab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`log-trade-tab-${t.id}`}
                  aria-selected={active}
                  aria-controls={`log-trade-panel-${t.id}`}
                  onClick={() => setLogTradeTab(t.id)}
                  disabled={t.disabled}
                  className={[
                    'inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                    active
                      ? 'border-primary-600 bg-primary-600/15 text-primary-400'
                      : t.disabled
                        ? 'border-transparent text-gray-400 opacity-60'
                        : 'border-transparent text-gray-600 hover:bg-gray-200 hover:text-gray-900',
                  ].join(' ')}
                >
                  <t.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {t.label}
                </button>
              )
            })}
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
          {logTradeTab === 'manual' && (
            <div role="tabpanel" id="log-trade-panel-manual" aria-labelledby="log-trade-tab-manual">
              <ManualLogFlow embedded onExit={closeLogTrade} />
            </div>
          )}

          {logTradeTab === 'imports' && (
            <div role="tabpanel" id="log-trade-panel-imports" aria-labelledby="log-trade-tab-imports">
              <div className="mb-4 flex flex-wrap gap-1" aria-hidden="true">
                <span className="inline-flex items-center gap-2 rounded-md border border-transparent px-3 py-1.5 text-sm font-medium text-gray-400 opacity-60">
                  <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
                  CSV File Import
                </span>
                <span className="inline-flex items-center gap-2 rounded-md border border-transparent px-3 py-1.5 text-sm font-medium text-gray-400 opacity-60">
                  <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Chart Screenshot Import
                </span>
              </div>
              <ComingSoonPanel
                icon={<FileUp className="h-8 w-8" />}
                title="Coming soon"
                description="CSV file imports and chart screenshot imports are not available yet. Manual trade entry is the only supported method right now."
              />
            </div>
          )}

          {logTradeTab === 'broker' && (
            <div role="tabpanel" id="log-trade-panel-broker" aria-labelledby="log-trade-tab-broker">
              <ComingSoonPanel
                icon={<RefreshCw className="h-8 w-8" />}
                title="Coming soon"
                description="Broker / exchange automatic sync is not available yet. Log manual trades in the Manual Entry tab instead."
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default LogTradeOverlay