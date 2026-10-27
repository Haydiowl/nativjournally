import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronDown, Search, Check } from 'lucide-react'

export interface SelectOption {
  value: string
  label: string
  /** Optional right-aligned hint shown in the list. */
  hint?: string
  group?: string
  /** Hidden extra search terms (e.g. recognised aliases) matched but not shown. */
  keywords?: string
}

interface SearchableSelectProps {
  id: string
  label: string
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  placeholder?: string
  /** Shown under the control when nothing is selected or a conversion applies. */
  describedByText?: string
}

/**
 * Keyboard-accessible searchable select used for Forex instruments and futures
 * contracts (§7/§21/§44).
 *
 * Implements the listbox pattern: the trigger toggles the list, Arrow keys move
 * the active option, Enter selects, Escape closes and returns focus to the
 * trigger. The selected option is marked with `aria-selected` and a check icon
 * so state is not conveyed by colour alone.
 */
const SearchableSelect: React.FC<SearchableSelectProps> = ({
  id,
  label,
  value,
  options,
  onChange,
  placeholder = 'Select…',
  describedByText,
}) => {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  // Flip the panel above the trigger when there is not enough room below, so
  // the list never runs off the bottom of a small screen (§40).
  const [dropUp, setDropUp] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listId = `${id}-listbox`
  const hintId = `${id}-hint`
  const searchId = `${id}-search`

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      o =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        (o.keywords ? o.keywords.toLowerCase().includes(q) : false) ||
        (o.hint ? o.hint.toLowerCase().includes(q) : false)
    )
  }, [options, query])

  const groups = useMemo(() => {
    const map = new Map<string, SelectOption[]>()
    for (const o of filtered) {
      const key = o.group ?? ''
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(o)
    }
    return Array.from(map.entries())
  }, [filtered])

  const selected = options.find(o => o.value === value)

  const close = (returnFocus = true) => {
    setOpen(false)
    setQuery('')
    if (returnFocus) triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const el = wrapRef.current
    if (el) {
      const rect = el.getBoundingClientRect()
      const needed = 260
      setDropUp(window.innerHeight - rect.bottom < needed && rect.top > needed)
    }
    inputRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    const onResize = () => {
      const el = wrapRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      setDropUp(window.innerHeight - rect.bottom < 260 && rect.top > 260)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) close(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex(i => Math.min(i + 1, filtered.length - 1)) }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex(i => Math.max(i - 1, 0)) }
      if (e.key === 'Enter') {
        e.preventDefault()
        const opt = filtered[activeIndex]
        if (opt) { onChange(opt.value); close() }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, filtered, activeIndex, onChange])

  useEffect(() => { setActiveIndex(0) }, [query])
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  return (
    <div ref={wrapRef} className="relative">
      <span id={`${id}-label`} className="mb-1.5 block text-xs font-medium text-gray-600">
        {label}
      </span>

      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={`${id}-label ${id}`}
        aria-describedby={describedByText ? hintId : undefined}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(true) }
        }}
        className="flex w-full items-center justify-between gap-2 rounded-md border border-line bg-elevated px-3 py-2 text-left text-[13px] text-gray-900 transition-colors hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
      >
        <span className="truncate">{selected ? selected.label : placeholder}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
      </button>

      {describedByText && (
        <p id={hintId} className="mt-1 text-[11px] text-gray-500">
          {describedByText}
        </p>
      )}

      {open && (
        <div
          className={[
            'absolute z-40 w-full overflow-hidden rounded-lg border border-gray-300/20 bg-[#1C1E23] shadow-xl',
            dropUp ? 'bottom-full mb-1' : 'top-full mt-1',
          ].join(' ')}
        >
          <div className="border-b border-gray-300/15 p-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-500" aria-hidden="true" />
              <input
                ref={inputRef}
                id={searchId}
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search…"
                aria-label={`Search ${label}`}
                className="w-full rounded-md border border-gray-300/25 bg-[#141619] py-1.5 pe-2 ps-8 text-[13px] text-[#E5E7EB] placeholder-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>
          </div>

          <div ref={listRef} id={listId} role="listbox" aria-labelledby={`${id}-label`} className="max-h-[min(14rem,45vh)] overflow-y-auto overscroll-contain py-1">
            {filtered.length === 0 && (
              <p className="px-3 py-3 text-[13px] text-[#9CA3AF]">No matches.</p>
            )}
            {groups.map(([group, items]) => (
              <div key={group || 'default'}>
                {group && (
                  <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    {group}
                  </p>
                )}
                {items.map(item => {
                  const idx = filtered.indexOf(item)
                  const isActive = idx === activeIndex
                  const isSelected = value === item.value
                  return (
                    <button
                      key={item.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-active={isActive}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => { onChange(item.value); close() }}
                      className={[
                        'flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] transition-colors',
                        isActive ? 'bg-[#2B2F36] text-white' : 'text-[#E5E7EB] hover:bg-[#2B2F36] hover:text-white',
                      ].join(' ')}
                    >
                      {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary-400" aria-hidden="true" />}
                      <span className="truncate">{item.label}</span>
                      {item.hint && <span className="ms-auto shrink-0 text-[11px] text-[#9CA3AF]">{item.hint}</span>}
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

export default SearchableSelect
