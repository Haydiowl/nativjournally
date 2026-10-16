import React, { useState } from 'react'
import { Check, Moon } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useToast } from '../ui/Toast'
import Select from '../ui/Select'
import { PAGE_SIZE_OPTIONS } from '../../hooks/useJournal'
import type { AppSettings } from '../../store/useTradeStore'

const rowClass = 'flex flex-col gap-2 py-5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between'

const Preferences: React.FC = () => {
  const { settings, updateSettings, portfolios } = useApp()
  const toast = useToast()
  const [savedFlash, setSavedFlash] = useState(false)

  const apply = (patch: Partial<AppSettings>, message: string) => {
    updateSettings(patch)
    toast.addToast({ title: 'Preference saved', description: message, variant: 'success' })
    setSavedFlash(true)
    window.setTimeout(() => setSavedFlash(false), 2000)
  }

  const toggleRow = (
    label: string,
    description: string,
    checked: boolean,
    onChange: (v: boolean) => void,
    ariaLabel: string
  ) => (
    <div className={rowClass}>
      <div>
        <p className="text-sm font-medium text-gray-900">{label}</p>
        <p className="mt-0.5 text-xs text-gray-500">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        onClick={() => onChange(!checked)}
        className={['relative h-5 w-9 shrink-0 rounded-full transition-colors', checked ? 'bg-primary-600' : 'bg-gray-700'].join(' ')}
      >
        <span
          className={['absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all', checked ? 'left-[18px]' : 'left-0.5'].join(' ')}
        />
      </button>
    </div>
  )

  return (
    <div className="max-w-2xl rounded-xl border border-gray-200 bg-panel p-6">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-base font-semibold text-gray-900">General</h2>
        {savedFlash && (
          <span className="inline-flex items-center gap-1 text-sm font-medium text-green-600">
            <Check className="h-4 w-4" /> Saved
          </span>
        )}
      </div>

      <div className="divide-y divide-gray-100">
        <div className={rowClass}>
          <div>
            <p className="text-sm font-medium text-gray-900">Week starts on</p>
            <p className="mt-0.5 text-xs text-gray-500">First column of the calendar and date picker.</p>
          </div>
          <div className="w-full sm:w-40">
            <Select
              aria-label="Week starts on"
              value={String(settings.weekStartsOn)}
              onChange={e =>
                apply({ weekStartsOn: Number(e.target.value) as 0 | 1 }, 'Calendar week start updated')
              }
              options={[
                { value: '1', label: 'Monday' },
                { value: '0', label: 'Sunday' },
              ]}
            />
          </div>
        </div>

        <div className={rowClass}>
          <div>
            <p className="text-sm font-medium text-gray-900">Default portfolio</p>
            <p className="mt-0.5 text-xs text-gray-500">Selected when the app loads and filters reset.</p>
          </div>
          <div className="w-full sm:w-48">
            <Select
              aria-label="Default portfolio"
              value={settings.defaultPortfolio}
              onChange={e => apply({ defaultPortfolio: e.target.value }, 'Default portfolio updated')}
              options={portfolios.map(p => ({ value: p.name, label: p.name }))}
            />
          </div>
        </div>

        <div className={rowClass}>
          <div>
            <p className="text-sm font-medium text-gray-900">Trades per page</p>
            <p className="mt-0.5 text-xs text-gray-500">Default journal page size for new sessions.</p>
          </div>
          <div className="w-full sm:w-40">
            <Select
              aria-label="Trades per page"
              value={String(settings.pageSize)}
              onChange={e => apply({ pageSize: Number(e.target.value) }, 'Journal page size updated')}
              options={PAGE_SIZE_OPTIONS.map(o => ({ value: o.value, label: o.label }))}
            />
          </div>
        </div>

        <div className={rowClass}>
          <div>
            <p className="text-sm font-medium text-gray-900">Appearance</p>
            <p className="mt-0.5 text-xs text-gray-500">nativJournal uses the dark theme.</p>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-line bg-elevated px-3 py-2 text-sm font-medium text-gray-700">
            <Moon className="h-4 w-4 text-primary-400" /> Dark
          </span>
        </div>
      </div>

      <h2 className="mb-2 mt-6 text-base font-semibold text-gray-900">Notifications</h2>
      <div className="divide-y divide-gray-100 border-t border-gray-100">
        {toggleRow(
          'Trade activity',
          'Added, updated, duplicated and deleted trades.',
          settings.notifyTrades,
          v => apply({ notifyTrades: v }, `Trade notifications ${v ? 'enabled' : 'muted'}`),
          'Toggle trade activity notifications'
        )}
        {toggleRow(
          'Price alerts',
          'Fired price alerts from your watchlist.',
          settings.notifyAlerts,
          v => apply({ notifyAlerts: v }, `Price alert notifications ${v ? 'enabled' : 'muted'}`),
          'Toggle price alert notifications'
        )}
      </div>
    </div>
  )
}

export default Preferences
