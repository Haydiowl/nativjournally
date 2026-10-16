import React from 'react'
import { Search, Info, ArrowUpRight } from 'lucide-react'
import Button from '../ui/Button'

interface TradesEmptyStateProps {
  hasActiveFilters: boolean
  onClearFilters: () => void
  onAddTrade: () => void
}

const Illustration: React.FC = () => (
  <div className="relative mx-auto h-40 w-44" aria-hidden="true">
    <Search className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 text-gray-600" strokeWidth={1.25} />
    <span className="absolute left-6 top-10 flex h-8 w-8 items-center justify-center rounded-md bg-red-500 text-xs font-bold text-white shadow-lg">
      T
    </span>
    <span className="absolute left-14 top-3 flex h-5 w-5 items-center justify-center rounded bg-blue-500 text-[9px] font-bold text-white">
      S
    </span>
    <span className="absolute bottom-8 left-[42%] flex h-8 w-8 items-center justify-center rounded-md bg-primary-500 text-xs font-bold text-white shadow-lg">
      A
    </span>
    <span className="absolute bottom-2 left-[46%] h-3.5 w-3.5 rounded-full bg-fuchsia-500 shadow-lg" />
    <span className="absolute right-5 top-6 flex h-7 w-7 items-center justify-center rounded bg-gray-100 text-xs font-bold text-primary-400 shadow-lg">
      B
    </span>
    <span className="absolute right-1 top-16 flex h-6 w-6 items-center justify-center rounded bg-gray-100 text-[10px] font-bold text-gray-500 shadow-lg">
      X
    </span>
    <span className="absolute bottom-6 right-4 flex h-7 w-7 items-center justify-center rounded bg-violet-500 text-white shadow-lg">
      <ArrowUpRight className="h-4 w-4" />
    </span>
  </div>
)

const TradesEmptyState: React.FC<TradesEmptyStateProps> = ({ hasActiveFilters, onClearFilters, onAddTrade }) => {
  return (
    <div className="flex flex-col items-center px-4 py-16 text-center">
      <Illustration />
      <h2 className="mt-6 text-xl font-semibold text-gray-900">No Trades found</h2>
      <p className="mt-2 flex items-center justify-center gap-1.5 text-sm text-gray-500">
        <Info className="h-4 w-4 shrink-0" />
        Check your filter, portfolios or date range
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        {hasActiveFilters && (
          <Button variant="default" size="md" onClick={onClearFilters}>
            Clear filters
          </Button>
        )}
        <Button variant="primary" size="md" onClick={onAddTrade}>
          Add Trade
        </Button>
      </div>
    </div>
  )
}

export default TradesEmptyState
