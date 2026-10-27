import React from 'react'
import { BellRing, TrendingUp, TrendingDown, Zap, Pencil, Trash2 } from 'lucide-react'
import Button from '../ui/Button'
import type { PriceAlert } from '../../store/useTradeStore'
import { alertStatus } from '../../store/useTradeStore'
import type { AlertStatus } from '../../lib/alertEngine'
import { formatRelativeTime } from '../../utils/formatTime'

const money = (v: number): string =>
  `$${v >= 1000 ? v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v.toFixed(5)}`

/** Prices are shown at a precision that suits the instrument, not raw floats. */
const price = (v: number): string =>
  v >= 1000 ? v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : v >= 10 ? v.toFixed(3)
      : v.toFixed(5)

const STATUS_STYLES: Record<AlertStatus, string> = {
  active: 'bg-green-600/15 text-green-600',
  triggered: 'bg-primary-600/20 text-primary-400',
  disabled: 'bg-elevated text-gray-500',
}

interface AlertsTableProps {
  alerts: PriceAlert[]
  lastPriceFor: (pair: string) => { price: number; at: string; provenance: string } | null
  provenanceLabel: Record<string, string>
  onEdit: (alert: PriceAlert) => void
  onDelete: (alert: PriceAlert) => void
  onToggle: (alert: PriceAlert) => void
  onReset: (alert: PriceAlert) => void
}

/** Compact horizontal table following the All Trades pattern (§5). */
const AlertsTable: React.FC<AlertsTableProps> = ({
  alerts, lastPriceFor, provenanceLabel, onEdit, onDelete, onToggle, onReset,
}) => (
  <div className="overflow-x-auto">
    <table className="w-full min-w-[720px] border-collapse text-sm" data-testid="alerts-table">
      <thead className="border-b border-line bg-elevated/40">
        <tr>
          {['Pair', 'Condition', 'Target price', 'Current status', 'Created', 'Actions'].map(h => (
            <th
              key={h}
              scope="col"
              className="whitespace-nowrap px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500"
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line/60">
        {alerts.map(a => {
          const status = alertStatus(a)
          const last = lastPriceFor(a.pair)
          return (
            <tr key={a.id} data-testid="alert-row" className="transition-colors hover:bg-elevated/60">
              <td className="whitespace-nowrap px-3 py-2 font-semibold text-gray-900">{a.pair}</td>
              <td className="whitespace-nowrap px-3 py-2">
                <span className={`inline-flex items-center gap-1 text-xs ${a.trigger === 'above' ? 'text-green-600' : 'text-red-600'}`}>
                  {a.trigger === 'above'
                    ? <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                    : <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />}
                  Crosses {a.trigger}
                </span>
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-xs tabular-nums text-gray-600">{money(a.price)}</td>
              <td className="whitespace-nowrap px-3 py-2">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[status]}`}>
                  <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                  {status === 'active' ? 'Active' : status === 'triggered' ? 'Triggered' : 'Disabled'}
                </span>
                {last && (
                  <span className="mt-0.5 block text-[11px] text-gray-500" title={provenanceLabel[last.provenance]}>
                    Last {price(last.price)} · {provenanceLabel[last.provenance]}
                  </span>
                )}
                {status === 'triggered' && a.triggeredAt && (
                  <span className="mt-0.5 block text-[11px] text-primary-400">
                    Fired {formatRelativeTime(a.triggeredAt)}
                  </span>
                )}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-xs text-gray-500">
                {formatRelativeTime(a.createdAt)}
                {a.notes && <span className="mt-0.5 block max-w-[16rem] truncate text-[11px] text-gray-500" title={a.notes}>{a.notes}</span>}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-right">
                <div className="flex items-center justify-end gap-1">
                  {status === 'triggered' ? (
                    <button
                      type="button"
                      onClick={() => onReset(a)}
                      aria-label={`Reset ${a.pair} alert`}
                      title="Re-arm this alert"
                      className="rounded p-1.5 text-gray-500 transition-colors hover:bg-elevated hover:text-primary-400"
                    >
                      <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onToggle(a)}
                      aria-label={`${status === 'active' ? 'Pause' : 'Resume'} ${a.pair} alert`}
                      title={status === 'active' ? 'Pause' : 'Resume'}
                      className="rounded p-1.5 text-gray-500 transition-colors hover:bg-elevated hover:text-gray-900"
                    >
                      <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEdit(a)}
                    aria-label={`Edit ${a.pair} alert`}
                    title="Edit"
                    className="rounded p-1.5 text-gray-500 transition-colors hover:bg-elevated hover:text-gray-900"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(a)}
                    aria-label={`Delete ${a.pair} alert`}
                    title="Delete"
                    className="rounded p-1.5 text-gray-500 transition-colors hover:bg-red-600/10 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  </div>
)

/**
 * Illustrated empty state (§2).
 *
 * Matches the house style established by `TradesEmptyState`: a large muted
 * glyph with small coloured tiles layered over it, then a title, one line of
 * explanation and the primary action.
 */
export const AlertsEmptyState: React.FC<{ onAddAlert: () => void }> = ({ onAddAlert }) => (
  <div className="flex flex-col items-center px-4 py-16 text-center">
    <div className="relative mx-auto h-40 w-44" aria-hidden="true">
      <BellRing className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 text-gray-600" strokeWidth={1.25} />
      <span className="absolute left-4 top-12 flex h-8 w-8 items-center justify-center rounded-md bg-red-500 text-white shadow-lg">
        <TrendingDown className="h-4 w-4" />
      </span>
      <span className="absolute left-12 top-4 flex h-6 w-6 items-center justify-center rounded bg-emerald-500 text-white shadow-lg">
        <TrendingUp className="h-3.5 w-3.5" />
      </span>
      <span className="absolute bottom-10 left-[40%] flex h-8 w-8 items-center justify-center rounded-md bg-amber-500 text-white shadow-lg">
        <Zap className="h-4 w-4" />
      </span>
      <span className="absolute bottom-4 left-[46%] h-3.5 w-3.5 rounded-full bg-fuchsia-500 shadow-lg" />
      <span className="absolute right-4 top-8 flex h-7 w-7 items-center justify-center rounded bg-primary-500 text-white shadow-lg">
        <BellRing className="h-3.5 w-3.5" />
      </span>
      <span className="absolute right-1 top-20 flex h-6 w-6 items-center justify-center rounded bg-elevated text-primary-400 shadow-lg">
        <TrendingUp className="h-3 w-3" />
      </span>
    </div>
    <h2 className="mt-6 text-xl font-semibold text-gray-900">No alerts yet</h2>
    <p className="mt-2 max-w-md text-sm text-gray-500">
      Set a price level and we&apos;ll let you know the moment it is crossed.
      Alerts are stored on this device.
    </p>
    <Button variant="primary" size="md" onClick={onAddAlert} className="mt-5">
      Add Alert
    </Button>
  </div>
)

export default AlertsTable