import React from 'react'
import DarkSelect, { type DarkSelectOption } from './DarkSelect'

interface Option {
  value: string
  label: string
  disabled?: boolean
  hint?: string
  group?: string
}

/**
 * Backwards-compatible wrapper over the shared dark dropdown (Phase 1 §5).
 *
 * The component keeps its original public API and DOM id so existing callers
 * and tests are unaffected; the native `<select>` is replaced by DarkSelect,
 * which guarantees a dark menu with light text instead of the OS default.
 */
const Select = ({
  options,
  placeholder,
  error = false,
  variant = 'default',
  label,
  id,
  className = '',
  size = 'md',
  value,
  onChange,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  ...rest
}: {
  options: Option[]
  placeholder?: string
  error?: boolean | string
  variant?: 'default' | 'filled'
  label?: string
  id?: string
  className?: string
  size?: 'sm' | 'md' | 'lg'
  value?: string | number
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void
  'aria-label'?: string
  'aria-describedby'?: string
  [key: string]: unknown
}) => {
  const hasError = !!error
  const bgClass = variant === 'filled' ? 'bg-gray-100' : ''

  // Callers historically received a change event, so keep that contract.
  const handleChange = (next: string) => {
    onChange?.({
      target: { value: next },
      currentTarget: { value: next },
    } as unknown as React.ChangeEvent<HTMLSelectElement>)
  }

  return (
    <div className="w-full">
      <DarkSelect
        id={id}
        label={label}
        aria-label={ariaLabel ?? label}
        aria-describedby={ariaDescribedBy}
        value={String(value ?? '')}
        options={options as DarkSelectOption[]}
        onChange={handleChange}
        placeholder={placeholder}
        size={size}
        className={[
          hasError ? 'border-red-500' : '',
          bgClass,
          className,
        ].join(' ')}
      />
      {typeof error === 'string' && error && (
        <p className="mt-1 text-xs text-red-500">{error}</p>
      )}
    </div>
  )
}

export default Select
