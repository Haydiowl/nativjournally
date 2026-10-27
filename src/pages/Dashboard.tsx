import React, { useState, useMemo, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { useApp } from '../context/AppContext'
import { applyShellFilters, ALL_PORTFOLIOS, tradePortfolio } from '../store/shellFilters'
import { computeMetrics, computeEquityCurve } from '../hooks/useDashboardMetrics'
import { computeAnalytics } from '../hooks/useAnalyticsMetrics'
import PageHeader from '../components/PageHeader'
import Button from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'
import Select from '../components/ui/Select'
import ShellFilterBanner from '../components/shell/ShellFilterBanner'
import DashboardToolbar from '../components/dashboard/DashboardToolbar'
import SectionCard from '../components/dashboard/SectionCard'
import InfoHint from '../components/ui/InfoHint'
import { SkeletonCard } from '../components/ui/Skeleton'
import ProfitGoalPanel from '../components/dashboard/ProfitGoalPanel'
import RemindersPanel from '../components/dashboard/RemindersPanel'
import MiniCalendar from '../components/dashboard/MiniCalendar'
import AllTrades from '../components/dashboard/AllTrades'

type StatsRange = '7d' | 'month' | '3m' | 'all' | 'custom'
type ChartRange = 'month' | '3m' | 'year' | 'all' | 'custom'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

const isoToday = (): string => new Date().toISOString().slice(0, 10)

const shiftDays = (iso: string, days: number): string => {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

const rangeWindow = (
  range: StatsRange | ChartRange,
  customFrom: string,
  customTo: string
): { from: string; to: string; label: string } => {
  const today = isoToday()
  switch (range) {
    case '7d':
      return { from: shiftDays(today, -6), to: today, label: '7 days' }
    case 'month':
      return { from: shiftDays(today, -29), to: today, label: 'month' }
    case '3m':
      return { from: shiftDays(today, -89), to: today, label: '3 months' }
    case 'year':
      return { from: shiftDays(today, -364), to: today, label: 'year' }
    case 'custom':
      return {
        from: customFrom || '0000-01-01',
        to: customTo || today,
        label: 'selected period',
      }
    case 'all':
    default:
      return { from: '0000-01-01', to: today, label: 'period' }
  }
}

const TICK = { fill: '#8B9098', fontSize: 11 }
const TOOLTIP_STYLE = { backgroundColor: '#1C1D22', border: '1px solid #26262F', borderRadius: 8, fontSize: 12 }

const formatAxisDate = (iso: string): string =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

const formatAxisMoney = (v: number): string =>
  `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US')}`

const rangePills: { id: StatsRange; label: string }[] = [
  { id: 'custom', label: 'Custom' },
  { id: '7d', label: '7D' },
  { id: 'month', label: 'This month' },
  { id: '3m', label: '3M' },
  { id: 'all', label: 'All time' },
]

const Dashboard: React.FC = () => {
  const navigate = useNavigate()
  const { trades, shellFilters, portfolios } = useApp()
  const [statsRange, setStatsRange] = useState<StatsRange>('all')
  const [chartRange, setChartRange] = useState<ChartRange>('all')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 350)
    return () => clearTimeout(timer)
  }, [])

  const accountTrades = useMemo(() => {
    if (shellFilters.portfolio === ALL_PORTFOLIOS) return trades
    return trades.filter(t => tradePortfolio(t) === shellFilters.portfolio)
  }, [trades, shellFilters.portfolio])

  const visibleTrades = useMemo(() => applyShellFilters(trades, shellFilters), [trades, shellFilters])

  const accountStart = useMemo(() => {
    if (shellFilters.portfolio === ALL_PORTFOLIOS) {
      return portfolios.reduce((s, p) => s + p.startingBalance, 0)
    }
    return portfolios.find(p => p.name === shellFilters.portfolio)?.startingBalance ?? 0
  }, [portfolios, shellFilters.portfolio])

  const accountPnl = useMemo(() => accountTrades.reduce((s, t) => s + t.pnl, 0), [accountTrades])

  const statsWindow = rangeWindow(statsRange, shellFilters.dateFrom, shellFilters.dateTo)
  const statsTrades = useMemo(
    () => visibleTrades.filter(t => t.date >= statsWindow.from && t.date <= statsWindow.to),
    [visibleTrades, statsWindow.from, statsWindow.to]
  )
  const metrics = useMemo(() => computeMetrics(statsTrades), [statsTrades])
  const analytics = useMemo(() => computeAnalytics(statsTrades), [statsTrades])

  const chartWindow = rangeWindow(chartRange, shellFilters.dateFrom, shellFilters.dateTo)

  const { chartPoints, periodFirst, periodLast } = useMemo(() => {
    const full = computeEquityCurve(accountTrades)
    let running = accountStart
    let first = accountStart
    let seenStart = false
    const pts: { date: string; balance: number }[] = []
    for (const p of full) {
      if (p.date < chartWindow.from) {
        running += p.dailyPnl
        continue
      }
      if (p.date > chartWindow.to) break
      if (!seenStart) {
        first = running
        seenStart = true
      }
      running += p.dailyPnl
      pts.push({ date: p.date, balance: Math.round(running * 100) / 100 })
    }
    return { chartPoints: pts, periodFirst: first, periodLast: running }
  }, [accountTrades, accountStart, chartWindow.from, chartWindow.to])

  const periodPct =
    periodFirst !== 0 ? ((periodLast - periodFirst) / Math.abs(periodFirst)) * 100 : 0
  const chartLabel =
    chartRange === 'month' ? 'Last 30 Days' : chartRange === '3m' ? 'Last 3 Months' : chartRange === 'year' ? 'Last 12 Months' : 'All Time'

  const sparkData = useMemo(
    () => computeEquityCurve(statsTrades).map(p => ({ v: p.cumulativePnl })),
    [statsTrades]
  )

  if (trades.length === 0) {
    return (
      <div>
        <PageHeader
          title="Dashboard"
          subtitle="Overview of your trading performance"
          actions={
            <Button variant="primary" size="sm" onClick={() => navigate('/add-trade', { state: { from: '/' } })}>
              Add Your First Trade
            </Button>
          }
        />
        <EmptyState
          title="No trades yet"
          description="Start tracking your trades to see performance analytics, equity curves, and insights."
          action={{ label: 'Add Trade', onClick: () => navigate('/add-trade', { state: { from: '/' } }) }}
        />
      </div>
    )
  }

  return (
    /* Phase 2 §1 — the large page-level gradient has been REMOVED. The dashboard
       returns to the normal nativJournal surface (`bg-panel` cards on the app
       background). The blue accent now lives only inside the balance chart
       (§2), where it belongs. */
    <div>
      {/* §1/§2 — no search / filter / date-range / portfolio controls here; the
          page opens straight into overview content with only the Log Trade
          action, which is a page action rather than a global header control. */}
      <div className="mb-4">
        <DashboardToolbar />
        <ShellFilterBanner filtered={visibleTrades.length} total={trades.length} />
      </div>

      {loading ? (
        <div role="status" aria-label="Loading dashboard">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <SkeletonCard />
              <SkeletonCard />
            </div>
            <div className="space-y-4">
              <SkeletonCard />
              <SkeletonCard />
            </div>
          </div>
        </div>
      ) : (
      <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="flex h-full min-w-0 flex-col lg:col-span-2">
          <SectionCard
            className="flex-1"
            labelledBy="Account balance chart"
            title="Account balance"
            subtitle={`Your running balance over ${chartLabel.toLowerCase()}.`}
            info={
              <InfoHint content="Each point is your account balance at the end of a day. The shaded area under the line highlights the trend; hover the chart for the exact balance on any date." />
            }
            /* Phase 2 §3 — the range dropdown and the Custom button form one
               unified control group: identical height (h-9), vertical alignment,
               border radius, internal padding (px-3) and text alignment
               (both left-aligned). */
            action={
              <div className="flex items-center gap-2">
                {/* Phase 1 §2: the duplicate "Custom" control and the
                    "Custom" range option are both gone. Nothing replaced them —
                    the remaining range control stands alone. */}
                <div className="w-32">
                  <Select
                    aria-label="Chart range"
                    value={chartRange}
                    onChange={e => setChartRange(e.target.value as ChartRange)}
                    options={[
                      { value: 'month', label: 'Month' },
                      { value: '3m', label: '3 Months' },
                      { value: 'year', label: 'Year' },
                      { value: 'all', label: 'All' },
                    ]}
                    size="md"
                  />
                </div>
              </div>
            }
          >
            {chartPoints.length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart data={chartPoints} margin={{ left: 8, right: 8, top: 8 }}>
                  {/* Phase 2 §2 — the gradient belongs to the CHART, not the page.
                      A vertical SVG gradient on the area underneath the curve, so
                      it follows the plotted shape exactly and fades out toward the
                      bottom. nativJournal's blue (#3B82F6 -> #2563EB -> transparent)
                      keeps the brand direction; the crisp light stroke keeps the
                      line itself clearly visible against the dark surface. */}
                  <defs>
                    <linearGradient id="balanceAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3B82F6" stopOpacity={0.42} />
                      <stop offset="45%" stopColor="#2563EB" stopOpacity={0.20} />
                      <stop offset="100%" stopColor="#2563EB" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="date" tick={TICK} minTickGap={48} tickFormatter={formatAxisDate} />
                  <YAxis tick={TICK} width={64} tickFormatter={formatAxisMoney} />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    labelStyle={{ color: '#F5F5F7' }}
                    labelFormatter={(v: string) => formatAxisDate(v)}
                    formatter={(v: number | undefined) => [money(v ?? 0), 'Balance']}
                  />
                  <Area
                    type="linear"
                    dataKey="balance"
                    stroke="#F5F5F7"
                    strokeWidth={2}
                    fill="url(#balanceAreaFill)"
                    dot={false}
                    activeDot={{ r: 3.5, fill: '#F5F5F7', stroke: '#131315', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-[300px] items-center justify-center text-sm text-gray-500">
                No data available for this range
              </div>
            )}
            <p className="mt-2 text-center text-sm text-gray-400">
              {chartPoints.length === 0 ? (
                <>No activity this {chartWindow.label}</>
              ) : (
                <>
                  Account {periodLast >= periodFirst ? 'increased' : 'decreased'} by{' '}
                  {Math.abs(periodPct).toFixed(1)}% this {chartWindow.label}{' '}
                  <span className={periodLast >= periodFirst ? 'text-green-600' : 'text-red-600'}>
                    {periodLast >= periodFirst ? '↗' : '↘'}
                  </span>
                </>
              )}
            </p>
          </SectionCard>

        </div>

        {/* Phase 4 §1/§2 — this column spans BOTH grid rows. The pills and KPI
            tiles hug their content (no flex-1 / auto-rows-fr stretch), and Key
            Reminders sits directly beneath the tiles and fills the leftover
            column height, so its bottom edge lands on Profit Goal's bottom
            line. `min-h-0` keeps the column's intrinsic size out of the grid's
            row sizing, so a long reminder list scrolls inside the card instead
            of growing the dashboard. `min-w-0` (Correction Phase 2) lets the
            1fr track shrink below the KPI tiles' intrinsic width, so the KPI
            section can never extend past the dashboard container. Below `lg`
            the column is a plain stacked block: no row-span and no fill. */}
        <div className="flex min-h-0 min-w-0 flex-col gap-4 lg:row-span-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-gray-200 bg-panel p-1" role="tablist" aria-label="Statistics range">
            {rangePills.map(p => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={statsRange === p.id}
                onClick={() => setStatsRange(p.id)}
                className={[
                  'flex-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                  statsRange === p.id ? 'bg-elevated text-gray-900' : 'text-gray-600 hover:text-gray-900',
                ].join(' ')}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Phase 4 §1 — the KPI section hugs its content. The grid still
              keeps same-row tiles the same height (default row stretch), but
              nothing stretches the block itself to the chart's height.
              Correction Phase 2: `min-w-0` on the grid and every tile lets the
              tracks shrink inside the sidebar column at 1024–1439px (where a
              fixed donut + unbreakable value text previously forced the grid
              past its container), and the tiles drop to one column below `sm`
              so 390px never squeezes a two-up row. On the desktop sidebar
              column (lg, 1024–1439px) the two-up tiles are only ~110–150px
              wide, so padding tightens and the value text steps one step
              smaller to keep money strings and labels from clipping. */}
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex min-w-0 flex-col rounded-lg border border-gray-200 bg-panel p-3 lg:p-3">
              <p className="flex items-center gap-1 text-[11px] text-gray-500">
                Total P&L
                <InfoHint content="Sum of the realised profit and loss of every trade in the selected period." />
              </p>
              <p className={`mt-1 text-base lg:text-[15px] xl:text-xl font-bold ${metrics.totalPnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                {money(metrics.totalPnl, true)}
              </p>
              <p className="mt-0.5 text-xs text-gray-500">{metrics.totalTrades} trades</p>
              {sparkData.length > 1 && (
                <ResponsiveContainer width="100%" height={44}>
                  <AreaChart data={sparkData}>
                    <Area type="monotone" dataKey="v" stroke={metrics.totalPnl >= 0 ? '#22C55E' : '#EF4444'} strokeWidth={1.5} fill={metrics.totalPnl >= 0 ? '#22C55E' : '#EF4444'} fillOpacity={0.2} isAnimationActive={false} />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="flex min-w-0 flex-col rounded-lg border border-gray-200 bg-panel p-3 lg:p-3">
              <p className="flex items-center gap-1 text-[11px] text-gray-500">
                Win Rate
                <InfoHint content="The share of closed trades that finished in profit. Break-even results are excluded." />
              </p>
              {/* Correction Phase 2: wrap below the donut on very narrow tiles
                  instead of forcing the track wider than its container. */}
              <div className="mt-1 flex flex-wrap items-center gap-2.5">
                <span className="relative inline-flex h-16 w-16 shrink-0 items-center justify-center" role="img" aria-label={`Win rate ${metrics.winRate.toFixed(1)} percent`}>
                  <svg viewBox="0 0 64 64" className="absolute inset-0 h-16 w-16 -rotate-90">
                    <circle cx="32" cy="32" r="26" fill="none" stroke="#26262F" strokeWidth="7" />
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke={metrics.winRate >= 50 ? '#22C55E' : metrics.winRate >= 40 ? '#EAB308' : '#EF4444'}
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray={`${(metrics.winRate / 100) * 2 * Math.PI * 26} ${2 * Math.PI * 26}`}
                    />
                  </svg>
                  <span className="text-sm font-bold text-gray-900">{metrics.winRate.toFixed(0)}%</span>
                </span>
                <div className="min-w-0">
                  <p className="text-base lg:text-[15px] xl:text-xl font-bold text-gray-900">{metrics.winRate.toFixed(1)}%</p>
                  <p className="text-xs text-gray-500">
                    {metrics.winningTrades}W / {metrics.losingTrades}L
                  </p>
                </div>
              </div>
            </div>
            <div className="flex min-w-0 flex-col rounded-lg border border-gray-200 bg-panel p-3 lg:p-3">
              <p className="flex items-center gap-1 text-[11px] text-gray-500">
                Avg Risk Reward
                <InfoHint content="Average reward divided by average risk across your trades. Above 1R means your winners outweigh your losers on risk." />
              </p>
              <p className="mt-1 text-base lg:text-[15px] xl:text-xl font-bold text-gray-900">
                {analytics.avgRR != null ? `${analytics.avgRR >= 0 ? '+' : ''}${analytics.avgRR.toFixed(2)}R` : '0.00R'}
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-elevated">
                <div
                  className={`h-full rounded-full ${metrics.totalPnl >= 0 ? 'bg-green-500' : 'bg-red-500'}`}
                  style={{ width: `${analytics.avgRR != null ? Math.min(100, (Math.abs(analytics.avgRR) / 10) * 100) : 0}%` }}
                />
              </div>
            </div>
            <div className="flex min-w-0 flex-col rounded-lg border border-gray-200 bg-panel p-3 lg:p-3">
              <p className="flex items-center gap-1 text-[11px] text-gray-500">
                Profit Factor
                <InfoHint content="Gross profit divided by gross loss. Above 1.00 is profitable; the bar shows how far past that mark you are." />
              </p>
              <p className="mt-1 text-base lg:text-[15px] xl:text-xl font-bold text-gray-900">
                {metrics.profitFactor >= 999 ? '∞' : metrics.profitFactor.toFixed(2)}
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-elevated">
                <div
                  className={`h-full rounded-full ${metrics.profitFactor >= 1 ? 'bg-green-500' : 'bg-red-500'}`}
                  style={{ width: `${Math.min(100, (metrics.profitFactor / 10) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Phase 4 §2 — Key Reminders fills whatever height is left in the
              column; its inner list scrolls instead of stretching the card. */}
          <RemindersPanel />
        </div>

        {/* Phase 1 §4 — Profit Goal keeps its shared desktop height; Key
            Reminders (in the right column above) fills to the same bottom
            line. Below `lg` they stack and size to their own content. */}
        <div className="lg:col-span-2">
          <ProfitGoalPanel currentPnl={accountPnl} currentBalance={accountStart + accountPnl} />
        </div>
      </div>

      {/* §4 — Recent Trades removed; nothing replaces it in the grid.
          §5 — Calendar spans the full dashboard content width. */}
      <div className="mt-4">
        <MiniCalendar trades={visibleTrades} />
      </div>

      {/* §6 — ALL TRADES, immediately after the calendar, handing off to the
          Trade Logs route (never Journal). */}
      <div className="mt-4">
        <AllTrades trades={visibleTrades} />
      </div>
      </>
      )}
    </div>
  )
}

export default Dashboard
