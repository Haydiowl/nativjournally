import React, { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area, Cell,
} from 'recharts'
import { ChartCandlestick } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { applyShellFilters, countShellFilters } from '../store/shellFilters'
import ShellFilterBanner from '../components/shell/ShellFilterBanner'
import PageHeader from '../components/PageHeader'
import Select from '../components/ui/Select'
import EmptyState from '../components/ui/EmptyState'
import { SkeletonCard } from '../components/ui/Skeleton'
import { useAnalyticsMetrics, type SideStats } from '../hooks/useAnalyticsMetrics'

const TICK = { fill: '#8B9098', fontSize: 12 }
const TOOLTIP_STYLE = { backgroundColor: '#1C1D22', border: '1px solid #26262F', borderRadius: 8, fontSize: 12 }

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

type SymbolMetric = 'pnl' | 'trades' | 'winRate'
type SortDir = 'desc' | 'asc'
type DDMode = 'usd' | 'pct'

const MetricCard: React.FC<{ label: string; value: string; sub?: string; tone?: 'green' | 'red' | 'neutral' }> = ({
  label, value, sub, tone = 'neutral',
}) => (
  <div className="rounded-xl border border-gray-200 bg-panel p-4 sm:p-5">
    <p className="text-xs text-gray-500 sm:text-sm">{label}</p>
    <p
      className={[
        'mt-1 text-xl font-bold sm:text-2xl',
        tone === 'green' ? 'text-green-600' : tone === 'red' ? 'text-red-600' : 'text-gray-900',
      ].join(' ')}
    >
      {value}
    </p>
    {sub && <p className="mt-0.5 text-xs text-gray-500">{sub}</p>}
  </div>
)

const AnalysisPanel: React.FC<{ title: string; stats: SideStats; accent: 'green' | 'red' }> = ({
  title, stats, accent,
}) => {
  const barColor = accent === 'green' ? 'bg-green-500' : 'bg-red-500'
  return (
    <div className="rounded-xl border border-gray-200 bg-panel p-6">
      <h2 className="mb-4 text-lg font-semibold text-gray-900">{title}</h2>
      <p className="text-xs text-gray-500">Win Rate</p>
      <p className="text-sm font-bold text-gray-900">{stats.winRate.toFixed(1)}%</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-elevated">
        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(100, stats.winRate)}%` }} />
      </div>
      <p className="mt-2 text-xs text-gray-500">
        <span className="font-semibold text-green-600">{stats.wins}</span> Wins ·{' '}
        <span className="font-semibold text-red-600">{stats.losses}</span> Losses
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-gray-100 pt-4 text-sm">
        <div>
          <p className="text-xs text-gray-500">PNL</p>
          <p className={`font-semibold ${stats.pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>{money(stats.pnl, true)}</p>
          <p className="mt-2 text-xs text-gray-500">Avg PNL/Trade</p>
          <p className="font-medium text-gray-900">{money(stats.avgPnl, true)}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Avg Win</p>
          <p className="font-semibold text-green-600">{money(stats.avgWin)}</p>
          <p className="mt-2 text-xs text-gray-500">Avg Loss</p>
          <p className="font-medium text-red-600">{money(stats.avgLoss)}</p>
        </div>
      </div>
    </div>
  )
}

const Analytics: React.FC = () => {
  const navigate = useNavigate()
  const { trades, shellFilters, resetShellFilters, settings } = useApp()
  const [symbolMetric, setSymbolMetric] = useState<SymbolMetric>('pnl')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [ddMode, setDdMode] = useState<DDMode>('usd')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 350)
    return () => clearTimeout(timer)
  }, [])

  const visibleTrades = useMemo(() => applyShellFilters(trades, shellFilters), [trades, shellFilters])
  const m = useAnalyticsMetrics(visibleTrades)
  const shellActive = countShellFilters(shellFilters, settings.defaultPortfolio) > 0

  const symbolData = useMemo(() => {
    const rows = m.symbols.map(s => ({
      symbol: s.symbol,
      value: symbolMetric === 'pnl' ? s.pnl : symbolMetric === 'trades' ? s.trades : s.winRate,
    }))
    return rows.sort((a, b) => (sortDir === 'desc' ? b.value - a.value : a.value - b.value))
  }, [m.symbols, symbolMetric, sortDir])

  const drawdownData = useMemo(() => {
    let peak = 0
    return m.equity.map(p => {
      if (p.cumulative > peak) peak = p.cumulative
      const dd = p.cumulative - peak
      return { date: p.date, dd, ddPct: peak > 0 ? (dd / peak) * 100 : 0 }
    })
  }, [m.equity])

  const ratioTotal = m.longs.count + m.shorts.count
  const longPct = ratioTotal > 0 ? (m.longs.count / ratioTotal) * 100 : 0
  const wlMax = Math.max(Math.abs(m.largestWin), Math.abs(m.largestLoss), 1)

  if (loading) {
    return (
      <div>
        <PageHeader title="Analytics" subtitle="Performance insights" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>
    )
  }

  if (visibleTrades.length === 0) {
    return (
      <div>
        <PageHeader title="Analytics" subtitle="Performance insights" />
        <ShellFilterBanner filtered={0} total={trades.length} />
        <div className="rounded-xl border border-gray-200 bg-panel">
          <EmptyState
            icon={<ChartCandlestick className="h-8 w-8" />}
            title={shellActive ? 'No trades match your filters' : 'No trades yet'}
            description={
              shellActive
                ? 'Try widening the portfolio, filter or date range selection.'
                : 'Add trades to unlock performance analytics, ratios and breakdowns.'
            }
            action={
              shellActive
                ? { label: 'Clear global filters', onClick: resetShellFilters }
                : { label: 'Add Trade', onClick: () => navigate('/add-trade', { state: { from: '/analytics' } }) }
            }
          />
        </div>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Analytics"
        subtitle="Performance insights"
        actions={
          <>
            <div className="w-36">
              <Select
                aria-label="Symbol performance metric"
                options={[
                  { value: 'pnl', label: 'PNL' },
                  { value: 'trades', label: 'Trades' },
                  { value: 'winRate', label: 'Win Rate' },
                ]}
                value={symbolMetric}
                onChange={e => setSymbolMetric(e.target.value as SymbolMetric)}
              />
            </div>
            <div className="w-36">
              <Select
                aria-label="Symbol performance sort"
                options={[
                  { value: 'desc', label: 'Decreasing' },
                  { value: 'asc', label: 'Increasing' },
                ]}
                value={sortDir}
                onChange={e => setSortDir(e.target.value as SortDir)}
              />
            </div>
          </>
        }
      />

      <ShellFilterBanner filtered={visibleTrades.length} total={trades.length} />

      {/* Performance summary */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard label="Realized PNL" value={money(m.totalPnl, true)} tone={m.totalPnl >= 0 ? 'green' : 'red'} sub={`${m.count} trades`} />
        <MetricCard label="Win Rate" value={`${m.winRate.toFixed(1)}%`} sub={`${m.wins}W · ${m.losses}L`} />
        <MetricCard label="Profit Factor" value={m.profitFactor != null ? m.profitFactor.toFixed(2) : '—'} />
        <MetricCard label="Expected Value" value={money(m.expectedValue, true)} sub="per trade" />
        <MetricCard label="Average RR" value={m.avgRR != null ? `${m.avgRR >= 0 ? '+' : ''}${m.avgRR.toFixed(2)}R` : '—'} sub="closed, with stop" />
        <MetricCard label="Max Drawdown" value={money(m.maxDrawdown)} tone="red" sub={`${m.maxDrawdownPct.toFixed(2)}%`} />
        <MetricCard label="Total Fees" value={money(m.totalFees)} />
        <MetricCard
          label="Best Day"
          value={m.bestDay ? money(m.bestDay.pnl, true) : '—'}
          tone="green"
          sub={m.bestDay ? m.bestDay.date : undefined}
        />
      </div>

      {/* Symbol performance */}
      <div className="mt-6 rounded-xl border border-gray-200 bg-panel p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Symbol Performance</h2>
        <ResponsiveContainer width="100%" height={Math.max(220, symbolData.length * 44)}>
          <BarChart data={symbolData} layout="vertical" margin={{ left: 8, right: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#26262F" horizontal={false} />
            <XAxis
              type="number"
              tick={TICK}
              tickFormatter={(v: number) =>
                symbolMetric === 'pnl' ? `$${v}` : symbolMetric === 'winRate' ? `${v}%` : `${v}`
              }
            />
            <YAxis type="category" dataKey="symbol" tick={TICK} width={64} />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              labelStyle={{ color: '#F5F5F7' }}
              formatter={(value: number | undefined) => [
                symbolMetric === 'pnl'
                  ? money(value ?? 0, true)
                  : symbolMetric === 'winRate'
                    ? `${(value ?? 0).toFixed(1)}%`
                    : `${value ?? 0}`,
                symbolMetric === 'pnl' ? 'PNL' : symbolMetric === 'winRate' ? 'Win Rate' : 'Trades',
              ]}
            />
            <Bar dataKey="value" fill="#3B82F6" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Symbol extremes */}
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <MetricCard label="Best Symbol Sum" value={m.bestSymbolSum ? money(m.bestSymbolSum.pnl, true) : '—'} tone="green" sub={m.bestSymbolSum?.symbol} />
        <MetricCard label="Worst Symbol Sum" value={m.worstSymbolSum ? money(m.worstSymbolSum.pnl, true) : '—'} tone="red" sub={m.worstSymbolSum?.symbol} />
        <MetricCard label="Best Symbol Avg" value={m.bestSymbolAvg ? money(m.bestSymbolAvg.avg, true) : '—'} tone="green" sub={m.bestSymbolAvg?.symbol} />
        <MetricCard label="Worst Symbol Avg" value={m.worstSymbolAvg ? money(m.worstSymbolAvg.avg, true) : '—'} tone="red" sub={m.worstSymbolAvg?.symbol} />
        <MetricCard label="Number of Symbols" value={String(m.symbols.length)} tone="green" />
      </div>

      {/* Long / short analysis */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <div className="rounded-xl border border-gray-200 bg-panel p-6">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Largest Win vs Largest Loss</h2>
            <div className="space-y-4">
              <div>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-gray-500">Largest win</span>
                  <span className="font-semibold text-green-600">{money(m.largestWin, true)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-elevated">
                  <div className="h-full rounded-full bg-green-500" style={{ width: `${(Math.abs(m.largestWin) / wlMax) * 100}%` }} />
                </div>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-gray-500">Largest loss</span>
                  <span className="font-semibold text-red-600">{money(m.largestLoss)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-elevated">
                  <div className="h-full rounded-full bg-red-500" style={{ width: `${(Math.abs(m.largestLoss) / wlMax) * 100}%` }} />
                </div>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-panel p-6">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Long / Short Ratio</h2>
            <p className="text-sm text-gray-500">
              <span className="font-semibold text-gray-900">{m.longs.count}</span> Longs ·{' '}
              <span className="font-semibold text-gray-900">{m.shorts.count}</span> Shorts
            </p>
            <div className="mt-2 flex h-2.5 overflow-hidden rounded-full">
              <div className="bg-green-500" style={{ width: `${longPct}%` }} />
              <div className="flex-1 bg-red-500" />
            </div>
            <p className="mt-2 text-xs text-gray-500">
              {longPct.toFixed(1)}% long · {(100 - longPct).toFixed(1)}% short
            </p>
          </div>
        </div>
        <AnalysisPanel title="Long Analysis" stats={m.longs} accent="green" />
        <AnalysisPanel title="Short Analysis" stats={m.shorts} accent="red" />
      </div>

      {/* Daily PNL + Drawdown */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-panel p-6">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Daily PNL</h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={m.daily}>
              <CartesianGrid strokeDasharray="3 3" stroke="#26262F" />
              <XAxis dataKey="date" tick={TICK} minTickGap={24} />
              <YAxis tick={TICK} tickFormatter={(v: number) => `$${v}`} width={56} />
              <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: '#F5F5F7' }} formatter={(v: number | undefined) => [money(v ?? 0, true), 'PNL']} />
              <Bar dataKey="pnl" radius={[4, 4, 0, 0]}>
                {m.daily.map(d => (
                  <Cell key={d.date} fill={d.pnl >= 0 ? '#22C55E' : '#EF4444'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-4 text-sm">
            <p className="text-gray-500">
              Worst Day PNL <span className="ml-1 font-semibold text-red-600">{m.worstDay ? money(m.worstDay.pnl, true) : '—'}</span>
            </p>
            <p className="text-gray-500">
              Best Day PNL <span className="ml-1 font-semibold text-green-600">{m.bestDay ? money(m.bestDay.pnl, true) : '—'}</span>
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-panel p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900">Drawdown</h2>
            <div className="flex w-fit items-center gap-1 rounded-lg bg-elevated p-1" role="group" aria-label="Drawdown units">
              {(['usd', 'pct'] as const).map(u => (
                <button
                  key={u}
                  type="button"
                  aria-pressed={ddMode === u}
                  onClick={() => setDdMode(u)}
                  className={[
                    'rounded-md px-3 py-1 text-xs font-medium transition-colors',
                    ddMode === u ? 'bg-primary-600/40 text-primary-400' : 'text-gray-600 hover:text-gray-900',
                  ].join(' ')}
                >
                  {u === 'usd' ? '$' : '%'}
                </button>
              ))}
            </div>
          </div>
          {m.equity.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={drawdownData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#26262F" />
                  <XAxis dataKey="date" tick={TICK} minTickGap={24} />
                  <YAxis
                    tick={TICK}
                    width={56}
                    tickFormatter={(v: number) => (ddMode === 'usd' ? `$${v}` : `${v}%`)}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    labelStyle={{ color: '#F5F5F7' }}
                    formatter={(v: number | undefined) => [
                      ddMode === 'usd' ? money(v ?? 0) : `${(v ?? 0).toFixed(2)}%`,
                      'Drawdown',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey={ddMode === 'usd' ? 'dd' : 'ddPct'}
                    stroke="#EF4444"
                    fill="#EF4444"
                    fillOpacity={0.15}
                  />
                </AreaChart>
              </ResponsiveContainer>
              <p className="mt-4 border-t border-gray-100 pt-4 text-sm text-gray-500">
                Max drawdown{' '}
                <span className="ml-1 font-semibold text-red-600">
                  {ddMode === 'usd' ? money(m.maxDrawdown) : `${m.maxDrawdownPct.toFixed(2)}%`}
                </span>
              </p>
            </>
          ) : (
            <div className="flex h-[260px] items-center justify-center text-sm text-gray-500">No data available</div>
          )}
        </div>
      </div>
    </div>
  )
}

export default Analytics
