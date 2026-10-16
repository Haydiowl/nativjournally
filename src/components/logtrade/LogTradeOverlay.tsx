import React, { useEffect, useRef, useState } from 'react'
import { X, PenLine, FileUp, RefreshCw, FileSpreadsheet, ImagePlus } from 'lucide-react'
import { useTradeStore, type LogTradeTab, type LogTradeImportTab } from '../../store/useTradeStore'
import ManualLogFlow from './ManualLogFlow'
import CsvImportFlow from './CsvImportFlow'
import ScreenshotImportFlow from './ScreenshotImportFlow'
import BrokerSyncFlow from './BrokerSyncFlow'

/**
 * Part 17: Log Trade opens as an overlay over whatever screen is active, so the
 * user never lands on an empty route.
 * Part 18/19: three top-level tabs — Manual Entry, Imports, Broker / Exchange
 * Sync — with Imports containing the CSV and Screenshot sub-flows.
 */

const TABS: Array<{ id: LogTradeTab; label: string; icon: typeof PenLine }> = [
  { id: 'manual', label: 'Manual Entry', icon: PenLine },
  { id: 'imports', label: 'Imports', icon: FileUp },
  { id: 'broker', label: 'Broker / Exchange Sync', icon: RefreshCw },
]

const IMPORT_TABS: Array<{ id: LogTradeImportTab; label: string; icon: typeof PenLine }> = [
  { id: 'csv', label: 'CSV File Import', icon: FileSpreadsheet },
  { id: 'screenshot', label: 'Chart Screenshot Import', icon: ImagePlus },
]

const panelBase =
  'relative flex max-h-[90vh] w-full flex-col overflow-hidden border border-gray-200 bg-elevated shadow-[0_10px_15px_-3px_rgba(0,0,0,0.5),0_4px_6px_-4px_rgba(0,0,0,0.5)] animate-[scaleIn_150ms_ease-out] sm:rounded-lg'

const LogTradeOverlay: React.FC = () => {
  const { logTradeOpen, logTradeTab, closeLogTrade, setLogTradeTab } = useTradeStore()
  const [importTab, setImportTab] = useState<LogTradeImportTab>('csv')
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
                  className={[
                    'inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                    active
                      ? 'border-primary-600 bg-primary-600/15 text-primary-400'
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
              <div role="tablist" aria-label="Import methods" className="mb-4 flex flex-wrap gap-1">
                {IMPORT_TABS.map(t => {
                  const active = importTab === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-controls={`log-trade-import-${t.id}`}
                      onClick={() => setImportTab(t.id)}
                      className={[
                        'inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors',
                        'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                        active
                          ? 'border-primary-600 bg-primary-600/15 text-primary-400'
                          : 'border-transparent text-gray-600 hover:bg-gray-200 hover:text-gray-900',
                      ].join(' ')}
                    >
                      <t.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {t.label}
                    </button>
                  )
                })}
              </div>
              <div id={`log-trade-import-${importTab}`}>
                {importTab === 'csv'
                  ? <CsvImportFlow embedded onExit={closeLogTrade} />
                  : <ScreenshotImportFlow embedded onExit={closeLogTrade} />}
              </div>
            </div>
          )}

          {logTradeTab === 'broker' && (
            <div role="tabpanel" id="log-trade-panel-broker" aria-labelledby="log-trade-tab-broker">
              <BrokerSyncFlow embedded onExit={closeLogTrade} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default LogTradeOverlay