import type { Experiment, ExperimentStatus, WeekSnapshot } from '../../data/experiments'
import type { Trade } from '../../data/trades'
import {
  breakdown,
  equityProgression,
  partitionTrades,
  pnlSummary,
  profitFactor,
  rMultiples,
  selectRealized,
  winLossRate,
} from './metrics'
import { executionQuality } from './behavior'
import { experimentWindow, signalReport } from './experiments'

/**
 * Weekly review generation (My Edge, Phase 5). Pure functions: given trades,
 * experiments, a week start and a portfolio scope, produce a frozen snapshot.
 * The UI saves that snapshot verbatim — reopening a saved review never
 * regenerates it.
 *
 * The suggested priority follows fixed, documented rules in order and never
 * promises profit. It names the single most actionable gap, not a diagnosis.
 */

const DAY_MS = 86400000

/** Monday (YYYY-MM-DD) of the week containing `dateStr`, timezone-stable. */
export function mondayOf(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr)
  if (!m) return ''
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)
  if (Number.isNaN(d.getTime())) return ''
  const back = (d.getDay() + 6) % 7 // days since Monday
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, 12)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${monday.getFullYear()}-${p(monday.getMonth() + 1)}-${p(monday.getDate())}`
}

/** Inclusive Monday..Sunday range for a week start (UTC date math: DST-safe). */
export function weekRange(weekStart: string): { from: string; to: string } {
  const end = new Date(`${weekStart}T12:00:00Z`).getTime() + 6 * DAY_MS
  return { from: weekStart, to: new Date(end).toISOString().slice(0, 10) }
}

export interface WeeklyGenInput {
  trades: Trade[]
  experiments: Experiment[]
  weekStart: string
  portfolio?: string
  /** Minimal journal refs for linkage counts: `{ id, tradeId? }`. */
  journalEntries?: { id: string; tradeId?: string }[]
}

export function generateWeeklyReview(input: WeeklyGenInput): WeekSnapshot {
  const { from, to } = weekRange(input.weekStart)
  const scope = input.portfolio && input.portfolio !== 'all' ? input.portfolio : undefined
  const part = partitionTrades(input.trades, { from, to, ...(scope ? { portfolio: scope } : {}) })
  const sel = selectRealized(part.inScope)
  const eligible = sel.eligible
  const ids = eligible.map(t => t.id)

  const pnl = pnlSummary(eligible)
  const wl = winLossRate(eligible)
  const pf = profitFactor(eligible)
  const r = rMultiples(eligible)
  const eq = equityProgression(eligible)
  const fees = eligible.filter(t => typeof t.fee === 'number' && Number.isFinite(t.fee))
  const feeTotal = fees.reduce((s, t) => s + (t.fee as number), 0)
  const feeMissing = eligible.filter(t => !(typeof t.fee === 'number' && Number.isFinite(t.fee))).length

  const mistakes = new Map<string, { label: string; count: number }>()
  for (const t of eligible) {
    for (const m of t.mistakes) {
      const key = m.trim().toLowerCase()
      if (!key) continue
      const cur = mistakes.get(key) ?? { label: m.trim(), count: 0 }
      cur.count += 1
      mistakes.set(key, cur)
    }
  }
  const mistakeCounts = [...mistakes.values()].sort((a, b) => b.count - a.count)

  const stratGroups = breakdown(eligible, 'strategy').value.groups.filter(g => g.eligible >= 2)
  const sorted = [...stratGroups].sort((a, b) => b.total - a.total)
  const best = sorted[0] ?? null
  const worst = sorted.length > 1 ? sorted[sorted.length - 1] : null

  const quality = executionQuality(eligible).value
  const adherent = quality.plan.yes
  const evaluated = quality.plan.yes + quality.plan.no + quality.plan.partial
  const unknown = quality.plan.unrecorded

  const experimentStates = input.experiments.map(e => {
    const w = experimentWindow(input.trades, e)
    const rep = signalReport(w.eligible, e.adherenceSignal)
    return {
      id: e.id,
      name: e.name,
      status: e.status as ExperimentStatus,
      eligible: w.eligible.length,
      adherenceRate: rep.rate,
    }
  })

  const withStop = eligible.filter(t => t.stopLoss != null && t.stopLoss > 0).length

  const weekIds = new Set(ids)
  const journal = input.journalEntries ?? []
  const journalLinked = journal.filter(e => e.tradeId && weekIds.has(e.tradeId)).length

  const draft = {
    weekStart: from,
    weekEnd: to,
    tradeIds: ids,
    count: eligible.length,
    net: pnl.value.total,
    winRate: wl.value.winRate,
    wins: wl.value.wins,
    losses: wl.value.losses,
    profitFactor: pf.value.factor,
    avgR: r.value.averageR,
    rCount: r.value.count,
    maxDrawdown: eq.value.maxDrawdown,
    feeTotal,
    feeMissing,
    mistakeCounts,
    bestStrategy: best ? { key: best.key, total: best.total, count: best.eligible } : null,
    worstStrategy: worst ? { key: worst.key, total: worst.total, count: worst.eligible } : null,
    adherence: {
      adherent,
      evaluated,
      unknown,
      rate: evaluated > 0 ? (adherent / evaluated) * 100 : null,
    },
    experimentStates,
    journalLinked,
    journalTotal: journal.length,
    priority: { title: '', reason: '' },
  }
  const priorityCtx: PriorityContext = {
    mistakeCounts,
    withStop,
    closed: eligible.length,
    feeTotal,
    grossProfit: pnl.value.grossProfit,
    experimentStates: experimentStates.map(e => ({ status: e.status, eligible: e.eligible, name: e.name })),
    eligibleCount: eligible.length,
  }
  return { ...draft, priority: priorityFor(priorityCtx) }
}

export interface PriorityContext {
  mistakeCounts: { label: string; count: number }[]
  withStop: number
  closed: number
  feeTotal: number
  grossProfit: number
  experimentStates: { status: ExperimentStatus; eligible: number; name?: string }[]
  eligibleCount: number
}

/**
 * The single most actionable gap, in fixed priority order. Deterministic and
 * documented; titles name actions, never outcomes.
 */
export function priorityFor(ctx: PriorityContext): { title: string; reason: string } {
  const topMistake = ctx.mistakeCounts[0]
  if (topMistake && topMistake.count >= 3) {
    return {
      title: `Review trades tagged ${topMistake.label}`,
      reason: `${topMistake.count} trades carry the ${topMistake.label} tag this week. Walk through what broke down on each before next week.`,
    }
  }
  if (ctx.closed >= 2 && ctx.withStop / ctx.closed < 0.5) {
    return {
      title: 'Record stop losses on every trade',
      reason: `Only ${ctx.withStop} of ${ctx.closed} closed trades have a stop. R-multiple and risk analysis stay locked until stops are recorded.`,
    }
  }
  if (ctx.grossProfit > 0 && ctx.feeTotal / ctx.grossProfit >= 0.05) {
    const pct = ((ctx.feeTotal / ctx.grossProfit) * 100).toFixed(1)
    return {
      title: 'Review commission drag',
      reason: `Fees absorbed ${pct}% of gross profit this week. Compare venues or instruments for cheaper execution.`,
    }
  }
  const behind = ctx.experimentStates.find(
    e => e.status === 'active' && e.eligible < 5
  )
  if (behind) {
    return {
      title: `Log trades for “${behindName(behind)}”`,
      reason: `The active experiment has ${behind.eligible} eligible trades so far — it needs at least 5 before any comparison is worth reading.`,
    }
  }
  if (ctx.eligibleCount === 0) {
    return {
      title: 'Log closed trades to start the loop',
      reason: 'No eligible trades this week. Edge Finder, experiments, and reviews all run on closed-trade history.',
    }
  }
  return {
    title: 'Keep logging with behavior context',
    reason: 'Coverage looks adequate. Mood, plan answers, stops, and fees on each trade keep every analysis honest.',
  }
}

const behindName = (e: { name?: string }): string =>
  typeof e.name === 'string' && e.name ? e.name : 'the experiment'
