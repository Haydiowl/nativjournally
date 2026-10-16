import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Search, Check } from 'lucide-react'
import { useAnchoredPanel } from './useAnchoredPanel'
import {
  MENU_PANEL, MENU_SEARCH_ROW, MENU_SEARCH_INPUT, MENU_LIST,
  MENU_HINT, MENU_EMPTY, menuItemClass, menuRadioClass,
  MENU_TRIGGER_BASE, MENU_TRIGGER_ACTIVE, MENU_TRIGGER_IDLE,
} from './filterMenuStyles'

export interface FilterOption {
  value: string
  label: string
  /** Optional right-aligned count, like the reference's "N trades". */
  hint?: string
}

interface FilterDropdownProps {
  label: string
  options: FilterOption[]
  /** Active value, or 'all'/'' when inactive. */
  value: string
  onChange: (value: string) => void
  searchable?: boolean
  searchPlaceholder?: string
  className?: string
  /** Ids of currently matching rows, shown as counts. */
  disabled?: boolean
}

/**
 * All Trades filter control, modelled on the FreeTradeJournal filter panel.
 *
 * Reference behaviour reproduced here:
 *   - A uniform 32px pill trigger with ONE indicator (a chevron).
 *   - The menu is a dark panel with its own search box and a check-indicator
 *     list — not a native select and not a bare list.
 *   - Selecting the active value again clears it, so "all" is always reachable
 *     without a separate control.
 *
 * The menu flips upward when there is no room below, and closes on Escape or an
 * outside click, so it is never clipped or left floating.
 */
const FilterDropdown: React.FC<FilterDropdownProps> = ({
  label, options, value, onChange, searchable = true,
  searchPlaceholder = 'Search…', className = '', disabled,
}) => {
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const panel = useAnchoredPanel(300, 240)

  const active = value && value !== 'all'
  const activeLabel = options.find(o => o.value === value)?.label

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? options.filter(o => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)) : options
  }, [options, query])

  const close = () => { setQuery(''); panel.close() }

  useEffect(() => {
    if (!panel.open || !searchable) return
    const id = window.setTimeout(() => searchRef.current?.focus(), 30)
    return () => window.clearTimeout(id)
  }, [panel.open, searchable])

  const choose = (v: string) => {
    onChange(value === v ? 'all' : v)
    close()
  }

  return (
    <div ref={panel.wrapRef} className={`shrink-0 ${className}`}>
      <button
        ref={panel.triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={panel.open}
        aria-label={`Filter by ${label.toLowerCase()}`}
        onClick={panel.toggle}
        className={[
          MENU_TRIGGER_BASE,
          active ? MENU_TRIGGER_ACTIVE : MENU_TRIGGER_IDLE,
        ].join(' ')}
      >
        <span>{active && activeLabel ? activeLabel : label}</span>
        {/* Exactly ONE indicator per control. */}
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
          role="listbox"
          aria-label={`${label} options`}
          style={panel.panelStyle}
          className={MENU_PANEL}
        >
          {searchable && (
            <div className={MENU_SEARCH_ROW}>
              <Search className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden="true" />
              <input
                ref={searchRef}
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={`Search ${label}`}
                className={MENU_SEARCH_INPUT}
              />
            </div>
          )}
          <div className={MENU_LIST}>
            <button
              type="button"
              role="option"
              aria-selected={!active}
              onClick={() => { onChange('all'); close() }}
              className={menuItemClass(!active)}
            >
              <span className={menuRadioClass(!active)} aria-hidden="true">
                {!active && <Check className="h-2.5 w-2.5 text-primary-400" />}
              </span>
              <span>All</span>
            </button>

            {filtered.map(o => {
              const isActive = value === o.value
              return (
                <button
                  key={o.value}
                  type="button"
role="option"
              aria-selected={isActive}
              data-value={o.value}
              data-label={o.label}
              onClick={() => choose(o.value)}
                  className={menuItemClass(isActive)}
                >
                  <span className={menuRadioClass(isActive)} aria-hidden="true">
                    {isActive && <Check className="h-2.5 w-2.5 text-primary-400" />}
                  </span>
                  <span className="truncate">{o.label}</span>
                  {o.hint && <span className={MENU_HINT}>{o.hint}</span>}
                </button>
              )
            })}

            {filtered.length === 0 && (
              <p className={MENU_EMPTY}>No matches.</p>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}

export default FilterDropdown