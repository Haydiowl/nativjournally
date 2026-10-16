import React from 'react'
import { ChevronRight } from 'lucide-react'
import type { StrategyStat } from '../../hooks/useJournal'

interface StrategyListProps {
  stats: StrategyStat[]
  onSelect: (strategy: string) => void
}

const pnlClass = (v: number) => (v >= 0 ? 'text-green-600' : 'text-red-600')

const StrategyList: React.FC<StrategyListProps> = ({ stats, onSelect }) => {
  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-panel">
      <ul className="divide-y divide-gray-200">
        {stats.map(stat => (
          <li key={stat.strategy}>
            <button
              type="button"
              onClick={() => onSelect(stat.strategy)}
              className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-gray-50"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-gray-900">{stat.strategy}</p>
                <p className="mt-0.5 text-xs text-gray-500">
                  {stat.trades} {stat.trades === 1 ? 'trade' : 'trades'} ·{' '}
                  <span className={stat.winRate >= 50 ? 'text-green-600' : 'text-red-600'}>
                    {stat.winRate.toFixed(0)}% win rate
                  </span>
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className={`text-sm font-semibold ${pnlClass(stat.totalPnl)}`}>
                  {stat.totalPnl >= 0 ? '+' : ''}${stat.totalPnl.toFixed(2)}
                </span>
                <ChevronRight className="h-4 w-4 text-gray-400" />
              </div>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default StrategyList
