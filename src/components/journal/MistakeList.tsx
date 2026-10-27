import React from 'react'
import { AlertTriangle, ChevronRight } from 'lucide-react'
import type { MistakeStat } from '../../hooks/useJournal'

interface MistakeListProps {
  stats: MistakeStat[]
  onSelect: (mistake: string) => void
}

const MistakeList: React.FC<MistakeListProps> = ({ stats, onSelect }) => {
  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-panel">
      <ul className="divide-y divide-gray-200">
        {stats.map(stat => (
          <li key={stat.mistake}>
            <button
              type="button"
              onClick={() => onSelect(stat.mistake)}
              className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-gray-50"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
                  <AlertTriangle className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-900">{stat.mistake}</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {stat.trades} {stat.trades === 1 ? 'trade' : 'trades'} affected
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span
                  className={`text-sm font-semibold ${stat.totalPnl >= 0 ? 'text-green-600' : 'text-red-600'}`}
                >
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

export default MistakeList
