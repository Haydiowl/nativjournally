import React, { useState, useEffect, useMemo } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import { useApp } from '../../context/AppContext'
import { DATE_PRESETS, presetRange, saveDatePrefs, type ShellDateMode } from '../../store/shellFilters'

interface DateRangeModalProps {
  isOpen: boolean
  onClose: () => void
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const DAY_LETTERS_MON = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const DAY_LETTERS_SUN = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

const iso = (d: Date): string => d.toISOString().slice(0, 10)

const modeTabs: { id: ShellDateMode; label: string }[] = [
  { id: 'closed', label: 'Closed at' },
  { id: 'opened', label: 'Opened at' },
]

const DateRangeModal: React.FC<DateRangeModalProps> = ({ isOpen, onClose }) => {
  const { shellFilters, setShellFilters, settings } = useApp()
  const [mode, setMode] = useState<ShellDateMode>(shellFilters.dateMode)
  const [from, setFrom] = useState(shellFilters.dateFrom)
  const [to, setTo] = useState(shellFilters.dateTo)
  const [preset, setPreset] = useState<string | null>(null)
  const [savePrefs, setSavePrefs] = useState(false)
  const today = useMemo(() => new Date(), [])
  const [viewYear, setViewYear] = useState(today.getFullYear())
  const [viewMonth, setViewMonth] = useState(today.getMonth())

  useEffect(() => {
    if (isOpen) {
      setMode(shellFilters.dateMode)
      setFrom(shellFilters.dateFrom)
      setTo(shellFilters.dateTo)
      setPreset(null)
      setSavePrefs(false)
      const anchor = shellFilters.dateTo || shellFilters.dateFrom
      if (anchor) {
        const d = new Date(`${anchor}T12:00:00`)
        setViewYear(d.getFullYear())
        setViewMonth(d.getMonth())
      } else {
        setViewYear(today.getFullYear())
        setViewMonth(today.getMonth())
      }
    }
  }, [isOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  const weekStartsOn = settings.weekStartsOn
  const dayLetters = weekStartsOn === 1 ? DAY_LETTERS_MON : DAY_LETTERS_SUN

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1)
    const leading = weekStartsOn === 1 ? (first.getDay() + 6) % 7 : first.getDay()
    const days = new Date(viewYear, viewMonth + 1, 0).getDate()
    const arr: (string | null)[] = Array.from({ length: leading }, () => null)
    for (let d = 1; d <= days; d += 1) {
      arr.push(iso(new Date(viewYear, viewMonth, d)))
    }
    return arr
  }, [viewYear, viewMonth, weekStartsOn])

  const pickDay = (day: string) => {
    setPreset(null)
    if (!from || (from && to)) {
      setFrom(day)
      setTo('')
    } else if (day < from) {
      setTo(from)
      setFrom(day)
    } else {
      setTo(day)
    }
  }

  const applyPreset = (id: string) => {
    const range = presetRange(id)
    setFrom(range.from)
    setTo(range.to)
    setPreset(id)
    const d = new Date(`${range.to}T12:00:00`)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth())
  }

  const moveMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth())
  }

  const handleReset = () => {
    setFrom('')
    setTo('')
    setPreset(null)
  }

  const handleSubmit = () => {
    setShellFilters({ dateFrom: from, dateTo: to, dateMode: mode })
    if (savePrefs) saveDatePrefs({ dateFrom: from, dateTo: to, dateMode: mode })
    onClose()
  }

  const rangeLabel = from || to ? `${from || '…'} – ${to || '…'}` : '–'

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Date Range"
      size="lg"
      footer={
        <>
          <Button variant="default" size="sm" onClick={handleReset}>
            Reset
          </Button>
          <Button variant="primary" size="sm" onClick={handleSubmit} className="min-w-28">
            Submit
          </Button>
        </>
      }
    >
      <div className="mb-4 flex w-fit items-center gap-1 rounded-lg bg-elevated p-1" role="tablist" aria-label="Date range basis">
        {modeTabs.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={mode === t.id}
            onClick={() => setMode(t.id)}
            className={[
              'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
              mode === t.id ? 'bg-primary-600/40 text-primary-400' : 'text-gray-600 hover:text-gray-900',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[180px_1fr]">
        <div className="flex flex-row flex-wrap gap-1.5 sm:flex-col" role="group" aria-label="Date presets">
          {DATE_PRESETS.map(p => (
            <button
              key={p.id}
              type="button"
              aria-pressed={preset === p.id}
              onClick={() => applyPreset(p.id)}
              className={[
                'rounded-md px-3 py-2 text-left text-sm font-medium transition-colors',
                preset === p.id
                  ? 'bg-primary-600/40 text-primary-400'
                  : 'text-gray-700 hover:bg-elevated hover:text-gray-900',
              ].join(' ')}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-gray-900">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </p>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => moveMonth(-1)} aria-label="Previous month" className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-elevated hover:text-primary-400">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => moveMonth(1)} aria-label="Next month" className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-elevated hover:text-primary-400">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1" role="grid" aria-label="Calendar">
            {dayLetters.map((d, i) => (
              <div key={i} className="py-1 text-center text-xs font-medium text-gray-500">
                {d}
              </div>
            ))}
            {cells.map((day, i) => {
              if (!day) return <div key={`blank-${i}`} />
              const inRange = Boolean(from && to && day >= from && day <= to)
              const isEdge = day === from || day === to
              return (
                <button
                  key={day}
                  type="button"
                  role="gridcell"
                  aria-selected={isEdge}
                  aria-label={day}
                  onClick={() => pickDay(day)}
                  className={[
                    'flex h-8 items-center justify-center rounded-full text-sm transition-colors',
                    isEdge
                      ? 'bg-primary-600 font-semibold text-white'
                      : inRange
                        ? 'bg-primary-600/20 text-primary-300'
                        : 'text-gray-700 hover:bg-elevated hover:text-gray-900',
                  ].join(' ')}
                >
                  {Number(day.slice(8))}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-2 text-sm">
        <p className="text-gray-700">
          <span className="font-medium text-gray-900">{mode === 'closed' ? 'Closed at' : 'Opened at'}:</span> {rangeLabel}
        </p>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={savePrefs}
            onChange={e => setSavePrefs(e.target.checked)}
            className="h-4 w-4 rounded border-gray-500 text-primary-600 focus:ring-primary-500"
          />
          Save Preferences
        </label>
      </div>
    </Modal>
  )
}

export default DateRangeModal
