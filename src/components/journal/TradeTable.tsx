import React from 'react'
import { ArrowUp, ArrowDown, ArrowUpDown, Eye, Copy, Trash2 } from 'lucide-react'
import type { Trade } from '../../data/trades'
import type { SortField, SortDirection, ColumnKey } from '../../hooks/useJournal'
import { formatPrice, formatPriceUsd } from '../../lib/formatPrice'

interface ColumnDef {
  key: ColumnKey
  label: string
  align?: 'left' | 'right' | 'center'
  width?: string
  render?: (trade: Trade) => React.ReactNode
}

const pnlClass = (v: number) => (v >= 0 ? 'text-green-600' : 'text-red-600')

const columns: ColumnDef[] = [
  {
    key: 'date',
    label: 'Date',
    render: t => <span className="whitespace-nowrap text-gray-600">{t.date}</span>,
  },
  {
    key: 'symbol',
    label: 'Symbol',
    render: t => <span className="font-semibold text-gray-900">{t.symbol}</span>,
  },
  {
    key: 'side',
    label: 'Side',
    render: t => (
      <span
        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
          t.side === 'buy' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
        }`}
      >
        {t.side === 'buy' ? 'Buy' : 'Sell'}
      </span>
    ),
  },
  {
    key: 'quantity',
    label: 'Qty',
    align: 'right',
    render: t => <span className="text-gray-600">{t.quantity}</span>,
  },
  {
    key: 'entryPrice',
    label: 'Entry',
    align: 'right',
    render: t => <span className="text-gray-600">${formatPrice(t.entryPrice)}</span>,
  },
  {
    key: 'exitPrice',
    label: 'Exit',
    align: 'right',
    render: t => (
      <span className="text-gray-600">{t.status === 'open' ? '—' : `${formatPriceUsd(t.exitPrice)}`}</span>
    ),
  },
  {
    key: 'pnl',
    label: 'P&L',
    align: 'right',
    render: t => (
      <span className={`font-semibold ${pnlClass(t.pnl)}`}>
        {t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(2)}
      </span>
    ),
  },
  {
    key: 'pnlPercent',
    label: 'P&L %',
    align: 'right',
    render: t => (
      <span className={pnlClass(t.pnlPercent)}>
        {t.pnlPercent >= 0 ? '+' : ''}
        {t.pnlPercent.toFixed(2)}%
      </span>
    ),
  },
  {
    key: 'strategy',
    label: 'Strategy',
    render: t => <span className="text-gray-600">{t.strategy}</span>,
  },
  {
    key: 'status',
    label: 'Status',
    render: t => (
      <span
        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
          t.status === 'open' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'
        }`}
      >
        {t.status === 'open' ? 'Open' : 'Closed'}
      </span>
    ),
  },
]

interface TradeTableProps {
  trades: Trade[]
  visibleColumns: Record<ColumnKey, boolean>
  sortField: SortField
  sortDir: SortDirection
  onSort: (field: SortField) => void
  selectedIds: string[]
  onToggleRow: (id: string) => void
  allPageSelected: boolean
  somePageSelected: boolean
  onToggleSelectAll: () => void
  onNavigate: (id: string) => void
  onDelete: (trade: Trade) => void
  onDuplicate: (trade: Trade) => void
}

const alignClass = (align?: 'left' | 'right' | 'center') =>
  align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'

const TradeTable: React.FC<TradeTableProps> = ({
  trades,
  visibleColumns,
  sortField,
  sortDir,
  onSort,
  selectedIds,
  onToggleRow,
  allPageSelected,
  somePageSelected,
  onToggleSelectAll,
  onNavigate,
  onDelete,
  onDuplicate,
}) => {
  const activeColumns = columns.filter(c => visibleColumns[c.key])

  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full min-w-[860px] border-collapse">
        <thead>
          <tr className="border-b border-gray-200 bg-gray-50">
            <th className="w-10 px-4 py-3">
              <input
                type="checkbox"
                checked={allPageSelected}
                ref={el => {
                  if (el) el.indeterminate = somePageSelected && !allPageSelected
                }}
                onChange={onToggleSelectAll}
                aria-label="Select all trades on this page"
                className="h-4 w-4 cursor-pointer rounded border-gray-300 text-primary-600 focus:ring-primary-500"
              />
            </th>
            {activeColumns.map(col => {
              const isActive = sortField === col.key
              return (
                <th key={col.key} className={`px-4 py-3 ${alignClass(col.align)}`}>
                  <button
                    type="button"
                    onClick={() => onSort(col.key)}
                    className={`inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide transition-colors hover:text-gray-900 ${
                      isActive ? 'text-primary-600' : 'text-gray-500'
                    }`}
                  >
                    {col.label}
                    {isActive ? (
                      sortDir === 'asc' ? (
                        <ArrowUp className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />
                    )}
                  </button>
                </th>
              )
            })}
            <th className="w-20 px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-gray-500">
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {trades.map(trade => {
            const isSelected = selectedIds.includes(trade.id)
            return (
              <tr
                key={trade.id}
                onClick={() => onNavigate(trade.id)}
                className={`group cursor-pointer transition-colors ${
                  isSelected ? 'bg-primary-50/60' : 'hover:bg-gray-50'
                }`}
              >
                <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleRow(trade.id)}
                    aria-label={`Select trade ${trade.symbol} ${trade.date}`}
                    className="h-4 w-4 cursor-pointer rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                  />
                </td>
                {activeColumns.map(col => (
                  <td key={col.key} className={`px-4 py-3 text-sm ${alignClass(col.align)}`}>
                    {col.render ? col.render(trade) : String(trade[col.key])}
                  </td>
                ))}
                <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                    <button
                      type="button"
                      onClick={() => onNavigate(trade.id)}
                      aria-label={`View trade ${trade.symbol}`}
                      title="View trade"
                      className="rounded-md p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-primary-600"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicate(trade)}
                      aria-label={`Duplicate trade ${trade.symbol}`}
                      title="Duplicate trade"
                      className="rounded-md p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-primary-600"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(trade)}
                      aria-label={`Delete trade ${trade.symbol}`}
                      title="Delete trade"
                      className="rounded-md p-1.5 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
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
}

export default TradeTable
