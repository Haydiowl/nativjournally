import React, { useState, useRef, useEffect, useMemo } from 'react'
import { ChevronsUpDown, Filter, CalendarDays, Check } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { portfolioOptions, countShellFilters, ALL_PORTFOLIOS } from '../../store/shellFilters'

interface TopBarControlsProps {
  onOpenFilter: () => void
  onOpenDateRange: () => void
  /** Reference shows only the portfolio selector on Alerts/Settings. */
  showDataControls: boolean
}

const pillClass =
  'inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line bg-elevated px-3 text-sm font-medium text-gray-700 transition-colors hover:border-gray-500 hover:text-gray-900'

const TopBarControls: React.FC<TopBarControlsProps> = ({ onOpenFilter, onOpenDateRange, showDataControls }) => {
  const { trades, portfolios, shellFilters, setShellFilters, settings } = useApp()
  const [portfolioOpen, setPortfolioOpen] = useState(false)
  const portfolioRef = useRef<HTMLDivElement>(null)

  const options = useMemo(() => portfolioOptions(trades, portfolios), [trades, portfolios])
  const activeCount = countShellFilters(shellFilters, settings.defaultPortfolio)
  const dateActive = Boolean(shellFilters.dateFrom || shellFilters.dateTo)
  const currentAccount = portfolios.find(p => p.name === shellFilters.portfolio)
  const currentColor = currentAccount?.color ?? '#3B82F6'
  const currentLabel =
    shellFilters.portfolio === ALL_PORTFOLIOS
      ? 'All portfolios'
      : options.find(o => o.value === shellFilters.portfolio)?.label ?? shellFilters.portfolio

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (portfolioRef.current && !portfolioRef.current.contains(e.target as Node)) {
        setPortfolioOpen(false)
      }
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPortfolioOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <div ref={portfolioRef} className="relative min-w-0 shrink">
        <button
          type="button"
          onClick={() => setPortfolioOpen(o => !o)}
          aria-label="Select portfolio"
          aria-expanded={portfolioOpen}
          aria-haspopup="listbox"
          className={pillClass}
        >
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: currentColor }} aria-hidden="true" />
          <span className="max-w-28 truncate sm:max-w-36">{currentLabel}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
        </button>
        {portfolioOpen && (
          <div
            role="listbox"
            aria-label="Portfolios"
            className="absolute left-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-xl border border-line bg-elevated py-1 shadow-xl animate-[scaleIn_150ms_ease-out]"
          >
            {options.map(opt => {
              const selected = shellFilters.portfolio === opt.value
              const color = opt.value === ALL_PORTFOLIOS
                ? '#8B9098'
                : portfolios.find(p => p.name === opt.value)?.color ?? '#3B82F6'
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setShellFilters({ portfolio: opt.value })
                    setPortfolioOpen(false)
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-gray-100"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-medium text-gray-900">{opt.label}</span>
                  <span className="shrink-0 text-xs text-gray-500">{opt.count}</span>
                  {selected && <Check className="h-4 w-4 shrink-0 text-primary-400" aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {showDataControls && (
        <>
          <button type="button" onClick={onOpenFilter} aria-label="Open filters" className={`${pillClass} relative`}>
            <Filter className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
            <span className="hidden sm:inline">Filter</span>
            {activeCount > 0 && (
              <span
                aria-label={`${activeCount} active shell filters`}
                className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-600 px-1 text-[11px] font-bold text-white"
              >
                {activeCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenDateRange}
            aria-label="Open date range"
            className={`${pillClass} relative`}
          >
            <CalendarDays className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
            <span className="hidden sm:inline">Date Range</span>
            {dateActive && (
              <span aria-label="Date range active" className="h-2 w-2 shrink-0 rounded-full bg-primary-500" />
            )}
          </button>
        </>
      )}
    </div>
  )
}

export default TopBarControls
