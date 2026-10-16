import React from 'react'
import { useNavigate } from 'react-router-dom'
import { Trade } from '../../data/trades'

interface RecentTradesListProps {
  trades: Trade[]
  maxItems?: number
}

const RecentTradesList: React.FC<RecentTradesListProps> = ({ trades, maxItems = 5 }) => {
  const navigate = useNavigate()
  const recent = trades.slice(0, maxItems)

  if (recent.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-gray-400">
        No trades yet. Add your first trade to get started.
      </div>
    )
  }

  return (
    <div className="divide-y divide-gray-100">
      {recent.map(trade => (
        <button
          key={trade.id}
          onClick={() => navigate(`/trade/${trade.id}`)}
          className="flex w-full items-center justify-between py-3 text-left transition-colors hover:bg-gray-50"
        >
          <div className="flex items-center gap-3">
            <div className={`flex h-9 w-9 items-center justify-center rounded-lg text-xs font-bold ${trade.side === 'buy' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
              {trade.side === 'buy' ? 'B' : 'S'}
            </div>
            <div>
              <p className="text-sm font-medium text-gray-900">{trade.symbol}</p>
              <p className="text-xs text-gray-500">{trade.strategy} • {trade.date}</p>
            </div>
          </div>
          <div className="text-right">
            <p className={`text-sm font-semibold ${trade.pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {trade.pnl >= 0 ? '+' : ''}${trade.pnl.toFixed(2)}
            </p>
            <p className={`text-xs ${trade.pnlPercent >= 0 ? 'text-green-500' : 'text-red-500'}`}>
              {trade.pnlPercent >= 0 ? '+' : ''}{trade.pnlPercent.toFixed(2)}%
            </p>
          </div>
        </button>
      ))}
    </div>
  )
}

export default RecentTradesList