import React from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUpRight, ArrowDownRight } from 'lucide-react'
import SectionCard from './SectionCard'
import InfoHint from '../ui/InfoHint'
import type { Trade } from '../../data/trades'

interface AllTradesProps {
  trades: Trade[]
  /** How many recent rows to preview before handing off to Trade Logs. */
  limit?: number
}

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

/**
 * Phase 2 §6 — full-width ALL TRADES section.
 *
 * Structural idea taken from the FreeTradeJournal reference (a compact,
 * scannable trade list under the calendar); the data, labels, routes and
 * styling are nativJournal's own. "See More Trades" hands off to the Trade Logs
 * route — never to Journal, which is a separate main nav item.
 */
const AllTrades: React.FC<AllTradesProps> = ({ trades, limit = 6 }) => {
  const navigate = useNavigate()

  const recent = React.useMemo(
    () =>
      [...trades]
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
        .slice(0, limit),
    [trades, limit]
  )

  return (
    <SectionCard
      labelledBy="All trades"
      title="All Trades"
      subtitle={`${trades.length} ${trades.length === 1 ? 'trade' : 'trades'} on record, newest first.`}
      info={
        <InfoHint content="A quick look at your most recent trades. For filtering, sorting and the full history, open Trade Logs." />
      }
      action={
        <button
          type="button"
          onClick={() => navigate('/trade-logs')}
          className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-elevated px-3 py-1.5 text-[13px] font-medium text-gray-700 transition-colors hover:bg-gray-200 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
        >
          See More Trades
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      }
    >
      {recent.length === 0 ? (
        <p className="py-6 text-center text-sm text-gray-500">
          No trades match the current filters yet.
        </p>
      ) : (
        <ul className="divide-y divide-gray-200">
          {recent.map(t => {
            const up = t.pnl >= 0
            return (
              <li key={t.id} className="flex items-center gap-3 py-2">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                    up ? 'bg-green-500/15 text-green-600' : 'bg-red-500/15 text-red-500'
                  }`}
                  aria-hidden="true"
                >
                  {up
                    ? <ArrowUpRight className="h-3.5 w-3.5" />
                    : <ArrowDownRight className="h-3.5 w-3.5" />}
                </span>

                <span className="w-24 shrink-0 truncate text-[13px] font-medium text-gray-900">
                  {t.symbol}
                </span>

                <span
                  className={`w-12 shrink-0 rounded-full px-1.5 py-0.5 text-center text-[11px] font-medium ${
                    t.side === 'buy'
                      ? 'bg-green-500/15 text-green-600'
                      : 'bg-red-500/15 text-red-500'
                  }`}
                >
                  {t.side === 'buy' ? 'Long' : 'Short'}
                </span>

                <span className="hidden w-20 shrink-0 truncate text-[13px] text-gray-500 sm:block">
                  {t.date}
                </span>

                <span className="hidden min-w-0 flex-1 truncate text-[13px] text-gray-500 md:block">
                  {t.strategy || '—'}
                </span>

                <span
                  className={`ml-auto shrink-0 text-[13px] font-semibold tabular-nums ${
                    up ? 'text-green-600' : 'text-red-500'
                  }`}
                >
                  {money(t.pnl, true)}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </SectionCard>
  )
}

export default AllTrades
