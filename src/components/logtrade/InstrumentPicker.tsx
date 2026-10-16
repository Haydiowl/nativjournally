import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Check, Search } from 'lucide-react'
import {
  buildInstrumentGroups,
  filterInstruments,
  INSTRUMENT_CATEGORIES,
  INSTRUMENTS,
  type InstrumentCategory,
} from '../../data/instruments'

const CATALOG_SYMBOLS = new Set(INSTRUMENTS.map(i => i.symbol))

interface InstrumentPickerProps {
  value: string
  onChange: (symbol: string) => void
  journalSymbols?: string[]
  error?: string
  /**
   * Where a search query matches. 'all' spans every category (Log Trade
   * default); 'active-category' keeps results inside the selected tab, which
   * the Position Calculator uses so a Crypto search never surfaces synthetics.
   */
  searchScope?: 'all' | 'active-category'
}

/**
 * Phase 4 §6 — searchable, categorised instrument selector.
 *
 * Category tabs (Currency Pairs / Indices / Crypto / Metals), search over
 * symbol *and* label, a clear selected state, and keyboard support.
 * Free text is still accepted so a symbol outside the catalog can be entered
 * exactly as the user types it — C6 requires the exact visible symbol to be
 * preserved.
 */
const InstrumentPicker: React.FC<InstrumentPickerProps> = ({
  value,
  onChange,
  journalSymbols = [],
  error,
  searchScope = 'all',
}) => {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<InstrumentCategory | 'Your journal'>('Currency Pairs')
  const [activeIndex, setActiveIndex] = useState(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const groups = useMemo(() => buildInstrumentGroups(journalSymbols), [journalSymbols])
  const searching = query.trim() !== ''

  // While searching with scope 'all', results span every category; otherwise
  // only the active tab is shown (search included).
  const visibleGroups = useMemo(() => {
    const filtered = filterInstruments(groups, query)
    if (searching && searchScope === 'all') return filtered
    return filtered.filter(g => g.category === category)
  }, [groups, query, category, searching, searchScope])

  const flat = useMemo(() => visibleGroups.flatMap(g => g.items), [visibleGroups])

  // Tabs offered: the four required categories, plus "Your journal" when needed.
  const tabs = useMemo(() => {
    const t: Array<InstrumentCategory | 'Your journal'> = [...INSTRUMENT_CATEGORIES]
    if (journalSymbols.some(s => !CATALOG_SYMBOLS.has(s))) t.push('Your journal')
    return t
  }, [journalSymbols])

  // Keep the latest onChange in a ref so effects do not re-run (and re-steal
  // focus) on every parent render.
  const onChangeRef = useRef(onChange)
  useEffect(() => { onChangeRef.current = onChange })

  useEffect(() => {
    if (open) searchRef.current?.focus()
  }, [open])

  // Escape must close only this picker, not the whole Log Trade overlay. The
  // overlay listens on document in the bubble phase, so this capture-phase
  // listener runs first and stops the event from reaching it.
  useEffect(() => {
    if (!open) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('keydown', onEsc, true)
    return () => document.removeEventListener('keydown', onEsc, true)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); return }
      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex(i => Math.min(i + 1, flat.length - 1)) }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex(i => Math.max(i - 1, 0)) }
      if (e.key === 'Enter') {
        e.preventDefault()
        const item = flat[activeIndex]
        // Fall back to the raw query so symbols outside the catalog stay enterable.
        const chosen = item ? item.symbol : query.trim() ? query.trim().toUpperCase() : null
        if (chosen) { onChangeRef.current(chosen); setOpen(false); setQuery('') }
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, flat, activeIndex, query])

  useEffect(() => { setActiveIndex(0) }, [query, category])
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const select = (symbol: string) => {
    onChange(symbol)
    setOpen(false)
    setQuery('')
  }

  return (
    <div ref={wrapRef} className="relative">
      <label htmlFor="ml-instrument" className="mb-1.5 block text-sm font-medium text-gray-700">
        Instrument
      </label>

      <button
        id="ml-instrument"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Trading Pair"
        onClick={() => { setOpen(o => !o); setQuery('') }}
        className={[
          'flex w-full items-center justify-between gap-2 rounded-md border bg-elevated px-3 py-2 text-left text-sm transition-colors',
          error ? 'border-red-500' : 'border-line hover:border-gray-400',
          value ? 'text-gray-900' : 'text-gray-500',
        ].join(' ')}
      >
        <span className="truncate">{value || 'Select an instrument'}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
      </button>

      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}

      {open && (
        <div className="absolute z-40 mt-1 w-full overflow-hidden rounded-lg border border-gray-300/20 bg-[#1C1E23] shadow-xl">
          <div className="border-b border-gray-300/15 p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-500" aria-hidden="true" />
              <input
                ref={searchRef}
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search instruments…"
                aria-label="Search instruments"
                className="w-full rounded-md border border-gray-300/25 bg-[#141619] py-1.5 pe-2.5 ps-8 text-[13px] text-[#E5E7EB] placeholder-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>
          </div>

          {/* Category tabs (§6) */}
          <div role="tablist" aria-label="Instrument categories" className="flex gap-1 overflow-x-auto border-b border-gray-300/15 px-2 py-1.5">
            {tabs.map(t => {
              const active = !searching && category === t
              return (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => { setCategory(t); setQuery('') }}
                  className={[
                    'whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                    active
                      ? 'bg-[#2B2F36] text-primary-400'
                      : 'text-[#D1D5DB] hover:bg-[#2B2F36] hover:text-white',
                  ].join(' ')}
                >
                  {t}
                </button>
              )
            })}
          </div>

          <div ref={listRef} role="listbox" aria-label="Instruments" className="max-h-64 overflow-y-auto py-1">
            {flat.length === 0 && (
              <p className="px-3 py-3 text-[13px] text-[#9CA3AF]">
                No catalog match. Press Enter to use “{query.trim().toUpperCase()}”.
              </p>
            )}

            {visibleGroups.map(group => (
              <div key={group.category}>
                {searching && (
                  <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    {group.category}
                  </p>
                )}
                {group.items.map((item, idx) => {
                  const running = flat.indexOf(item)
                  const isActive = running === activeIndex
                  const isSelected = value === item.symbol
                  return (
                    <button
                      key={`${group.category}-${item.symbol}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-active={isActive}
                      onMouseEnter={() => setActiveIndex(running)}
                      onClick={() => select(item.symbol)}
                      className={[
                        'flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] transition-colors',
                        isActive ? 'bg-[#2B2F36] text-white' : 'text-[#E5E7EB] hover:bg-[#2B2F36] hover:text-white',
                      ].join(' ')}
                    >
                      {/* §6 selected state */}
                      {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary-400" aria-hidden="true" />}
                      <span className="font-medium">{item.symbol}</span>
                      <span className="ms-auto truncate text-xs text-[#9CA3AF]">{item.label}</span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default InstrumentPicker
