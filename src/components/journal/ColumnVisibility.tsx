import React, { useState, useRef, useEffect } from 'react'
import { Columns3, Check, ChevronDown } from 'lucide-react'
import type { ColumnKey } from '../../hooks/useJournal'

const LABELS: Record<ColumnKey, string> = {
  date: 'Date',
  symbol: 'Symbol',
  side: 'Side',
  quantity: 'Quantity',
  entryPrice: 'Entry Price',
  exitPrice: 'Exit Price',
  pnl: 'P&L',
  pnlPercent: 'P&L %',
  strategy: 'Strategy',
  status: 'Status',
}

interface ColumnVisibilityProps {
  visibleColumns: Record<ColumnKey, boolean>
  onToggle: (key: ColumnKey) => void
}

const ColumnVisibility: React.FC<ColumnVisibilityProps> = ({ visibleColumns, onToggle }) => {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-label="Toggle column visibility"
        aria-expanded={open}
        className="inline-flex h-8 items-center gap-2 rounded-md border border-gray-200 bg-panel px-3 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 hover:text-gray-900"
      >
        <Columns3 className="h-4 w-4" />
        <span className="hidden sm:inline">Columns</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-52 rounded-lg border border-gray-200 bg-panel py-1 shadow-lg animate-[scaleIn_150ms_ease-out]">
          <p className="border-b border-gray-100 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
            Visible columns
          </p>
          {(Object.keys(LABELS) as ColumnKey[]).map(key => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-50"
            >
              <input
                type="checkbox"
                checked={visibleColumns[key]}
                onChange={() => onToggle(key)}
                className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
              />
              <span className="flex-1">{LABELS[key]}</span>
              {visibleColumns[key] && <Check className="h-3.5 w-3.5 text-primary-600" />}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

export default ColumnVisibility
