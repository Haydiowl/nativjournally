import React from 'react'
import { FunnelX } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { countShellFilters } from '../../store/shellFilters'

interface ShellFilterBannerProps {
  filtered: number
  total: number
}

/** Slim notice shown when global shell filters narrow the visible data. */
const ShellFilterBanner: React.FC<ShellFilterBannerProps> = ({ filtered, total }) => {
  const { shellFilters, resetShellFilters, settings } = useApp()
  const count = countShellFilters(shellFilters, settings.defaultPortfolio)
  if (count === 0) return null

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary-600/40 bg-primary-600/10 px-3 py-2">
      <p className="text-xs text-gray-700">
        <span className="font-semibold text-primary-400">Global filters active</span>
        {' '}— showing {filtered} of {total} trades
      </p>
      <button
        type="button"
        onClick={resetShellFilters}
        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-primary-400 transition-colors hover:bg-primary-600/20"
      >
        <FunnelX className="h-3.5 w-3.5" />
        Clear global filters
      </button>
    </div>
  )
}

export default ShellFilterBanner
