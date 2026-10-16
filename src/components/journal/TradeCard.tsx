import React from 'react'
import { Eye, Copy, Trash2 } from 'lucide-react'
import type { Trade } from '../../data/trades'
import { formatPrice, formatPriceUsd } from '../../lib/formatPrice'

interface TradeCardProps {
  trade: Trade
  isSelected: boolean
  onToggleSelect: (id: string) => void
  onNavigate: (id: string) => void
  onDelete: (trade: Trade) => void
  onDuplicate: (trade: Trade) => void
}

const TradeCard: React.FC<TradeCardProps> = ({ trade, isSelected, onToggleSelect, onNavigate, onDelete, onDuplicate }) => {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open trade ${trade.symbol} on ${trade.date}`}
      onClick={() => onNavigate(trade.id)}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onNavigate(trade.id)
        }
      }}
      className={`cursor-pointer px-4 py-3 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 ${isSelected ? 'bg-primary-50/60' : 'hover:bg-gray-50'}`}
    >
      <div className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelect(trade.id)}
          onClick={e => e.stopPropagation()}
          aria-label={`Select trade ${trade.symbol} ${trade.date}`}
          className="h-4 w-4 shrink-0 cursor-pointer rounded border-gray-300 text-primary-600 focus:ring-primary-500"
        />
        <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-xs font-bold text-gray-700 min-[420px]:flex">
          {trade.symbol.slice(0, 2)}
        </div>
        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="flex items-center gap-2">
            <span className="truncate font-semibold text-gray-900">{trade.symbol}</span>
            <span
              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                trade.side === 'buy' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
              }`}
            >
              {trade.side === 'buy' ? 'BUY' : 'SELL'}
            </span>
            <span
              className={`hidden shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium sm:inline ${
                trade.status === 'open' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'
              }`}
            >
              {trade.status === 'open' ? 'Open' : 'Closed'}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-gray-500">
            {trade.date} · {trade.strategy} · Qty {trade.quantity}
            <span className="sm:hidden"> · {trade.status === 'open' ? 'Open' : 'Closed'}</span>
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className={`whitespace-nowrap text-sm font-semibold ${trade.pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            {trade.pnl >= 0 ? '+' : ''}${trade.pnl.toFixed(2)}
          </p>
          <p className={`whitespace-nowrap text-xs ${trade.pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            {trade.pnlPercent >= 0 ? '+' : ''}
            {trade.pnlPercent.toFixed(2)}%
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1" onClick={e => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => onNavigate(trade.id)}
            aria-label={`View trade ${trade.symbol}`}
            className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-primary-600"
          >
            <Eye className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onDuplicate(trade)}
            aria-label={`Duplicate trade ${trade.symbol}`}
            className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-primary-600"
          >
            <Copy className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(trade)}
            aria-label={`Delete trade ${trade.symbol}`}
            className="rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-4 pl-7 text-xs text-gray-500">
        <span>
          Entry <span className="text-gray-700">${formatPrice(trade.entryPrice)}</span>
        </span>
        <span>
          Exit{' '}
          <span className="text-gray-700">
            {trade.status === 'open' ? '—' : `${formatPriceUsd(trade.exitPrice)}`}
          </span>
        </span>
      </div>
    </div>
  )
}

export default TradeCard
