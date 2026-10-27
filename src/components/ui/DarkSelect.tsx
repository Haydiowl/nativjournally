import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Check } from 'lucide-react'

export interface DarkSelectOption {
  value: string
  label: string
  disabled?: boolean
  /** Optional right-aligned hint (e.g. a unit). */
  hint?: string
  group?: string
}

interface DarkSelectProps {
  id?: string
  /** Visible label rendered above the trigger. */
  label?: React.ReactNode
  value: string
  options: DarkSelectOption[]
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  /** Extra classes for the trigger. */
  className?: string
  /** Size the control to its content instead of filling its parent (toolbars). */
  inline?: boolean
  /**
   * Control height. Phase 2 §3 requires the dropdown to match adjacent buttons
   * exactly, so the trigger uses a fixed height instead of padding-derived height.
   */
  size?: 'sm' | 'md' | 'lg'
  'aria-label'?: string
  'aria-describedby'?: string
  'data-testid'?: string
}

const sizeClasses = {
  sm: 'h-8 text-[13px]',
  md: 'h-9 text-sm',
  lg: 'h-10 text-sm',
} as const

/**
 * Shared dark dropdown (Phase 1 §5).
 *
 * Replaces every native `<select>` in the application. A native select's popup
 * is drawn by the OS, so on macOS/Chrome it renders white with black text no
 * matter how the trigger is styled -- which is exactly the inconsistent
 * behaviour this component removes. This is a listbox: dark surface, light text,
 * dark hover, keyboard operable, and it closes on outside click and Escape.
 */
const DarkSelect: React.FC<DarkSelectProps> = ({
  id,
  label,
  value,
  options,
  onChange,
  placeholder = 'Select…',
  disabled,
  className = '',
  inline = false,
  size = 'md',
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  'data-testid': testId,
}) => {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const enabledOptions = useMemo(() => options.filter(o => !o.disabled), [options])
  const selected = options.find(o => o.value === value)

  const listId = `${id ?? 'ds'}-listbox`

  const close = (returnFocus = true) => {
    setOpen(false)
    if (returnFocus) triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) close(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex(i => Math.min(i + 1, enabledOptions.length - 1)) }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex(i => Math.max(i - 1, 0)) }
      if (e.key === 'Home') { e.preventDefault(); setActiveIndex(0) }
      if (e.key === 'End') { e.preventDefault(); setActiveIndex(enabledOptions.length - 1) }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        const opt = enabledOptions[activeIndex]
        if (opt) { onChange(opt.value); close() }
      }
      if (e.key === 'Tab') close(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, enabledOptions, activeIndex, onChange])

  useEffect(() => {
    if (open) setActiveIndex(Math.max(0, enabledOptions.findIndex(o => o.value === value)))
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, open])

  const groups = useMemo(() => {
    const map = new Map<string, DarkSelectOption[]>()
    for (const o of options) {
      const key = o.group ?? ''
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(o)
    }
    return Array.from(map.entries())
  }, [options])

  return (
    <div ref={wrapRef} className={inline ? 'relative w-auto' : 'relative w-full'}>
      {label && (
        <span className="mb-1.5 block text-sm font-medium text-gray-700">{label}</span>
      )}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-disabled={disabled || undefined}
        data-testid={testId}
        disabled={disabled}
        onClick={() => !disabled && setOpen(o => !o)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(true) }
        }}
        className={[
          'flex items-center justify-between gap-2 rounded-md border border-line bg-elevated px-3',
          // Fixed heights (not padding-derived) so they can match Button exactly.
          sizeClasses[size],
          inline ? 'w-auto' : 'w-full',
          'text-left text-gray-900 transition-colors',
          'hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
          'disabled:cursor-not-allowed disabled:opacity-50',
          className,
        ].join(' ')}
      >
        <span className={selected ? 'truncate' : 'truncate text-gray-500'}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={listId}
          ref={listRef}
          role="listbox"
          aria-label={typeof label === 'string' ? label : ariaLabel}
          // §5: the menu surface is always dark with light text, whatever the
          // surrounding theme -- this is the whole point of the component.
          className={[
            'absolute z-50 mt-1 max-h-64 overscroll-contain overflow-y-auto',
            'rounded-md border border-gray-300/20 bg-[#1C1E23] py-1 shadow-xl',
            inline ? 'min-w-full' : 'w-full',
          ].join(' ')}
        >
          {options.length === 0 && <p className="px-3 py-2 text-sm text-[#9CA3AF]">No options</p>}
          {groups.map(([group, items]) => (
            <div key={group || 'default'}>
              {group && (
                <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  {group}
                </p>
              )}
              {items.map(item => {
                const idx = enabledOptions.indexOf(item)
                const isActive = idx === activeIndex && !item.disabled
                const isSelected = value === item.value
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-active={isActive}
                    disabled={item.disabled}
                    onMouseEnter={() => !item.disabled && setActiveIndex(idx)}
                    onClick={() => { if (!item.disabled) { onChange(item.value); close() } }}
                    className={[
                      'flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm transition-colors',
                      // Dark surface + light text, dark hover -- never white/light-gray.
                      isActive ? 'bg-[#2B2F36] text-white' : 'text-[#E5E7EB] hover:bg-[#2B2F36] hover:text-white',
                      item.disabled ? 'cursor-not-allowed opacity-40' : '',
                    ].join(' ')}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary-400" aria-hidden="true" />}
                    <span className="truncate">{item.label}</span>
                    {item.hint && (
                      <span className="ms-auto shrink-0 text-xs text-[#9CA3AF]">{item.hint}</span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default DarkSelect