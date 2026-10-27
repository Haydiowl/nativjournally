import React, { useMemo } from 'react'
import { SlidersHorizontal, ArrowUpDown, X } from 'lucide-react'
import FilterDropdown, { type FilterOption } from './FilterDropdown'
import DateRangeDropdown from './DateRangeDropdown'
import { marketOf, type Market } from '../../lib/autoTag'
import type { Trade } from '../../data/trades'

const MARKETS: Market[] = ['FOREX', 'METALS', 'INDICES', 'CRYPTO', 'FUTURES', 'SYNTHETIC', 'OTHER']

interface TradesFilterBarProps {
  trades: Trade[]
  statusFilter: string
  sideFilter: string
  strategyFilter: string
  symbolFilter: string
  tagFilter: string
  marketFilter: string
  outcomeFilter: string
  dateFrom: string
  dateTo: string
  sortField: string
  sortDir: 'asc' | 'desc'
  activeFilterCount: number
  onStatusChange: (v: string) => void
  onSideChange: (v: string) => void
  onStrategyChange: (v: string) => void
  onSymbolChange: (v: string) => void
  onTagChange: (v: string) => void
  onMarketChange: (v: string) => void
  onOutcomeChange: (v: string) => void
  onDateChange: (from: string, to: string) => void
  onSortChange: (field: string) => void
  onClearAll: () => void
}

const withCount = (values: string[], trades: Trade[], pick: (t: Trade) => string[]): FilterOption[] =>
  values.map(v => ({ value: v, label: v, hint: String(trades.filter(t => pick(t).includes(v)).length) }))

/**
 * All Trades filter row, rebuilt to the FreeTradeJournal arrangement:
 *
 *   Filter & sort · Symbol · Side · Market · Strategy · Tags · Outcome ·
 *   Date range · Date(sort)
 *
 * Every control is the same 32px pill with one indicator. Each dropdown opens a
 * dark panel with its own search box and check indicators. Date range is a
 * single control (not two loose inputs), so the row stays one intentional line
 * instead of wrapping into a ragged block.
 */
const TradesFilterBar: React.FC<TradesFilterBarProps> = props => {
  const {
    trades, statusFilter, sideFilter, strategyFilter, symbolFilter, tagFilter,
    marketFilter, outcomeFilter, dateFrom, dateTo, sortField, sortDir,
    activeFilterCount, onClearAll,
  } = props

  const symbols = useMemo(() => Array.from(new Set(trades.map(t => t.symbol))).sort(), [trades])
  const strategies = useMemo(
    () => Array.from(new Set(trades.map(t => t.strategy).filter(Boolean))).sort(), [trades])
  const tags = useMemo(
    () => Array.from(new Set(trades.flatMap(t => t.tags ?? []))).sort(), [trades])

  const symbolOptions = useMemo(() => withCount(symbols, trades, t => [t.symbol]), [symbols, trades])
  const strategyOptions = useMemo(
    () => withCount(strategies, trades, t => [t.strategy]), [strategies, trades])
  const tagOptions = useMemo(() => withCount(tags, trades, t => t.tags ?? []), [tags, trades])
  const marketOptions = useMemo(() => MARKETS.map(m => ({
    value: m,
    label: m,
    hint: String(trades.filter(t => marketOf(t.symbol) === m).length),
  })), [trades])

  const sideOptions: FilterOption[] = [
    { value: 'buy', label: 'Buy', hint: String(trades.filter(t => t.side === 'buy').length) },
    { value: 'sell', label: 'Sell', hint: String(trades.filter(t => t.side === 'sell').length) },
  ]
  const statusOptions: FilterOption[] = [
    { value: 'closed', label: 'Closed', hint: String(trades.filter(t => t.status === 'closed').length) },
    { value: 'open', label: 'Open', hint: String(trades.filter(t => t.status === 'open').length) },
  ]
  const outcomeOptions: FilterOption[] = [
    { value: 'win', label: 'Winning', hint: String(trades.filter(t => t.status === 'closed' && t.pnl > 0).length) },
    { value: 'loss', label: 'Losing', hint: String(trades.filter(t => t.status === 'closed' && t.pnl < 0).length) },
    { value: 'open', label: 'Open', hint: String(trades.filter(t => t.status === 'open').length) },
    { value: 'scratch', label: 'Scratch', hint: String(trades.filter(t => t.status === 'closed' && t.pnl === 0).length) },
  ]

  const sortOptions: FilterOption[] = [
    { value: 'date', label: `Date${sortField === 'date' ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}` },
    { value: 'symbol', label: `Symbol${sortField === 'symbol' ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}` },
    { value: 'pnl', label: `P&L${sortField === 'pnl' ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}` },
    { value: 'pnlPercent', label: `P&L %${sortField === 'pnlPercent' ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}` },
    { value: 'quantity', label: `Lots${sortField === 'quantity' ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}` },
    { value: 'strategy', label: `Strategy${sortField === 'strategy' ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}` },
  ]

  return (
    <div
      role="group"
      aria-label="Trade filters"
      className="flex items-center gap-2 overflow-x-auto border-b border-line px-4 py-2.5 [scrollbar-width:thin]"
    >
      {/* Leading reset / overview control, as in the reference. */}
      <button
        type="button"
        onClick={onClearAll}
        aria-label="Clear all filters"
        title="Reset all filters"
        className={[
          'flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
          activeFilterCount > 0
            ? 'border-primary-600/60 bg-primary-600/15 text-primary-300'
            : 'border-line bg-elevated text-gray-600 hover:border-gray-400 hover:text-gray-900',
        ].join(' ')}
      >
        {activeFilterCount > 0
          ? <X className="h-3.5 w-3.5" aria-hidden="true" />
          : <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
        <span>{activeFilterCount > 0 ? `Reset (${activeFilterCount})` : 'Filter & sort'}</span>
      </button>

      <span className="h-5 w-px shrink-0 bg-line" aria-hidden="true" />

      <FilterDropdown label="Symbol" options={symbolOptions} value={symbolFilter}
        onChange={props.onSymbolChange} searchPlaceholder="Search symbols…" />
      <FilterDropdown label="Side" options={sideOptions} value={sideFilter}
        onChange={props.onSideChange} searchable={false} />
      <FilterDropdown label="Market" options={marketOptions} value={marketFilter}
        onChange={props.onMarketChange} searchable={false} />
      <FilterDropdown label="Strategy" options={strategyOptions} value={strategyFilter}
        onChange={props.onStrategyChange} searchPlaceholder="Search strategies…" />
      <FilterDropdown label="Tags" options={tagOptions} value={tagFilter}
        onChange={props.onTagChange} searchPlaceholder="Search tags…" />
      <FilterDropdown label="Outcome" options={outcomeOptions} value={outcomeFilter}
        onChange={props.onOutcomeChange} searchable={false} />
      <DateRangeDropdown from={dateFrom} to={dateTo} onChange={props.onDateChange} />
      <FilterDropdown label="Date" options={sortOptions} value={sortField}
        onChange={props.onSortChange} searchable={false} className="ml-auto" />

      {/* Status sits with the rest, matching the reference's ordering intent. */}
      <FilterDropdown label="Status" options={statusOptions} value={statusFilter}
        onChange={props.onStatusChange} searchable={false} />

      <span className="sr-only" aria-live="polite">
        {activeFilterCount} {activeFilterCount === 1 ? 'filter' : 'filters'} active
      </span>
    </div>
  )
}

export default TradesFilterBar