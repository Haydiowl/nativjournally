import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Crosshair, FlaskConical, Gauge, TrendingUp, X } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import EmptyState from '../components/ui/EmptyState'
import ErrorState from '../components/ui/ErrorState'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import DarkSelect from '../components/ui/DarkSelect'
import { useApp } from '../context/AppContext'
import InfoHint from '../components/ui/InfoHint'
import { generateDiscoveries, type Discovery } from '../lib/edge/discoveries'
import { pnlSummary, profitFactor, rMultiples, realizedPnl, winLossRate } from '../lib/edge/metrics'
import { executionQuality, mistakeLabelComparison, moodOutcomes, planAdherence } from '../lib/edge/behavior'
import { snapshotBaseline } from '../lib/edge/experiments'
import type { ExperimentInput } from '../data/experiments'
import { rMultipleFor } from '../lib/pnl'
import { validateDataset } from '../lib/edge/validation'
import ExperimentModal, { type ExperimentPrefill } from '../components/edge/ExperimentModal'
import ExperimentCard from '../components/edge/ExperimentCard'
import ProgressView from '../components/edge/ProgressView'
import WeeklyReview from '../components/edge/WeeklyReview'
import Modal from '../components/ui/Modal'
import IconButton from '../components/ui/IconButton'

type EdgeTab = 'overview' | 'discoveries' | 'execution' | 'experiments' | 'progress'

const tabs: { id: EdgeTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'discoveries', label: 'Discoveries' },
  { id: 'execution', label: 'Execution' },
  { id: 'experiments', label: 'Experiments' },
  { id: 'progress', label: 'Progress' },
]

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

const fmtComp = (v: number, unit: '$' | '%' | 'R'): string => {
  if (unit === 'R') return `${v >= 0 ? '+' : ''}${v.toFixed(2)}R`
  if (unit === '%') return `${v.toFixed(1)}%`
  return money(v, true)
}

const labelVariant = (d: Discovery): 'info' | 'warning' | 'default' =>
  d.label === 'observation' ? 'info' : d.label === 'opportunity' ? 'warning' : 'default'

const inputClass =
  'rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500'

const sectionTitle = 'text-sm font-bold uppercase tracking-wider text-gray-400'
const divider = <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />

const MyEdge: React.FC = () => {
  const { trades, portfolios, experiments, addExperiment } = useApp()
  const [tab, setTab] = useState<EdgeTab>('overview')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [portfolio, setPortfolio] = useState('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const [expModal, setExpModal] = useState<{ open: boolean; prefill: ExperimentPrefill; key: string }>({
    open: false,
    prefill: {},
    key: '0',
  })
  const expKey = React.useRef(0)
  const [tutorialOpen, setTutorialOpen] = useState(false)
  const [tutorialStep, setTutorialStep] = useState(1)

  const openExperimentModal = (prefill: ExperimentPrefill) => {
    expKey.current += 1
    setExpModal({ open: true, prefill, key: String(expKey.current) })
  }

  const handleCreateExperiment = (input: ExperimentInput): string | null => {
    // Baseline freezes over the chosen window at creation time.
    const baseline = snapshotBaseline(trades, {
      baselineFrom: input.baselineFrom,
      baselineTo: input.baselineTo,
      portfolio: input.portfolio ?? 'all',
      adherenceSignal: input.adherenceSignal,
    })
    addExperiment(input, baseline)
    return null
  }

  const behaviorSuggestion = (d: Discovery): string => {
    switch (d.kind) {
      case 'fees':
        return 'Compare venues or instruments for cheaper execution and record every commission.'
      case 'mistakes':
      case 'mistake-focus':
        return 'Pick one concrete counter-behavior for the tagged situations and record adherence per trade.'
      case 'plan-adherence':
        return 'Answer the plan question before every trade and review partial answers weekly.'
      case 'mood-outcomes':
        return 'Define one pre-trade routine and record mood plus plan answers to test it.'
      default:
        return 'Review the supporting trades, define one rule change (entry filter, size, or skip rule), and log the next trades under it.'
    }
  }

  const startExperimentFrom = (d: Discovery) => {
    openExperimentModal({
      name: d.headline.length > 80 ? `${d.headline.slice(0, 77)}…` : d.headline,
      hypothesis: `${d.headline} ${d.explanation}`,
      behaviorChange: behaviorSuggestion(d),
      baselineFrom: d.dateRange?.from,
      baselineTo: d.dateRange?.to,
      discoveryId: d.id,
    })
  }

  const portfolioFilterOptions = useMemo(() => {
    const names = new Set<string>(portfolios.map(p => p.name))
    for (const t of trades) names.add(t.portfolio ?? 'Default Portfolio')
    return [
      { value: 'all', label: 'All portfolios' },
      ...[...names].sort((a, b) => a.localeCompare(b)).map(n => ({ value: n, label: n })),
    ]
  }, [portfolios, trades])

  const slice = useMemo(
    () => ({
      from: from || undefined,
      to: to || undefined,
      portfolio: portfolio === 'all' ? undefined : portfolio,
    }),
    [from, to, portfolio]
  )

  const result = useMemo(() => {
    try {
      return { ok: true as const, value: generateDiscoveries({ trades, ...slice }) }
    } catch (e) {
      return { ok: false as const, message: e instanceof Error ? e.message : 'Analysis failed.' }
    }
  }, [trades, slice])

  const health = useMemo(() => validateDataset(trades), [trades])
  const byId = useMemo(() => new Map(trades.map(t => [t.id, t])), [trades])
  const quality = useMemo(() => executionQuality(trades, slice), [trades, slice])
  const adherence = useMemo(() => planAdherence(trades, slice), [trades, slice])
  const moods = useMemo(() => moodOutcomes(trades, slice), [trades, slice])
  const mistakeLabels = useMemo(() => {
    const seen = new Map<string, string>()
    for (const t of trades) {
      for (const m of t.mistakes) {
        const key = m.trim().toLowerCase()
        if (key && !seen.has(key)) seen.set(key, m.trim())
      }
    }
    return [...seen.values()].map(label => ({ label, result: mistakeLabelComparison(trades, label, slice) }))
  }, [trades, slice])

  const openDiscovery = (kind: string) => {
    setTab('discoveries')
    setOpenId(kind)
    window.setTimeout(() => {
      document.getElementById(`discovery-${kind}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 120)
  }

  const resetFilters = () => {
    setFrom('')
    setTo('')
    setPortfolio('all')
  }

  if (!result.ok) {
    return (
      <div>
        <PageHeader title="My Edge" subtitle="Discover patterns in your trading" />
        <ErrorState
          title="Analysis unavailable"
          description={result.message}
          onRetry={resetFilters}
          retryLabel="Reset filters and retry"
        />
      </div>
    )
  }

  const { discoveries, coverage, eligibleCount, dateRange } = result.value

  const summary = useMemo(() => {
    const s = slice
    return {
      net: pnlSummary(trades, s),
      win: winLossRate(trades, s),
      pf: profitFactor(trades, s),
      r: rMultiples(trades, s),
    }
  }, [trades, slice])

  const observations = discoveries.filter(d => d.label === 'observation').length
  const opportunities = discoveries.filter(d => d.label === 'opportunity').length

  const guidance: string[] = []
  if (coverage.total > 0) {
    if (coverage.open > 0) {
      guidance.push(`${coverage.open} open trade${coverage.open === 1 ? ' is' : 's are'} excluded from realized metrics — unrealized P&L is not tracked.`)
    }
    const noStop = coverage.closed - coverage.withStop
    if (noStop > 0) {
      guidance.push(`${noStop} closed trade${noStop === 1 ? ' has' : 's have'} no stop loss — record stops to unlock R-multiple analysis. Risk is never inferred.`)
    }
    const noFee = coverage.total - coverage.withFee
    if (noFee > 0) {
      guidance.push(`${noFee} trade${noFee === 1 ? ' has' : 's have'} no recorded fee — net totals count recorded fees only.`)
    }
    if (health.bySeverity.error > 0) {
      guidance.push(`${health.bySeverity.error} record${health.bySeverity.error === 1 ? ' has' : 's have'} blocking errors (see counts below) — fix or exclude before trusting money metrics.`)
    }
  }

  const perTradeValue = (tradeId: string, unit: '$' | '%' | 'R'): string => {
    const t = byId.get(tradeId)
    if (!t) return '—'
    if (unit === 'R') {
      const r = rMultipleFor(t)
      return r === null || !Number.isFinite(r) ? '—' : fmtComp(r, 'R')
    }
    const v = realizedPnl(t)
    return v === null ? '—' : money(v, true)
  }

  return (
    <div>
      <PageHeader title="My Edge" subtitle="Discover patterns in your trading" />

      <div className="mb-5 flex flex-wrap items-end gap-3" aria-label="Analysis filters">
        <div>
          <label htmlFor="edge-from" className="mb-1.5 block text-sm font-medium text-gray-700">From</label>
          <input id="edge-from" type="date" value={from} onChange={e => setFrom(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="edge-to" className="mb-1.5 block text-sm font-medium text-gray-700">To</label>
          <input id="edge-to" type="date" value={to} onChange={e => setTo(e.target.value)} className={inputClass} />
        </div>
        <div>
          <span id="edge-portfolio-label" className="mb-1.5 block text-sm font-medium text-gray-700">Portfolio</span>
          <DarkSelect
            value={portfolio}
            onChange={setPortfolio}
            aria-label="Portfolio filter"
            options={portfolioFilterOptions}
            className="min-w-44"
          />
        </div>
        <Button variant="default" size="sm" type="button" onClick={resetFilters}>
          Reset filters
        </Button>
        <p className="w-full text-xs text-gray-500" aria-live="polite">
          {coverage.total === 0
            ? 'No trades in scope.'
            : `${eligibleCount} of ${coverage.total} in-scope trade${coverage.total === 1 ? '' : 's'} eligible for realized metrics.`}
        </p>
      </div>

      <div className="mb-6 flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-elevated p-1" role="tablist" aria-label="My Edge sections">
        {tabs.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={[
              'whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
              tab === t.id ? 'bg-primary-600/40 text-primary-400' : 'text-gray-600 hover:text-gray-900',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div>
          {coverage.total === 0 ? (
            <EmptyState
              icon={<Crosshair className="h-8 w-8" />}
              title="My Edge needs recorded trade history"
              description="Log closed trades — manually, from a CSV, a broker sync, or a screenshot — and this workspace will start finding patterns in setups, instruments, timing, and costs."
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                {[
                  { label: 'Eligible trades', value: String(eligibleCount) },
                  { label: 'Date range', value: dateRange ? `${dateRange.from} → ${dateRange.to}` : '—' },
                  { label: 'Net P&L', value: money(summary.net.value.total, true) },
                  { label: 'Win rate', value: `${summary.win.value.winRate.toFixed(1)}%` },
                  { label: 'Profit factor', value: summary.pf.value.factor === null ? '—' : summary.pf.value.factor.toFixed(2) },
                  { label: 'Avg R', value: summary.r.value.averageR === null ? '—' : `${summary.r.value.averageR >= 0 ? '+' : ''}${summary.r.value.averageR.toFixed(2)}R` },
                ].map(s => (
                  <div key={s.label} className="min-w-0 rounded-xl border border-gray-200 bg-panel p-4">
                    <p className="truncate text-xs text-gray-500" title={s.label}>{s.label}</p>
                    <p className="mt-1 truncate text-lg font-bold tabular-nums text-gray-900" title={s.value}>{s.value}</p>
                  </div>
                ))}
              </div>

              <section aria-label="Findings at a glance" className="mt-6 rounded-xl border border-gray-200 bg-panel p-5 sm:p-6">
                <h2 className={sectionTitle}>Findings at a glance</h2>
                {divider}
                {observations + opportunities === 0 ? (
                  <p className="text-sm text-gray-500">
                    No comparisons clear the bar yet — open Discoveries to see what each analysis needs.
                  </p>
                ) : (
                  <p className="text-sm text-gray-800">
                    {observations} observation{observations === 1 ? '' : 's'} and {opportunities} potential{' '}
                    {opportunities === 1 ? 'opportunity' : 'opportunities'} in the current scope. Open the{' '}
                    Discoveries tab for evidence and supporting trades.
                  </p>
                )}
              </section>

              <section aria-label="What would improve this analysis" className="mt-4 rounded-xl border border-gray-200 bg-panel p-5 sm:p-6">
                <h2 className={sectionTitle}>What would improve this analysis</h2>
                {divider}
                {guidance.length === 0 ? (
                  <p className="text-sm text-gray-500">No data issues found — every in-scope trade carries fees, stops, and strategy labels.</p>
                ) : (
                  <ul className="list-disc space-y-1.5 pl-5 text-sm text-gray-800">
                    {guidance.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                )}
                <p className="mt-3 text-xs text-gray-500">
                  Data Health: {health.bySeverity.error} errors · {health.bySeverity.warning} warnings ·{' '}
                  {health.bySeverity.info} notes across {health.datasetSize} trades. Session, duration, and
                  funding analysis are unavailable — the schema holds no session, exit-time, or swap data.
                </p>
              </section>
            </>
          )}
        </div>
      )}

      {tab === 'discoveries' && (
        <div>
          <h2 className={sectionTitle}>
            Edge Finder
            <InfoHint
              label="How Edge Finder works"
              content={
                <QuickEdgeGuide
                  isOpen={tutorialOpen}
                  onClose={() => setTutorialOpen(false)}
                  onNext={() => setTutorialStep((s) => Math.min(s + 1, 4))}
                  onBack={() => setTutorialStep((s) => Math.max(s - 1, 1))}
                  currentStep={tutorialStep}
                  totalSteps={4}
                />
              }
            />
          </h2>
          {divider}
          {coverage.total === 0 ? (
            <EmptyState
              icon={<Crosshair className="h-8 w-8" />}
              title="No trades to analyze"
              description="Edge Finder computes every finding from your actual closed trades. Log your first trades to see observations appear here — nothing is fabricated in the meantime."
            />
          ) : (
            <>
              <p className="mb-4 text-sm text-gray-500">
                Computed from your closed trades in scope. Open a finding for its metric, supporting trades,
                exclusions, and limitations.
              </p>
              <div className="grid gap-3">
                {discoveries.map(d => {
                  const open = openId === d.id
                  return (
                    <article
                      key={d.id}
                      id={`discovery-${d.id}`}
                      aria-label={`Discovery: ${d.headline}`}
                      data-discovery={d.id}
                      className="rounded-xl border border-gray-200 bg-panel p-5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={labelVariant(d)}>{d.labelText}</Badge>
                        <span className="text-xs text-gray-500">{d.metric}</span>
                      </div>
                      <h3 className="mt-2 text-base font-semibold text-gray-900">{d.headline}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-gray-600">{d.explanation}</p>
                      <p className="mt-2 text-xs text-gray-500">
                        {d.sampleSize} eligible trade{d.sampleSize === 1 ? '' : 's'}
                        {d.dateRange ? ` · ${d.dateRange.from} → ${d.dateRange.to}` : ''}
                        {d.comparison ? ` · ${d.comparison.aLabel}: ${fmtComp(d.comparison.aValue, d.comparison.unit)} vs ${d.comparison.bLabel}: ${fmtComp(d.comparison.bValue, d.comparison.unit)}` : ''}
                      </p>
                      {d.comparison && (
                        <div className="mt-3 grid grid-cols-2 gap-2" aria-label="Comparison">
                          {[
                            { label: d.comparison.aLabel, value: fmtComp(d.comparison.aValue, d.comparison.unit) },
                            { label: d.comparison.bLabel, value: fmtComp(d.comparison.bValue, d.comparison.unit) },
                          ].map(c => (
                            <div key={c.label} className="min-w-0 rounded-lg bg-elevated px-3 py-2">
                              <p className="truncate text-xs text-gray-500" title={c.label}>{c.label}</p>
                              <p className="truncate text-sm font-bold tabular-nums text-gray-900" title={c.value}>{c.value}</p>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="mt-3">
                        <p className="text-xs font-medium text-gray-500">Limitations</p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-gray-500">
                          {d.limitations.map((l, i) => (
                            <li key={i}>{l}</li>
                          ))}
                        </ul>
                      </div>
                      {d.tradeIds.length > 0 && (
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => setOpenId(open ? null : d.id)}
                            aria-expanded={open}
                            className="text-sm font-medium text-primary-400 transition-colors hover:text-primary-300"
                          >
                            {open ? 'Hide' : 'Show'} supporting trades ({d.tradeIds.length})
                          </button>
                        </div>
                      )}
                      {(d.label === 'observation' || d.label === 'opportunity') && d.tradeIds.length > 0 && (
                        <div className="mt-3">
                          <Button
                            variant="default"
                            size="sm"
                            type="button"
                            onClick={() => startExperimentFrom(d)}
                            aria-label={`Start experiment from ${d.id}`}
                          >
                            Start experiment
                          </Button>
                        </div>
                      )}
                        {open && (
                          <div className="mt-2 overflow-hidden rounded-lg border border-line">
                              <ul className="divide-y divide-line/60">
                                {d.tradeIds.map(id => {
                                  const t = byId.get(id)
                                  if (!t) return null
                                  return (
                                    <li key={id} className="flex items-center gap-2 px-3 py-2 text-sm">
                                      <span className="shrink-0 tabular-nums text-gray-500">{t.date}</span>
                                      <Link
                                        to={`/trade/${t.id}`}
                                        aria-label={`View trade ${t.id}`}
                                        className="min-w-0 flex-1 truncate font-semibold text-gray-900 hover:text-primary-400"
                                      >
                                        {t.symbol}
                                      </Link>
                                      <span className="shrink-0 text-xs uppercase text-gray-500">{t.side}</span>
                                      <span className="shrink-0 tabular-nums text-gray-800">{perTradeValue(t.id, d.comparison?.unit ?? '$')}</span>
                                    </li>
                                  )
                                })}
                              </ul>
                              {Object.keys(d.excluded).length > 0 && (
                                <p className="border-t border-line bg-elevated px-3 py-2 text-xs text-gray-500">
                                  Excluded:{' '}
                                  {Object.entries(d.excluded).map(([k, v]) => `${v} ${k.replace(/-/g, ' ')}`).join(' · ')}
                                </p>
                              )}
                            </div>
                          )}
                    </article>
                  )
                })}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'execution' && (
        <div>
          <h2 className={sectionTitle}>Execution quality vs outcome</h2>
          {divider}
          {coverage.total === 0 ? (
            <EmptyState
              icon={<Gauge className="h-8 w-8" />}
              title="No trades to review"
              description="Execution quality compares your recorded behavior — plan answers, moods, mistake tags, stops, and costs — against realized outcomes. Log closed trades with behavior context to fill this view."
            />
          ) : (
            <>
              <p className="mb-4 text-sm text-gray-500">
                Quality is shown as separate dimensions with visible formulas — never collapsed into a
                single score. Unanswered criteria and unrecorded answers are excluded from comparisons,
                never scored as failures.
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  {
                    label: 'Mistake-tagged',
                    value: `${quality.value.mistakeTagged} trades (${quality.value.mistakeRate.toFixed(1)}%)`,
                  },
                  {
                    label: 'Stop coverage',
                    value: `${quality.value.withStop} of ${quality.meta.eligibleCount} (${quality.value.stopRate.toFixed(1)}%)`,
                  },
                  {
                    label: 'Avg realized R',
                    value: quality.value.avgR === null ? '—' : `${quality.value.avgR >= 0 ? '+' : ''}${quality.value.avgR.toFixed(2)}R`,
                  },
                  {
                    label: 'Fee drag',
                    value: quality.value.feeDrag.pct === null ? money(quality.value.feeDrag.recorded, true) : `${quality.value.feeDrag.pct.toFixed(1)}% of gross`,
                  },
                ].map(s => (
                  <div key={s.label} className="min-w-0 rounded-xl border border-gray-200 bg-panel p-4">
                    <p className="truncate text-xs text-gray-500" title={s.label}>{s.label}</p>
                    <p className="mt-1 truncate text-base font-bold tabular-nums text-gray-900" title={s.value}>{s.value}</p>
                  </div>
                ))}
              </div>

              <section aria-label="Plan adherence" className="mt-4 rounded-xl border border-gray-200 bg-panel p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-gray-900">Plan adherence</h3>
                  <Button variant="default" size="sm" type="button" onClick={() => openDiscovery('plan-adherence')}>
                    Open discovery
                  </Button>
                </div>
                {divider}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-gray-500">
                        <th className="pb-2 pr-3 font-medium">Answer</th>
                        <th className="pb-2 pr-3 text-right font-medium">Trades</th>
                        <th className="pb-2 pr-3 text-right font-medium">Total</th>
                        <th className="pb-2 pr-3 text-right font-medium">Avg</th>
                        <th className="pb-2 text-right font-medium">Win rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {adherence.value.groups.map(g => (
                        <tr key={g.answer}>
                          <td className="py-2 pr-3 text-gray-800">
                            {g.answer === '(unrecorded)' ? 'Unrecorded' : g.answer === 'partial' ? 'Partially' : g.answer === 'yes' ? 'Yes' : 'No'}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums text-gray-900">{g.count}</td>
                          <td className="py-2 pr-3 text-right tabular-nums text-gray-900">{money(g.total, true)}</td>
                          <td className="py-2 pr-3 text-right tabular-nums text-gray-900">{money(g.average, true)}</td>
                          <td className="py-2 text-right tabular-nums text-gray-900">{g.count > 0 ? `${g.winRate.toFixed(1)}%` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-xs text-gray-500">
                  Answers are self-reported per trade. Association only — following the plan does not
                  cause the difference on its own.
                </p>
              </section>

              <section aria-label="Mood outcomes" className="mt-4 rounded-xl border border-gray-200 bg-panel p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-gray-900">Recorded moods</h3>
                  <Button variant="default" size="sm" type="button" onClick={() => openDiscovery('mood-outcomes')}>
                    Open discovery
                  </Button>
                </div>
                {divider}
                {moods.value.groups.length === 0 ? (
                  <p className="text-sm text-gray-500">No moods recorded in scope — add a pre-trade mood when logging a trade.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-gray-500">
                          <th className="pb-2 pr-3 font-medium">Mood</th>
                          <th className="pb-2 pr-3 text-right font-medium">Trades</th>
                          <th className="pb-2 pr-3 text-right font-medium">Avg</th>
                          <th className="pb-2 text-right font-medium">Win rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/60">
                        {moods.value.groups.map(g => (
                          <tr key={g.mood}>
                            <td className="py-2 pr-3 text-gray-800">{g.mood}</td>
                            <td className="py-2 pr-3 text-right tabular-nums text-gray-900">{g.count}</td>
                            <td className="py-2 pr-3 text-right tabular-nums text-gray-900">{money(g.average, true)}</td>
                            <td className="py-2 text-right tabular-nums text-gray-900">{g.count > 0 ? `${g.winRate.toFixed(1)}%` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="mt-3 text-xs text-gray-500">
                  Mood labels are your own words for context, not measurements or diagnoses.
                </p>
              </section>

              <section aria-label="Mistake labels" className="mt-4 rounded-xl border border-gray-200 bg-panel p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-gray-900">Mistake labels</h3>
                  <Button variant="default" size="sm" type="button" onClick={() => openDiscovery('mistake-focus')}>
                    Open mistake analysis
                  </Button>
                </div>
                {divider}
                {mistakeLabels.length === 0 ? (
                  <p className="text-sm text-gray-500">No mistake tags in scope — tag rule breaks on review to compare them here.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-gray-500">
                          <th className="pb-2 pr-3 font-medium">Label</th>
                          <th className="pb-2 pr-3 text-right font-medium">Tagged</th>
                          <th className="pb-2 text-right font-medium">Tagged total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/60">
                        {mistakeLabels.map(({ label, result }) => (
                          <tr key={label}>
                            <td className="py-2 pr-3 text-gray-800">{label}</td>
                            <td className="py-2 pr-3 text-right tabular-nums text-gray-900">{result.value.tagged.count}</td>
                            <td className="py-2 text-right tabular-nums text-gray-900">{money(result.value.tagged.total, true)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="mt-3 text-xs text-gray-500">
                  Tags are user-selected labels, not diagnoses. Comparisons need at least 3 tagged and
                  3 untagged trades.
                </p>
              </section>

              <section aria-label="Execution checklist coverage" className="mt-4 rounded-xl border border-gray-200 bg-panel p-5 sm:p-6">
                <h3 className="text-base font-semibold text-gray-900">Checklist coverage</h3>
                {divider}
                <ul className="space-y-1.5 text-sm">
                  {quality.value.checks.map(c => (
                    <li key={c.id} className="flex items-center justify-between gap-2">
                      <span className="text-gray-800">{c.label}</span>
                      <span className="shrink-0 tabular-nums text-gray-500">
                        {c.yes} yes · {c.no} no · {c.unanswered} unanswered
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
        </div>
      )}

      {tab === 'experiments' && (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className={sectionTitle}>Improvement experiments</h2>
            <Button variant="primary" size="sm" type="button" onClick={() => openExperimentModal({})}>
              New experiment
            </Button>
          </div>
          {divider}
          {experiments.length === 0 ? (
            <EmptyState
              icon={<FlaskConical className="h-8 w-8" />}
              title="No experiments yet"
              description="Turn an Edge Finder pattern into a test: name the behavior change, pick how adherence is measured, freeze a baseline, and track the next trades. Or start one directly from any discovery."
            />
          ) : (
            <>
              {(['active', 'planned', 'paused'] as const).map(group => {
                const list = experiments.filter(e => e.status === group)
                if (list.length === 0) return null
                return (
                  <div key={group} className="mb-5">
                    <h3 className="mb-2 text-sm font-semibold capitalize text-gray-800">{group}</h3>
                    <div className="grid gap-3">
                      {list.map(e => (
                        <ExperimentCard key={e.id} experiment={e} />
                      ))}
                    </div>
                  </div>
                )
              })}
              {experiments.some(e => e.status === 'completed' || e.status === 'abandoned') && (
                <div className="mb-2">
                  <h3 className="mb-2 text-sm font-semibold text-gray-800">History</h3>
                  <div className="grid gap-3">
                    {experiments
                      .filter(e => e.status === 'completed' || e.status === 'abandoned')
                      .map(e => (
                        <ExperimentCard key={e.id} experiment={e} />
                      ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'progress' && (
        <div>
          <h2 className={sectionTitle}>Progress over time</h2>
          {divider}
          {coverage.total === 0 ? (
            <EmptyState
              icon={<TrendingUp className="h-8 w-8" />}
              title="Nothing to chart yet"
              description="Monthly performance, mistake frequency, and weekly reviews appear here once trades are logged. Improving numbers describe the past — they never prove a strategy is profitable."
            />
          ) : (
            <div className="grid gap-4">
              <ProgressView trades={trades} />
              <section aria-label="Weekly reviews">
                <h3 className="mb-2 text-base font-semibold text-gray-900">Weekly reviews</h3>
                <WeeklyReview />
              </section>
            </div>
          )}
        </div>
      )}
      <ExperimentModal
        isOpen={expModal.open}
        onClose={() => setExpModal(m => ({ ...m, open: false }))}
        formKey={expModal.key}
        prefill={expModal.prefill}
        portfolioOptions={portfolioFilterOptions}
        onCreate={handleCreateExperiment}
      />
    </div>
  )
}

const QuickEdgeGuide: React.FC<{
  isOpen: boolean
  onClose: () => void
  onNext: () => void
  onBack: () => void
  currentStep: number
  totalSteps: number
}> = ({
  isOpen,
  onClose,
  onNext,
  onBack,
  currentStep,
  totalSteps,
}) => {
  if (!isOpen) return null

  const steps: React.ReactNode[] = [
    /* Step 1 */
    <div
      key={1}
      className="space-y-4">
      <h3 className="text-lg font-semibold text-gray-900">Step 1 of {totalSteps}: Discover patterns</h3>
      <p className="text-sm text-gray-500">
        Edge Finder analyzes your recorded closed trades to identify potential performance patterns
        across supported dimensions — setup, instrument, session, and recorded behavior such as
        plan adherence, mood, or mistake tags. It compares groups of trades and surface metrics
        like net P&L, win rate, profit factor, and expectancy.
      </p>
      <p className="text-xs text-gray-500 mt-1">
        A historical pattern is not proof that a strategy will remain profitable — it is a
        starting point for further investigation.
      </p>
    </div>,
    /* Step 2 */
    <div
      key={2}
      className="space-y-4">
      <h3 className="text-lg font-semibold text-gray-900">Step 2 of {totalSteps}: Inspect the evidence</h3>
      <p className="text-sm text-gray-500">
        Select a discovery to view its sample size, date range, metrics (net P&L, win rate,
        profit factor, expectancy), comparison groups, and the underlying trades that support it.
        Use the "Supporting trades" toggle to reveal individual trade entries.
      </p>
      <p className="text-xs text-gray-500 mt-1">
        Emphasize that a historical pattern is not proof that a strategy will remain profitable.
      </p>
    </div>,
    /* Step 3 */
    <div
      key={3}
      className="space-y-4">
      <h3 className="text-lg font-semibold text-gray-900">Step 3 of {totalSteps}: Start an improvement experiment</h3>
      <p className="text-sm text-gray-500">
        When a discovery looks promising, turn it into a measurable experiment. Select a specific
        behavior to test, define a target sample or period, freeze a baseline, and track adherence
        going forward. Experiments are created from the Discoveries tab — name the behavior change,
        pick how adherence is measured, and set a baseline window.
      </p>
      <p className="text-xs text-gray-500 mt-1">
        This feature is forthcoming — the experiment-creation workflow is under active development.
        For now, use the "New experiment" button on the Experiments tab to get started.
      </p>
    </div>,
    /* Step 4 */
    <div
      key={4}
      className="space-y-4">
      <h3 className="text-lg font-semibold text-gray-900">Step 4 of {totalSteps}: Review progress</h3>
      <p className="text-sm text-gray-500">
        Track adherence, compare relevant metrics, and review results in Weekly Review. Remember:
        a small sample is not conclusive proof. Use the evidence to inform position sizing and
        risk management, not as decisive validation.
      </p>
      <p className="text-xs text-gray-500 mt-1">
        The Weekly Review aggregates adherence data and performance trends — it does not treat
        a small sample as conclusive proof of an edge.
      </p>
    </div>,
  ]

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title="Quick guide: Edge Finder"
      description="Learn how to discover, inspect, and act on patterns in your trading."
      size="md"
    >
      <div className="flex flex-col h-full">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <span className="text-sm text-gray-600">Step {currentStep} of {totalSteps}</span>
          <IconButton
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label="Close tutorial"
          >
            <X className="h-5 w-5" />
          </IconButton>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4">{steps[currentStep - 1]}</div>
        <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            disabled={currentStep === 1}
          >
            Back
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={onNext}
          >
            {currentStep === totalSteps ? 'Finish' : 'Next'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export default MyEdge
