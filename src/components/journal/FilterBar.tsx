import React from 'react'
import { Search, X, Filter } from 'lucide-react'
import Input from '../ui/Input'
import Select from '../ui/Select'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import type { Trade } from '../../data/trades'

interface FilterBarProps {
  searchQuery: string
  onSearchChange: (value: string) => void
  statusFilter: string
  onStatusChange: (value: string) => void
  sideFilter: string
  onSideChange: (value: string) => void
  strategyFilter: string
  onStrategyChange: (value: string) => void
  symbolFilter: string
  onSymbolChange: (value: string) => void
  tagFilter: string
  mistakeFilter: string
  dateFrom: string
  onDateFromChange: (value: string) => void
  dateTo: string
  onDateToChange: (value: string) => void
  strategies: string[]
  symbols: string[]
  activeFilterCount: number
  onClearAll: () => void
  onRemoveFilter: (key: 'status' | 'side' | 'strategy' | 'symbol' | 'tag' | 'mistake' | 'dateFrom' | 'dateTo' | 'search') => void
}

const statusOptions = [
  { value: 'all', label: 'All Status' },
  { value: 'closed', label: 'Closed' },
  { value: 'open', label: 'Open' },
]

const sideOptions = [
  { value: 'all', label: 'All Sides' },
  { value: 'buy', label: 'Buy' },
  { value: 'sell', label: 'Sell' },
]

const FilterBar: React.FC<FilterBarProps> = ({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
  sideFilter,
  onSideChange,
  strategyFilter,
  onStrategyChange,
  symbolFilter,
  onSymbolChange,
  tagFilter,
  mistakeFilter,
  dateFrom,
  onDateFromChange,
  dateTo,
  onDateToChange,
  strategies,
  symbols,
  activeFilterCount,
  onClearAll,
  onRemoveFilter,
}) => {
  const strategyOptions = [
    { value: 'all', label: 'All Strategies' },
    ...strategies.map(s => ({ value: s, label: s })),
  ]
  const symbolOptions = [
    { value: 'all', label: 'All Symbols' },
    ...symbols.map(s => ({ value: s, label: s })),
  ]

  const chips: {
    key: 'status' | 'side' | 'strategy' | 'symbol' | 'tag' | 'mistake' | 'dateFrom' | 'dateTo' | 'search'
    label: string
  }[] = []
  if (searchQuery) chips.push({ key: 'search', label: `Search: ${searchQuery}` })
  if (statusFilter !== 'all')
    chips.push({ key: 'status', label: `Status: ${statusFilter === 'closed' ? 'Closed' : 'Open'}` })
  if (sideFilter !== 'all') chips.push({ key: 'side', label: `Side: ${sideFilter === 'buy' ? 'Buy' : 'Sell'}` })
  if (strategyFilter !== 'all') chips.push({ key: 'strategy', label: `Strategy: ${strategyFilter}` })
  if (symbolFilter !== 'all') chips.push({ key: 'symbol', label: `Symbol: ${symbolFilter}` })
  if (tagFilter !== 'all') chips.push({ key: 'tag', label: `Tag: ${tagFilter}` })
  if (mistakeFilter !== 'all') chips.push({ key: 'mistake', label: `Mistake: ${mistakeFilter}` })
  if (dateFrom) chips.push({ key: 'dateFrom', label: `From: ${dateFrom}` })
  if (dateTo) chips.push({ key: 'dateTo', label: `To: ${dateTo}` })

  return (
    <div className="mb-4 rounded-xl border border-gray-200 bg-panel p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1 lg:max-w-xs">
          <Input
            type="search"
            placeholder="Search symbol, strategy, notes, tags..."
            value={searchQuery}
            onChange={e => onSearchChange(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
            aria-label="Search trades"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap lg:flex-1">
          <div className="w-full sm:w-36">
            <Select
              options={statusOptions}
              value={statusFilter}
              onChange={e => onStatusChange(e.target.value)}
              aria-label="Filter by status"
            />
          </div>
          <div className="w-full sm:w-32">
            <Select
              options={sideOptions}
              value={sideFilter}
              onChange={e => onSideChange(e.target.value)}
              aria-label="Filter by side"
            />
          </div>
          <div className="w-full sm:w-44">
            <Select
              options={strategyOptions}
              value={strategyFilter}
              onChange={e => onStrategyChange(e.target.value)}
              aria-label="Filter by strategy"
            />
          </div>
          <div className="w-full sm:w-36">
            <Select
              options={symbolOptions}
              value={symbolFilter}
              onChange={e => onSymbolChange(e.target.value)}
              aria-label="Filter by symbol"
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={e => onDateFromChange(e.target.value)}
              aria-label="From date"
              className="h-9 w-full rounded-md border border-gray-200 bg-panel px-2 text-sm text-gray-700 transition-all focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 sm:w-36"
            />
            <span className="text-xs text-gray-400">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={e => onDateToChange(e.target.value)}
              aria-label="To date"
              className="h-9 w-full rounded-md border border-gray-200 bg-panel px-2 text-sm text-gray-700 transition-all focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 sm:w-36"
            />
          </div>
        </div>

        {activeFilterCount > 0 && (
          <Button variant="ghost" size="sm" onClick={onClearAll} leftIcon={<X className="h-4 w-4" />}>
            Clear all
          </Button>
        )}
      </div>

      {chips.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
          <span className="flex items-center gap-1 text-xs font-medium text-gray-500">
            <Filter className="h-3.5 w-3.5" />
            Active filters
          </span>
          {chips.map(chip => (
            <Badge key={chip.key} variant="primary" size="sm" removable onRemove={() => onRemoveFilter(chip.key)}>
              {chip.label}
            </Badge>
          ))}
        </div>
      )}
    </div>
  )
}

export default FilterBar
