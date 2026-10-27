import React, { useEffect, useState } from 'react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import { useAdminStore } from '../../store/adminStore'
import { formatAdminDay, resolveAdminRange, type AdminRange, type AdminRangePreset } from '../../lib/admin/range'

const presets: { id: AdminRangePreset; label: string }[] = [
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: 'custom', label: 'Custom' },
]

interface AdminDateBarProps {
  /** Currently resolved (or last resolved) range, for the caption. */
  range: AdminRange | null
  /** Clicking the Custom pill always opens the range modal (for edit + apply). */
  onCustomClick: () => void
  /** True while the custom modal is open (switches the pill to pressed state). */
  customDialogOpen: boolean
}

/**
 * Admin date-range filter (PRD Phase 1 §5).
 *
 * Same pill-row pattern as the Dashboard statistics-range control, and the
 * Custom entry reuses the shared Modal + Input components in the same spirit
 * as the shell's DateRangeModal. All range math lives in `lib/admin/range`
 * (tested), so every metric below refetches against one resolved window.
 */
const AdminDateBar: React.FC<AdminDateBarProps> = ({ range, onCustomClick, customDialogOpen }) => {
  const filters = useAdminStore(s => s.filters)
  const setPreset = useAdminStore(s => s.setPreset)

  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      <div
        className="flex flex-wrap items-center gap-1 rounded-lg border border-gray-200 bg-panel p-1"
        role="tablist"
        aria-label="Admin date range"
      >
        {presets.map(p => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={(filters.preset === p.id && p.id !== 'custom') || (p.id === 'custom' && (customDialogOpen || filters.preset === 'custom'))}
            onClick={() => (p.id === 'custom' ? onCustomClick() : setPreset(p.id))}
            className={[
              'rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
              (filters.preset === p.id && p.id !== 'custom') || (p.id === 'custom' && (customDialogOpen || filters.preset === 'custom'))
                ? 'bg-elevated text-gray-900'
                : 'text-gray-600 hover:text-gray-900',
            ].join(' ')}
          >
            {p.label}
          </button>
        ))}
      </div>
      <p className="min-w-0 text-xs text-gray-500">
        {range
          ? `${range.label} UTC · compared with the previous ${range.spanDays}-day period`
          : 'Select a date range'}
      </p>
    </div>
  )
}

/**
 * Custom-range dialog. Apply resolves + validates via `resolveAdminRange`
 * (span cap, ordering, malformed dates) before persisting anywhere.
 */
export const AdminCustomRangeModal: React.FC<{
  isOpen: boolean
  onClose: () => void
}> = ({ isOpen, onClose }) => {
  const filters = useAdminStore(s => s.filters)
  const setCustom = useAdminStore(s => s.setCustom)
  const setPreset = useAdminStore(s => s.setPreset)

  const [from, setFrom] = useState(filters.customFrom)
  const [to, setTo] = useState(filters.customTo)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen) {
      setFrom(filters.customFrom)
      setTo(filters.customTo)
      setError(null)
    }
  }, [isOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  const preview = resolveAdminRange('custom', { from, to })

  const handleApply = () => {
    if (!preview.ok) {
      setError(preview.error)
      return
    }
    setCustom(from, to)
    setPreset('custom')
    onClose()
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Custom date range"
      size="sm"
      footer={
        <>
          <Button variant="default" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={handleApply} className="min-w-24">
            Apply
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 sm:flex-row">
        <Input
          id="admin-range-from"
          label="From"
          type="date"
          value={from}
          onChange={e => { setFrom(e.target.value); setError(null) }}
          isError={!!error}
        />
        <Input
          id="admin-range-to"
          label="To"
          type="date"
          value={to}
          onChange={e => { setTo(e.target.value); setError(null) }}
          isError={!!error}
        />
      </div>
      {error ? (
        <p className="mt-3 text-xs text-red-500">{error}</p>
      ) : preview.ok && preview.range ? (
        <p className="mt-3 text-xs text-gray-600">
          {formatAdminDay(from)} – {formatAdminDay(to)} · {preview.range.spanDays} days · UTC
          <span className="mt-0.5 block text-gray-500">
            Compared with the previous {preview.range.spanDays}-day period.
          </span>
        </p>
      ) : (
        <p className="mt-3 text-xs text-gray-500">
          Both dates are required (at most 366 days). Ranges are evaluated in UTC.
        </p>
      )}
    </Modal>
  )
}

export default AdminDateBar
