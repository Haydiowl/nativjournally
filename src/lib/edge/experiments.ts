import type { Trade } from '../../data/trades'
import type {
  AdherenceSignal,
  Experiment,
  ExperimentMetrics,
} from '../../data/experiments'
import { emptyMetrics } from '../../data/experiments'
import {
  equityProgression,
  partitionTrades,
  realizedPnl,
  selectRealized,
} from './metrics'
import { rMultipleFor } from '../pnl'
import type { ExclusionReason, SliceOpts } from './types'

/**
 * Experiment windowing, adherence evaluation, and period comparison
 * (My Edge, Phase 5). Pure functions over persisted records — the store
 * persists their outputs (baselines, reviews) but never recomputes history.
 *
 * Association rules (also stated in the UI):
 * - An eligible trade belongs to an experiment by DATE WINDOW + PORTFOLIO
 *   SCOPE + closed status. Each trade counts once per experiment.
 * - Open trades in the window are reported as pending, never as $0 results.
 * - Baselines are frozen snapshots taken at creation; comparing a frozen
 *   baseline with live experiment metrics is a before/after association,
 *   never proof of causation — small samples are labelled accordingly.
 */

export interface ExperimentWindow {
  eligible: Trade[]
  pendingOpen: Trade[]
  excluded: { trade: Trade; reasons: ExclusionReason[] }[]
}

/**
 * Trades in [startDate, endDate ?? unbounded] under the experiment's
 * portfolio scope. Open in-window trades surface as pendingOpen.
 */
export function experimentWindow(allTrades: Trade[], exp: Pick<Experiment, 'startDate' | 'endDate' | 'portfolio'>): ExperimentWindow {
  const slice: SliceOpts = { from: exp.startDate }
  if (exp.endDate) slice.to = exp.endDate
  if (exp.portfolio && exp.portfolio !== 'all') slice.portfolio = exp.portfolio
  const part = partitionTrades(allTrades, slice)
  const sel = selectRealized(part.inScope)
  const pendingOpen = part.inScope.filter(t => t.status !== 'closed')
  return {
    eligible: sel.eligible,
    pendingOpen,
    excluded: [...part.outOfScope, ...sel.excluded],
  }
}

export type AdherenceEval = 'adherent' | 'non-adherent' | 'unknown'

/**
 * Evaluate one trade against an adherence signal. Anything unrecorded or
 * unresolvable is 'unknown' — unknowns are excluded from the rate
 * denominator, never scored as failures.
 */
export function evaluateAdherence(t: Trade, signal: AdherenceSignal): AdherenceEval {
  switch (signal.kind) {
    case 'plan-yes':
      if (t.planFollowed === 'yes') return 'adherent'
      if (t.planFollowed === 'no' || t.planFollowed === 'partial') return 'non-adherent'
      return 'unknown'
    case 'mistake-absent': {
      if (!Array.isArray(t.mistakes)) return 'unknown'
      if (signal.mistake !== undefined && signal.mistake.trim() !== '') {
        const key = signal.mistake.trim().toLowerCase()
        return t.mistakes.some(m => m.trim().toLowerCase() === key) ? 'non-adherent' : 'adherent'
      }
      return t.mistakes.length === 0 ? 'adherent' : 'non-adherent'
    }
    case 'check': {
      const v = t.planChecks?.[signal.criterion]
      if (v === true) return 'adherent'
      if (v === false) return 'non-adherent'
      return 'unknown'
    }
  }
}

export interface SignalReport {
  adherent: number
  nonAdherent: number
  unknown: number
  evaluated: number
  /** Share adherent over evaluated (known answers only); null when none. */
  rate: number | null
}

export function signalReport(eligible: Trade[], signal: AdherenceSignal): SignalReport {
  let adherent = 0
  let nonAdherent = 0
  let unknown = 0
  for (const t of eligible) {
    const e = evaluateAdherence(t, signal)
    if (e === 'adherent') adherent += 1
    else if (e === 'non-adherent') nonAdherent += 1
    else unknown += 1
  }
  const evaluated = adherent + nonAdherent
  return {
    adherent,
    nonAdherent,
    unknown,
    evaluated,
    rate: evaluated > 0 ? (adherent / evaluated) * 100 : null,
  }
}

/** Full metric set for one experiment window (baseline or current). */
export function experimentMetrics(eligible: Trade[], signal?: import('../../data/experiments').AdherenceSignal): ExperimentMetrics {
  if (eligible.length === 0) return emptyMetrics()
  const pnls = eligible.map(t => realizedPnl(t) as number)
  const wins = pnls.filter(v => v > 0)
  const losses = pnls.filter(v => v < 0)
  const grossProfit = wins.reduce((s, v) => s + v, 0)
  const grossLoss = Math.abs(losses.reduce((s, v) => s + v, 0))
  const total = pnls.reduce((s, v) => s + v, 0)
  const rVals = eligible
    .map(t => rMultipleFor(t))
    .filter((r): r is number => r !== null && Number.isFinite(r))
  const eq = equityProgression(eligible).value
  const rep = signal ? signalReport(eligible, signal) : null
  return {
    eligible: eligible.length,
    total,
    average: total / eligible.length,
    winRate: (wins.length / eligible.length) * 100,
    wins: wins.length,
    losses: losses.length,
    avgR: rVals.length > 0 ? rVals.reduce((s, v) => s + v, 0) / rVals.length : null,
    rCount: rVals.length,
    maxDrawdown: eq.maxDrawdown,
    maxDrawdownPct: eq.maxDrawdownPct,
    grossProfit,
    grossLoss,
    feeTotal: eligible
      .filter(t => typeof t.fee === 'number' && Number.isFinite(t.fee))
      .reduce((s, t) => s + (t.fee as number), 0),
    mistakeCount: eligible.filter(t => t.mistakes.length > 0).length,
    adherence: rep
      ? { adherent: rep.adherent, evaluated: rep.evaluated, unknown: rep.unknown, rate: rep.rate }
      : null,
  }
}

/** Frozen baseline over the experiment's baseline window + scope. */
export function snapshotBaseline(allTrades: Trade[], exp: Pick<Experiment, 'baselineFrom' | 'baselineTo' | 'portfolio' | 'adherenceSignal'>): ExperimentMetrics {
  const slice: SliceOpts = { from: exp.baselineFrom, to: exp.baselineTo }
  if (exp.portfolio && exp.portfolio !== 'all') slice.portfolio = exp.portfolio
  const part = partitionTrades(allTrades, slice)
  return experimentMetrics(selectRealized(part.inScope).eligible, exp.adherenceSignal)
}

export interface TargetSummary {
  byTrades: { done: number; target: number | null; reached: boolean }
  byDate: { end: string | null; remainingDays: number | null; reached: boolean }
}

/** Progress toward the experiment's target sample and/or end date. */
export function targetSummary(exp: Pick<Experiment, 'targetTrades' | 'targetEndDate'>, eligibleCount: number, today: string): TargetSummary {
  const target = exp.targetTrades ?? null
  const end = exp.targetEndDate && exp.targetEndDate !== '' ? exp.targetEndDate : null
  let remainingDays: number | null = null
  if (end) {
    const ms = new Date(`${end}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()
    remainingDays = Number.isFinite(ms) ? Math.round(ms / 86400000) : null
  }
  return {
    byTrades: { done: eligibleCount, target, reached: target !== null && eligibleCount >= target },
    byDate: { end, remainingDays, reached: remainingDays !== null && remainingDays < 0 },
  }
}

export interface PeriodComparison {
  netDelta: number
  avgRDelta: number | null
  drawdownDelta: number | null
  adherenceDelta: number | null
  /** True when the windows overlap — the comparison is illustrative only. */
  overlap: boolean
  overlapNote: string | null
}

/**
 * Baseline snapshot vs current experiment metrics. Deltas are arithmetic
 * differences, described as observed changes — never as proof the behavior
 * change caused them.
 */
export function comparePeriods(
  baseline: ExperimentMetrics,
  current: ExperimentMetrics,
  baselineRange: { from: string; to: string },
  expRange: { from: string; to: string | null }
): PeriodComparison {
  const expEnd = expRange.to ?? '9999-12-31'
  const overlap = !(baselineRange.to < expRange.from || expEnd < baselineRange.from)
  const diff = (a: number | null, b: number | null): number | null =>
    a === null || b === null ? null : b - a
  return {
    netDelta: current.total - baseline.total,
    avgRDelta: diff(baseline.avgR, current.avgR),
    drawdownDelta: diff(baseline.maxDrawdown, current.maxDrawdown),
    adherenceDelta: diff(baseline.adherence?.rate ?? null, current.adherence?.rate ?? null),
    overlap,
    overlapNote: overlap
      ? 'The baseline and experiment windows overlap — treat this comparison as illustrative, not evaluative.'
      : null,
  }
}
