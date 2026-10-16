import React from 'react'
import { ChevronUp, Plus, X, Clock, CheckCircle2, Circle } from 'lucide-react'
import { OrderRow, uid, formatDateTime } from './types'

interface SectionProps {
  title: string
  open: boolean
  onToggle: () => void
  action?: React.ReactNode
  children: React.ReactNode
}

const Section: React.FC<SectionProps> = ({ title, open, onToggle, action, children }) => (
  <div>
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        <button
          type="button"
          onClick={onToggle}
          aria-label={`${open ? 'Collapse' : 'Expand'} ${title}`}
          aria-expanded={open}
          className="flex h-5 w-5 items-center justify-center rounded-full bg-gray-700 text-gray-300 transition-colors hover:bg-gray-600"
        >
          <ChevronUp className={`h-3 w-3 transition-transform ${open ? '' : 'rotate-180'}`} />
        </button>
      </div>
      {action}
    </div>
    {open && <div className="mt-3">{children}</div>}
  </div>
)

const AddButton: React.FC<{ onClick: () => void; label?: string }> = ({ onClick, label = '+Add' }) => (
  <button
    type="button"
    onClick={onClick}
    className="h-7 rounded-full bg-gray-900 px-3 text-xs font-semibold text-gray-50 transition-colors hover:bg-gray-700"
  >
    {label}
  </button>
)

interface DateTimeCellProps {
  live: boolean
  at?: string
  onToggle: () => void
}

const DateTimeCell: React.FC<DateTimeCellProps> = ({ live, at, onToggle }) => (
  <div className="flex items-center gap-2">
    <button
      type="button"
      onClick={onToggle}
      aria-label={live ? 'Set date and time to pending' : 'Set date and time to now'}
      className="flex h-7 w-7 items-center justify-center rounded bg-blue-600/20 text-blue-500 transition-colors hover:bg-blue-600/30"
    >
      <Clock className="h-3.5 w-3.5" />
    </button>
    {live ? (
      <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500" />
    ) : (
      <Circle className="h-4 w-4 shrink-0 text-blue-500" />
    )}
    <span className={`whitespace-nowrap text-sm font-medium ${live ? 'text-green-500' : 'text-blue-500'}`}>
      {live && at ? formatDateTime(at) : 'Pending'}
    </span>
  </div>
)

const inputClass =
  'w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'

interface OrdersTabProps {
  entries: OrderRow[]
  onEntriesChange: (rows: OrderRow[]) => void
  targets: OrderRow[]
  onTargetsChange: (rows: OrderRow[]) => void
  stopLoss: OrderRow
  onStopLossChange: (row: OrderRow) => void
  closes: OrderRow[]
  onClosesChange: (rows: OrderRow[]) => void
  collapsed: Record<string, boolean>
  onToggleCollapse: (key: string) => void
  errors: Record<string, string>
}

const OrdersTab: React.FC<OrdersTabProps> = ({
  entries,
  onEntriesChange,
  targets,
  onTargetsChange,
  stopLoss,
  onStopLossChange,
  closes,
  onClosesChange,
  collapsed,
  onToggleCollapse,
  errors,
}) => {
  const updateRow = (rows: OrderRow[], id: string, patch: Partial<OrderRow>, cb: (rows: OrderRow[]) => void) =>
    cb(rows.map(r => (r.id === id ? { ...r, ...patch } : r)))

  const removeRow = (rows: OrderRow[], id: string, cb: (rows: OrderRow[]) => void) =>
    cb(rows.filter(r => r.id !== id))

  const makeRow = (price = '', amount = ''): OrderRow => ({
    id: uid(),
    price,
    amount,
    live: false,
  })

  return (
    <div className="space-y-6">
      <Section
        title="Entries"
        open={!collapsed.entries}
        onToggle={() => onToggleCollapse('entries')}
        action={<AddButton onClick={() => onEntriesChange([...entries, makeRow('0', '0')])} />}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_1.4fr]">
          <span className="text-xs font-medium text-gray-500">Price</span>
          <span className="text-xs font-medium text-gray-500">Amount</span>
          <span className="text-xs font-medium text-gray-500">Date &amp; Time</span>
        </div>
        <div className="mt-2 space-y-3">
          {entries.map((row, i) => (
            <div key={row.id} className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_1fr_1.4fr]">
              <div>
                <input
                  type="number"
                  step="any"
                  value={row.price}
                  placeholder="0"
                  aria-label={`Entry ${i + 1} price`}
                  onChange={e => updateRow(entries, row.id, { price: e.target.value }, onEntriesChange)}
                  className={`${inputClass} ${errors.entryPrice && i === 0 ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`}
                />
                {errors.entryPrice && i === 0 && <p className="mt-1 text-xs text-red-500">{errors.entryPrice}</p>}
              </div>
              <div>
                <input
                  type="number"
                  step="any"
                  value={row.amount}
                  placeholder="0"
                  aria-label={`Entry ${i + 1} amount`}
                  onChange={e => updateRow(entries, row.id, { amount: e.target.value }, onEntriesChange)}
                  className={`${inputClass} ${errors.entryAmount && i === 0 ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`}
                />
                {errors.entryAmount && i === 0 && <p className="mt-1 text-xs text-red-500">{errors.entryAmount}</p>}
              </div>
              <div className="flex items-center justify-between gap-2">
                <DateTimeCell
                  live={row.live}
                  at={row.at}
                  onToggle={() =>
                    updateRow(
                      entries,
                      row.id,
                      row.live ? { live: false } : { live: true, at: new Date().toISOString() },
                      onEntriesChange
                    )
                  }
                />
                {entries.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove entry ${i + 1}`}
                    onClick={() => removeRow(entries, row.id, onEntriesChange)}
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gray-700 text-gray-300 hover:bg-gray-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="Targets"
        open={!collapsed.targets}
        onToggle={() => onToggleCollapse('targets')}
        action={<AddButton onClick={() => onTargetsChange([...targets, makeRow()])} />}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_1.4fr]">
          <span className="text-xs font-medium text-gray-500">Price</span>
          <span className="text-xs font-medium text-gray-500">Amount</span>
          <span className="text-xs font-medium text-gray-500">Date &amp; Time</span>
        </div>
        <div className="mt-2 space-y-3">
          {targets.map((row, i) => (
            <div key={row.id} className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_1fr_1.4fr]">
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">$</span>
                <input
                  type="number"
                  step="any"
                  value={row.price}
                  placeholder="0"
                  aria-label={`Target ${i + 1} price`}
                  onChange={e => updateRow(targets, row.id, { price: e.target.value }, onTargetsChange)}
                  className={`${inputClass} pl-7`}
                />
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  value={row.amount}
                  placeholder="0"
                  aria-label={`Target ${i + 1} amount`}
                  onChange={e => updateRow(targets, row.id, { amount: e.target.value }, onTargetsChange)}
                  className={`${inputClass} pr-10`}
                />
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-blue-500">
                  PRO
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <DateTimeCell
                  live={row.live}
                  at={row.at}
                  onToggle={() =>
                    updateRow(
                      targets,
                      row.id,
                      row.live ? { live: false } : { live: true, at: new Date().toISOString() },
                      onTargetsChange
                    )
                  }
                />
                <button
                  type="button"
                  aria-label={`Remove target ${i + 1}`}
                  onClick={() => removeRow(targets, row.id, onTargetsChange)}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gray-700 text-gray-300 hover:bg-gray-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="Stoploss"
        open={!collapsed.stoploss}
        onToggle={() => onToggleCollapse('stoploss')}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <span className="text-xs font-medium text-gray-500">Price</span>
          <span className="text-xs font-medium text-gray-500">Date &amp; Time</span>
        </div>
        <div className="mt-2 grid grid-cols-1 items-center gap-3 sm:grid-cols-2">
          <input
            type="number"
            step="any"
            value={stopLoss.price}
            placeholder="0"
            aria-label="Stoploss price"
            onChange={e => onStopLossChange({ ...stopLoss, price: e.target.value })}
            className={inputClass}
          />
          <DateTimeCell
            live={stopLoss.live}
            at={stopLoss.at}
            onToggle={() =>
              onStopLossChange(
                stopLoss.live
                  ? { ...stopLoss, live: false }
                  : { ...stopLoss, live: true, at: new Date().toISOString() }
              )
            }
          />
        </div>
      </Section>

      <Section
        title="Manual closes"
        open={!collapsed.closes}
        onToggle={() => onToggleCollapse('closes')}
        action={<AddButton onClick={() => onClosesChange([...closes, makeRow()])} />}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_1.4fr]">
          <span className="text-xs font-medium text-gray-500">Price</span>
          <span className="text-xs font-medium text-gray-500">Amount</span>
          <span className="text-xs font-medium text-gray-500">Date &amp; Time</span>
        </div>
        <div className="mt-2 space-y-3">
          {closes.map((row, i) => (
            <div key={row.id} className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_1fr_1.4fr]">
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">$</span>
                <input
                  type="number"
                  step="any"
                  value={row.price}
                  placeholder="0"
                  aria-label={`Manual close ${i + 1} price`}
                  onChange={e => updateRow(closes, row.id, { price: e.target.value }, onClosesChange)}
                  className={`${inputClass} pl-7`}
                />
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  value={row.amount}
                  placeholder="0"
                  aria-label={`Manual close ${i + 1} amount`}
                  onChange={e => updateRow(closes, row.id, { amount: e.target.value }, onClosesChange)}
                  className={`${inputClass} pr-10`}
                />
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-blue-500">
                  PRO
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <DateTimeCell
                  live={row.live}
                  at={row.at}
                  onToggle={() =>
                    updateRow(
                      closes,
                      row.id,
                      row.live ? { live: false } : { live: true, at: new Date().toISOString() },
                      onClosesChange
                    )
                  }
                />
                <button
                  type="button"
                  aria-label={`Remove manual close ${i + 1}`}
                  onClick={() => removeRow(closes, row.id, onClosesChange)}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gray-700 text-gray-300 hover:bg-gray-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </Section>
    </div>
  )
}

export default OrdersTab
