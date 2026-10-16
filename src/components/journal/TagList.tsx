import React from 'react'
import type { TagStat } from '../../hooks/useJournal'

interface TagListProps {
  stats: TagStat[]
  onSelect: (tag: string) => void
}

const TagList: React.FC<TagListProps> = ({ stats, onSelect }) => {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {stats.map(stat => (
        <button
          key={stat.tag}
          type="button"
          onClick={() => onSelect(stat.tag)}
          className="rounded-xl border border-gray-200 bg-panel p-4 text-left transition-colors hover:border-primary-600/50 hover:bg-gray-50"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex max-w-full truncate rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700">
              {stat.tag}
            </span>
            <span className="shrink-0 text-xs text-gray-500">
              {stat.trades} {stat.trades === 1 ? 'trade' : 'trades'}
            </span>
          </div>
          <p className={`mt-2 text-sm font-semibold ${stat.totalPnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            {stat.totalPnl >= 0 ? '+' : ''}${stat.totalPnl.toFixed(2)}
          </p>
        </button>
      ))}
    </div>
  )
}

export default TagList
