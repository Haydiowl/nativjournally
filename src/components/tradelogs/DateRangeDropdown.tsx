import React from 'react'
import { createPortal } from 'react-dom'
import { Check, X } from 'lucide-react'
import { useAnchoredPanel } from './useAnchoredPanel'
import {
  MENU_PANEL, MENU_LIST, menuItemClass, menuRadioClass,
  MENU_FOOTER, MENU_FOOTER_LABEL, MENU_DATE_INPUT, MENU_DATE_SEPARATOR, MENU_DATE_CLEAR,
  MENU_TRIGGER_BASE, MENU_TRIGGER_ACTIVE, MENU_TRIGGER_IDLE,
} from './filterMenuStyles'

interface DateRangeDropdownProps {
  from: string
  to: string
  onChange: (from: string, to: string) => void
}

const iso = (d: Date): string => d.toISOString().slice(0, 10)
const shift = (days: number): string => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return iso(d)
}

interface Preset { id: string; label: string; from: string; to: string }

const PRESETS: Preset[] = [
  { id: 'all', label: 'All time', from: '', to: '' },
  { id: 'today', label: 'Today', from: iso(new Date()), to: iso(new Date()) },
  { id: '7d', label: 'Last 7 days', from: shift(-6), to: iso(new Date()) },
  { id: '30d', label: 'Last 30 days', from: shift(-29), to: iso(new Date()) },
  { id: '90d', label: 'Last 90 days', from: shift(-89), to: iso(new Date()) },
  { id: 'month', label: 'This month', from: iso(new Date()).slice(0, 8) + '01', to: iso(new Date()) },
]

/**
 * Date range filter, matching the reference's single "Date range" control.
 *
 * Replaces two raw native date inputs that used to sit in the filter row and
 * wrapped it onto extra lines. The inputs now live inside the menu, so the row
 * itself stays a single uniform line of 32px controls.
 */
const DateRangeDropdown: React.FC<DateRangeDropdownProps> = ({ from, to, onChange }) => {
  const panel = useAnchoredPanel(340, 256)

  const active = !!from || !!to
  const activePreset = PRESETS.find(p =>
    (p.from === from && p.to === to) || (!p.from && !p.to && !from && !to))

  const label = activePreset && activePreset.id !== 'all'
    ? activePreset.label
    : active
      ? 'Custom range'
      : 'Date range'

  const apply = (p: Preset) => { onChange(p.from, p.to); panel.close() }

  return (
    <div ref={panel.wrapRef} className="shrink-0">
      <button
        ref={panel.triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={panel.open}
        aria-label="Filter by date range"
        onClick={panel.toggle}
        className={[
          MENU_TRIGGER_BASE,
          active ? MENU_TRIGGER_ACTIVE : MENU_TRIGGER_IDLE,
        ].join(' ')}
      >
        <span>{label}</span>
        <svg
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${panel.open ? 'rotate-180' : ''}`}
          viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {panel.open && panel.panelStyle && createPortal(
        <div
          ref={panel.panelRef}
          role="dialog"
          aria-label="Date range"
          style={panel.panelStyle}
          className={MENU_PANEL}
        >
          <div className={MENU_LIST} role="listbox" aria-label="Date range presets">
            {PRESETS.map(p => {
              const isActive = activePreset?.id === p.id
              return (
                <button
                  key={p.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onClick={() => apply(p)}
                  className={menuItemClass(isActive)}
                >
                  <span className={menuRadioClass(isActive)} aria-hidden="true">
                    {isActive && <Check className="h-2.5 w-2.5 text-primary-400" />}
                  </span>
                  <span>{p.label}</span>
                </button>
              )
            })}
          </div>

          <div className={MENU_FOOTER}>
            <p className={MENU_FOOTER_LABEL}>Custom range</p>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={from}
                max={to || undefined}
                aria-label="From date"
                onChange={e => onChange(e.target.value, to)}
                className={MENU_DATE_INPUT}
              />
              <span className={MENU_DATE_SEPARATOR}>to</span>
              <input
                type="date"
                value={to}
                min={from || undefined}
                aria-label="To date"
                onChange={e => onChange(from, e.target.value)}
                className={MENU_DATE_INPUT}
              />
            </div>
            {active && (
              <button
                type="button"
                onClick={() => { onChange('', ''); panel.close() }}
                className={MENU_DATE_CLEAR}
              >
                <X className="h-3 w-3" aria-hidden="true" />
                Clear date filter
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}

export default DateRangeDropdown