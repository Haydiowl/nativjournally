import React, { useMemo } from 'react'
import { AreaChart, Area, ResponsiveContainer } from 'recharts'
import { computeEquityCurve } from '../../hooks/useDashboardMetrics'
import { computeAnalytics } from '../../hooks/useAnalyticsMetrics'
import { computeMetrics } from '../../hooks/useDashboardMetrics'
import type { Trade } from '../../data/trades'

/** Whole-dollar headline figure, matching the reference's Total P&L / Best Trade. */
const money0 = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${Math.abs(Math.round(v)).toLocaleString('en-US', { maximumFractionDigits: 0 })}`

/** Two-decimal figure for per-trade amounts and the win/loss breakdown. */
const money2 = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

interface TradeStatsCardsProps {
  /** Filter-reactive: pass the currently visible trades. */
  trades: Trade[]
  /** §1 — Currency / Percentage switch from the page header. */
  display: 'currency' | 'percent'
}

/**
 * Trade Log statistics row, mirroring the reference arrangement:
 * Total P&L (with sparkline) · Win Rate · Best Trade · Avg R:R · Profit Factor.
 *
 * Reuses the existing pure metric functions rather than recomputing anything.
 */
const TradeStatsCards: React.FC<TradeStatsCardsProps> = ({ trades, display }) => {
  const equity = useMemo(() => computeEquityCurve(trades).map(p => ({ v: p.cumulativePnl })), [trades])
  const analytics = useMemo(() => computeAnalytics(trades), [trades])
  const metrics = useMemo(() => computeMetrics(trades), [trades])

  const closed = trades.filter(t => t.status === 'closed')
  const wins = closed.filter(t => t.pnl > 0).length
  const losses = closed.filter(t => t.pnl < 0).length
  const winRate = closed.length ? (wins / closed.length) * 100 : 0

  const best = trades.reduce<Trade | null>((b, t) => (!b || t.pnl > b.pnl ? t : b), null)
  const worst = trades.reduce<Trade | null>((w, t) => (!w || t.pnl < w.pnl ? t : w), null)

  const avgWin = wins ? analytics.grossProfit / wins : 0
  const avgLoss = losses ? Math.abs(analytics.grossLoss) / losses : 0

  const profitFactor = analytics.profitFactor
  const pfLabel =
    profitFactor == null ? 'No data'
      : profitFactor >= 2 ? 'Excellent'
        : profitFactor >= 1.5 ? 'Good'
          : profitFactor >= 1 ? 'Fair'
            : 'Poor'

  const isMoney = display === 'currency'
  const pnlTone = analytics.totalPnl >= 0 ? 'text-green-600' : 'text-red-600'

  const shell = 'rounded-lg border border-line bg-panel p-4 sm:p-5'
  const label = 'text-xs text-gray-500'
  const value = 'mt-1.5 text-2xl font-bold tabular-nums sm:text-3xl'

  return (
    <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {/* Total P&L */}
      <div className={`${shell} flex flex-col`}>
        <div className="flex items-start justify-between gap-2">
          <p className={label}>Total P&amp;L</p>
          {analytics.count > 0 && (
            <span className={`inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-medium ${analytics.totalPnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {analytics.expectedValue >= 0 ? '↗' : '↘'}
              {isMoney
                ? `${analytics.totalPnl >= 0 ? '+' : '-'}${Math.abs(analytics.totalPnl).toFixed(0)}`
                : `${analytics.expectedValue.toFixed(1)}% avg`}
            </span>
          )}
        </div>
        <p className={`${value} ${analytics.totalPnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
          {isMoney ? money0(analytics.totalPnl, true) : `${analytics.expectedValue.toFixed(2)}%`}
        </p>
        {analytics.count > 0 && (
          <p className="mt-1 text-xs text-gray-500">
            Avg {isMoney ? money2(analytics.expectedValue, true) : `${analytics.expectedValue.toFixed(2)}%`} per trade
          </p>
        )}
        {equity.length > 1 && (
          <div className="mt-2 h-10" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={equity}>
                <defs>
                  <linearGradient id="tlSparkFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22C55E" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#22C55E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area
                  type="monotone" dataKey="v" stroke={analytics.totalPnl >= 0 ? '#22C55E' : '#EF4444'}
                  strokeWidth={1.5} fill="url(#tlSparkFill)" isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Win Rate */}
      <div className={shell}>
        <div className="flex items-start justify-between gap-2">
          <p className={label}>Win Rate</p>
          <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-gray-400">
            {wins}W / {losses}L
          </span>
        </div>
        <p className={`${value} ${winRate >= 50 ? 'text-green-600' : 'text-gray-900'}`}>
          {winRate.toFixed(1)}%
        </p>
        {metrics.lossStreak > 0 && (
          <p className="mt-1 text-xs text-red-600">{metrics.lossStreak}-loss streak</p>
        )}
        <p className="mt-0.5 text-xs text-gray-500">
          {isMoney
            ? `${money2(avgWin)} avg win / ${money2(avgLoss)} avg loss`
            : `${closed.length ? (100 * wins / closed.length).toFixed(0) : 0}% hit rate over ${closed.length} closed`}
        </p>
      </div>

      {/* Best Trade */}
      <div className={shell}>
        <div className="flex items-start justify-between gap-2">
          <p className={label}>Best Trade</p>
          {best && <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-gray-400">{best.symbol}</span>}
        </div>
        <p className={`${value} ${best && best.pnl >= 0 ? 'text-green-600' : 'text-gray-900'}`}>
          {best ? (isMoney ? money0(best.pnl, true) : `${best.pnlPercent.toFixed(2)}%`) : '--'}
        </p>
        {worst && (
          <p className="mt-1 text-xs text-red-600">
            Worst: {isMoney ? money0(worst.pnl, true) : `${worst.pnlPercent.toFixed(2)}%`}
          </p>
        )}
        <p className="mt-0.5 text-xs text-gray-500">{trades.length} total trades</p>
      </div>

      {/* Avg R:R */}
      <div className={shell}>
        <div className="flex items-start justify-between gap-2">
          <p className={label}>Avg R:R</p>
          <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-gray-500">
            {analytics.avgRR == null ? 'No data' : 'Planned'}
          </span>
        </div>
        <p className={value}>{analytics.avgRR == null ? '--' : `${analytics.avgRR >= 0 ? '+' : ''}${analytics.avgRR.toFixed(2)}R`}</p>
        {analytics.avgRR == null ? (
          <>
            <p className="mt-1 text-xs text-yellow-500">Planned from stop and target</p>
            <p className="mt-0.5 text-xs text-gray-500">Add a stop loss and take profit to see this</p>
          </>
        ) : (
          <p className="mt-1 text-xs text-gray-500">Computed from your stop and target levels</p>
        )}
      </div>

      {/* Profit Factor — spans the row on wide screens, like the reference */}
      <div className={`${shell} sm:col-span-2 xl:col-span-4`}>
        <div className="flex items-start justify-between gap-2">
          <p className={label}>Profit Factor</p>
          {profitFactor != null && (
            <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-green-600">
              ↗ {pfLabel}
            </span>
          )}
        </div>
        <p className={`${value} ${(profitFactor ?? 0) >= 1 ? 'text-green-600' : 'text-red-600'}`}>
          {profitFactor == null ? '--' : `${profitFactor.toFixed(2)}x`}
        </p>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs">
          <span className="text-yellow-500">Won {money2(analytics.grossProfit)}</span>
          <span className="text-red-600">Lost {money2(analytics.grossLoss)}</span>
          <span className={pnlTone}>Net {money2(analytics.totalPnl, true)}</span>
        </div>
      </div>
    </div>
  )
}

export default TradeStatsCards