import SectionHeader from '../ui/SectionHeader'
import React from 'react'

/** Compact two-option segmented control used for Forex/Futures and %/Fixed. */
export const Segmented = <T extends string>({
  label,
  value,
  options,
  onChange,
  name,
  hideLabel = false,
}: {
  label: string
  hideLabel?: boolean
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (value: T) => void
  name: string
}) => (
  <div>
    <span className="mb-1.5 block text-xs font-medium text-gray-600">{label}</span>
    <div role="radiogroup" aria-label={label} className="inline-flex w-full rounded-md border border-line bg-elevated p-0.5">
      {options.map(o => {
        const active = value === o.value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={[
              'flex-1 rounded-[5px] px-3 py-1.5 text-[13px] font-medium transition-colors',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
              active ? 'bg-primary-600/20 text-primary-400' : 'text-gray-600 hover:text-gray-900',
            ].join(' ')}
          >
            {o.label}
          </button>
        )
      })}
      <input type="hidden" name={name} value={value} />
    </div>
  </div>
)

/** Labelled numeric input with inline validation messaging (§28/§44). */
export const NumberField = ({
  id,
  label,
  value,
  onChange,
  step = 'any',
  min = 0,
  placeholder,
  prefix,
  error,
  hint,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  step?: string
  min?: number
  placeholder?: string
  prefix?: string
  error?: string
  hint?: string
}) => {
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-gray-600">
        {label}
      </label>
      <div className="relative">
        {prefix && (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-gray-500">
            {prefix}
          </span>
        )}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step={step}
          min={min}
          value={value}
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          onChange={e => onChange(e.target.value)}
          className={[
            'w-full rounded-md border bg-elevated py-2 text-[13px] text-gray-900 placeholder-gray-500',
            'focus:outline-none focus:ring-1',
            prefix ? 'pl-7 pr-3' : 'px-3',
            error
              ? 'border-red-500 focus:border-red-500 focus:ring-red-500'
              : 'border-line focus:border-primary-500 focus:ring-primary-500',
          ].join(' ')}
        />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-1 text-[11px] text-red-500">{error}</p>
      ) : hint ? (
        <p id={hintId} className="mt-1 text-[11px] text-gray-500">{hint}</p>
      ) : null}
    </div>
  )
}

/** Small labelled card wrapper (§39 — compact, restrained radius). */
export const Panel = ({
  title,
  children,
  className = '',
  actions,
}: {
  title?: React.ReactNode
  children: React.ReactNode
  className?: string
  actions?: React.ReactNode
}) => (
  <section className={`rounded-lg border border-gray-200 bg-panel ${className}`}>
    {/* Phase 1 §5 — shared section header pattern (heading + subtle divider). */}
    {title && (
      <div className="px-4 pt-3">
        <SectionHeader heading={<span className="text-[13px]">{title}</span>} actions={actions} />
      </div>
    )}
    <div className="p-4 pt-0">{children}</div>
  </section>
)
