import React from 'react'
import { ArrowUp, ArrowDown, ArrowUpDown, Eye, Copy, Trash2 } from 'lucide-react'
import type { Trade } from '../../data/trades'
import { marketOf } from '../../lib/autoTag'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const fmtPrice = (v: number): string =>
  v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(5) : v.toFixed(6)

const fmtDate = (iso: string): string => {
  const d = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit' })
}

/** R multiple via the central P&L service (currency risk, instrument-aware). */
import { rMultipleFor } from '../../lib/pnl'

export type TradeSortField = 'date' | 'symbol' | 'pnl' | 'pnlPercent' | 'quantity' | 'strategy'

interface TradesTableProps {
  trades: Trade[]
  display: 'currency' | 'percent'
  sortField: string
  sortDir: 'asc' | 'desc'
  onSort: (field: TradeSortField) => void
  selectedIds: string[]
  onToggleRow: (id: string) => void
  allPageSelected: boolean
  somePageSelected: boolean
  onToggleSelectAll: () => void
  onNavigate: (id: string) => void
  onDelete: (trade: Trade) => void
  onDuplicate: (trade: Trade) => void
}

/**
 * All Trades table, matching the reference column arrangement:
 * DATE · SYMBOL · MARKET · SIDE · ENTRY/EXIT · LOTS · P&L · R:R · STRATEGY · ACTIONS
 *
 * Rendered inside a contained horizontal scroller so a wide table never causes
 * page-level overflow at tablet/mobile widths.
 */
const TradesTable: React.FC<TradesTableProps> = ({
  trades, display, sortField, sortDir, onSort, selectedIds, onToggleRow,
  allPageSelected, somePageSelected, onToggleSelectAll, onNavigate, onDelete, onDuplicate,
}) => {
  const isMoney = display === 'currency'

  const head = (field: TradeSortField, label: string, align: 'left' | 'right' = 'left') => {
    const active = sortField === field
    return (
      <th
        scope="col"
        className={`whitespace-nowrap px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide ${align === 'right' ? 'text-right' : 'text-left'}`}
        aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
      >
        <button
          type="button"
          onClick={() => onSort(field)}
          className={`inline-flex items-center gap-1 transition-colors hover:text-gray-900 ${active ? 'text-primary-400' : 'text-gray-500'}`}
        >
          {label}
          {active
            ? (sortDir === 'asc' ? <ArrowUp className="h-3 w-3" aria-hidden="true" /> : <ArrowDown className="h-3 w-3" aria-hidden="true" />)
            : <ArrowUpDown className="h-3 w-3 opacity-40" aria-hidden="true" />}
        </button>
      </th>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] border-collapse text-sm">
        <thead className="border-b border-line bg-elevated/40">
          <tr>
            <th scope="col" className="w-9 px-3 py-2.5 text-left">
              <input
                type="checkbox"
                checked={allPageSelected}
                ref={el => { if (el) el.indeterminate = somePageSelected && !allPageSelected }}
                onChange={onToggleSelectAll}
                aria-label="Select all trades on this page"
                className="h-3.5 w-3.5 rounded border-gray-500 bg-elevated accent-primary-600"
              />
            </th>
            {head('date', 'Date')}
            <th scope="col" className="whitespace-nowrap px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Symbol</th>
            <th scope="col" className="whitespace-nowrap px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Market</th>
            <th scope="col" className="whitespace-nowrap px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Side</th>
            <th scope="col" className="whitespace-nowrap px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-gray-500">Entry / Exit</th>
            {head('quantity', 'Lots', 'right')}
            {head('pnl', 'P&L', 'right')}
            <th scope="col" className="whitespace-nowrap px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-gray-500">R:R</th>
            {head('strategy', 'Strategy')}
            <th scope="col" className="whitespace-nowrap px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-gray-500">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line/60">
          {trades.map(t => {
            const selected = selectedIds.includes(t.id)
            const rr = rMultipleFor(t)
            const market = marketOf(t.symbol)
            return (
              <tr
                key={t.id}
                onClick={() => onNavigate(t.id)}
                data-testid="trade-row"
                className={`group cursor-pointer transition-colors ${selected ? 'bg-primary-600/10' : 'hover:bg-elevated/60'}`}
              >
                <td className="px-3 py-2" onClick={e => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => onToggleRow(t.id)}
                    aria-label={`Select trade ${t.symbol} ${t.date}`}
                    className="h-3.5 w-3.5 rounded border-gray-500 bg-elevated accent-primary-600"
                  />
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  <span className="block text-xs text-gray-400">{fmtDate(t.date)}</span>
                  {t.time && <span className="block text-[11px] text-gray-500">{t.time}</span>}
                </td>
                <td className="whitespace-nowrap px-3 py-2 font-semibold text-gray-900">{t.symbol}</td>
                <td className="whitespace-nowrap px-3 py-2">
                  <span className="text-[11px] text-gray-500">{market}</span>
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${t.side === 'buy' ? 'bg-green-600/15 text-green-600' : 'bg-red-600/15 text-red-600'}`}>
                    {t.side === 'buy' ? 'LONG' : 'SHORT'}
                  </span>
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right text-xs tabular-nums text-gray-600">
                  <span className="block">{fmtPrice(t.entryPrice)}</span>
                  <span className="block text-gray-500">{t.status === 'open' ? '—' : fmtPrice(t.exitPrice)}</span>
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right text-xs tabular-nums text-gray-400">{t.quantity}</td>
                <td className={`whitespace-nowrap px-3 py-2 text-right text-xs font-semibold tabular-nums ${t.pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {isMoney ? money(t.pnl, true) : `${t.pnlPercent >= 0 ? '+' : ''}${t.pnlPercent.toFixed(2)}%`}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right text-xs tabular-nums text-gray-500">
                  {rr == null ? '—' : `${rr >= 0 ? '+' : ''}${rr.toFixed(2)}R`}
                </td>
                <td className="max-w-[10rem] truncate px-3 py-2 text-xs text-gray-400">{t.strategy || '—'}</td>
                <td className="px-3 py-2 text-right" onClick={e => e.stopPropagation()}>
                  {/* Correction Phase 1 §1 — the actions cell is NEVER hidden.
                      The old `opacity-0 → group-hover:opacity-100` gate made every
                      icon invisible until the row was hovered, so the controls
                      were invisible by default. Icons keep their muted
                      `text-gray-500` foreground (≈5.7:1 on the panel, above the
                      3:1 graphical / 4.5:1 text WCAG AA floors in both themes);
                      hover and keyboard focus still change colour/ring, never
                      visibility. */}
                  <div className="flex items-center justify-end gap-1">
                    <button type="button" onClick={() => onNavigate(t.id)} aria-label={`View trade ${t.symbol}`} title="View trade" className="rounded p-1 text-gray-500 hover:bg-elevated hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => onDuplicate(t)} aria-label={`Edit trade ${t.symbol}`} title="Edit trade" className="rounded p-1 text-gray-500 hover:bg-elevated hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => onDelete(t)} aria-label={`Delete trade ${t.symbol}`} title="Delete trade" className="rounded p-1 text-gray-500 hover:bg-red-600/10 hover:text-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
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
}

export default TradesTable