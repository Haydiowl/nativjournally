import React, { useState, useRef, useEffect } from 'react'
import { ChevronDown, Check } from 'lucide-react'

interface Option {
  value: string
  label: string
  icon?: React.ReactNode
  disabled?: boolean
}

interface DropdownProps {
  options: Option[]
  value?: string
  onChange?: (value: string) => void
  placeholder?: string
  label?: string
  error?: string
  disabled?: boolean
  trigger?: React.ReactNode
  align?: 'left' | 'right'
}

const Dropdown: React.FC<DropdownProps> = ({
  options,
  value,
  onChange,
  placeholder = 'Select...',
  label,
  error,
  disabled = false,
  trigger,
  align = 'left',
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const selected = options.find(o => o.value === value)

  return (
    <div ref={ref} className="relative w-full">
      {label && <label className="mb-1.5 block text-sm font-medium text-gray-700">{label}</label>}
      {trigger ? (
        <div onClick={() => !disabled && setIsOpen(!isOpen)}>{trigger}</div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen(!isOpen)}
          className={[
            'flex w-full items-center justify-between rounded-md border bg-panel py-2 pl-3 pr-3 text-sm transition-all duration-200',
            'focus:outline-none focus:ring-1',
            'disabled:cursor-not-allowed disabled:opacity-50',
            error ? 'border-red-300 focus:border-red-500 focus:ring-red-500' : 'border-gray-200 focus:border-primary-500 focus:ring-primary-500',
            isOpen ? 'border-primary-500 ring-1 ring-primary-500' : '',
          ].join(' ')}
        >
          <span className={selected ? 'text-gray-900' : 'text-gray-400'}>
            {selected ? selected.label : placeholder}
          </span>
          <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
        </button>
      )}
      {isOpen && (
        <div
          className={[
            'absolute z-50 mt-1 w-full rounded-lg border border-gray-200 bg-panel py-1 shadow-lg',
            'animate-[scaleIn_150ms_ease-out]',
            align === 'right' ? 'right-0' : 'left-0',
          ].join(' ')}
        >
          {options.map(opt => (
            <button
              key={opt.value}
              type="button"
              disabled={opt.disabled}
              onClick={() => {
                onChange?.(opt.value)
                setIsOpen(false)
              }}
              className={[
                'flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors',
                'disabled:cursor-not-allowed disabled:opacity-50',
                opt.value === value
                  ? 'bg-primary-50 text-primary-400'
                  : 'text-gray-700 hover:bg-gray-50',
              ].join(' ')}
            >
              {opt.icon}
              <span className="flex-1">{opt.label}</span>
              {opt.value === value && <Check className="h-4 w-4 text-primary-600" />}
            </button>
          ))}
        </div>
      )}
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  )
}

export default Dropdown