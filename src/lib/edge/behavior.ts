import type { Trade } from '../../data/trades'
import { EXECUTION_CRITERIA, type PlanFollowed } from '../../data/executionCriteria'
import {
  basisForCount,
  partitionTrades,
  realizedPnl,
  selectRealized,
} from './metrics'
import { rMultipleFor } from '../pnl'
import type { EvidenceMeta, MetricResult, SliceOpts } from './types'

/**
 * Behavior-to-outcome analysis (My Edge, Phase 4).
 *
 * Compares groups of trades by user-recorded behavior labels: plan
 * adherence, pre-trade mood, mistake tags, and execution-checklist answers.
 * Every comparison reuses the Phase-2 eligibility layer (closed + finite
 * P&L; open and uncomputable records excluded with reasons) and carries
 * evidence metadata — the same contract as the metrics engine.
 *
 * Deliberate non-goals, enforced by construction:
 * - No psychological diagnoses: labels are user-selected tags surfaced
 *   verbatim; nothing here infers a state from price action (e.g. a trade
 *   after a loss is never auto-tagged revenge trading — there is simply no
 *   code path that does that).
 * - No causal claims: group differences are reported as association with
 *   sample sizes; write-ups using these results must keep that language.
 * - No combined execution score: quality is presented as separate,
 *   formula-visible dimensions (§3 below documents why a single number
 *   would be arbitrary here).
 */

export interface BehaviorGroupStats {
  count: number
  total: number
  average: number
  winRate: number
  wins: number
  losses: number
  tradeIds: string[]
}

const statsOf = (trades: Trade[]): BehaviorGroupStats => {
  const pnls = trades.map(t => realizedPnl(t) as number)
  const wins = pnls.filter(v => v > 0).length
  const losses = pnls.filter(v => v < 0).length
  const total = pnls.reduce((s, v) => s + v, 0)
  return {
    count: pnls.length,
    total,
    average: pnls.length > 0 ? total / pnls.length : 0,
    winRate: pnls.length > 0 ? (wins / pnls.length) * 100 : 0,
    wins,
    losses,
    tradeIds: trades.map(t => t.id),
  }
}

const metaFor = (
  metricId: string,
  eligible: Trade[],
  excluded: { reasons: import('./types').ExclusionReason[] }[]
): EvidenceMeta => {
  const exclusions: EvidenceMeta['exclusions'] = {}
  for (const e of excluded) {
    for (const r of e.reasons) exclusions[r] = (exclusions[r] ?? 0) + 1
  }
  const dates = eligible.map(t => t.date).sort()
  const basis = basisForCount(eligible.length)
  return {
    metricId,
    tradeIds: eligible.map(t => t.id),
    eligibleCount: eligible.length,
    excludedCount: excluded.length,
    exclusions,
    dateRange: dates.length > 0 ? { from: dates[0], to: dates[dates.length - 1] } : null,
    sampleSize: eligible.length,
    basis: basis.basis,
    basisReason: basis.reason,
  }
}

const scopeRealized = (trades: Trade[], opts?: SliceOpts) => {
  const part = partitionTrades(trades, opts ?? {})
  const sel = selectRealized(part.inScope)
  return { eligible: sel.eligible, allExcluded: [...part.outOfScope, ...sel.excluded] }
}

export type AdherenceAnswer = PlanFollowed | '(unrecorded)'

export interface AdherenceGroup extends BehaviorGroupStats {
  answer: AdherenceAnswer
}

/**
 * Plan adherence: realized performance grouped by the user's own answer.
 * Invalid or absent answers bucket as '(unrecorded)' (validation flags the
 * invalid ones separately). Fixed order yes → no → partial → unrecorded.
 */
export function planAdherence(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<{ groups: AdherenceGroup[] }> {
  const { eligible, allExcluded } = scopeRealized(trades, opts)
  const order: AdherenceAnswer[] = ['yes', 'no', 'partial', '(unrecorded)']
  const buckets = new Map<AdherenceAnswer, Trade[]>()
  for (const t of eligible) {
    const a: AdherenceAnswer =
      t.planFollowed === 'yes' || t.planFollowed === 'no' || t.planFollowed === 'partial'
        ? t.planFollowed
        : '(unrecorded)'
    const list = buckets.get(a) ?? []
    list.push(t)
    buckets.set(a, list)
  }
  return {
    value: {
      groups: order.map(answer => ({ answer, ...statsOf(buckets.get(answer) ?? []) })),
    },
    meta: metaFor('plan-adherence', eligible, allExcluded),
  }
}

export interface MoodGroup extends BehaviorGroupStats {
  mood: string
}

/**
 * Outcomes grouped by recorded pre-trade mood (verbatim user labels).
 * Blank moods are excluded as `missing-dimension` and counted — a missing
 * label is not a neutral mood. No interpretation of what a mood means.
 */
export function moodOutcomes(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<{ groups: MoodGroup[] }> {
  const { eligible, allExcluded } = scopeRealized(trades, opts)
  const excluded = [...allExcluded]
  const byMood = new Map<string, Trade[]>()
  for (const t of eligible) {
    const mood = t.mood?.trim() ?? ''
    if (!mood) {
      excluded.push({ trade: t, reasons: ['missing-dimension'] })
      continue
    }
    const list = byMood.get(mood) ?? []
    list.push(t)
    byMood.set(mood, list)
  }
  const kept = eligible.filter(t => (t.mood?.trim() ?? '') !== '')
  const groups: MoodGroup[] = [...byMood.entries()]
    .map(([mood, list]) => ({ mood, ...statsOf(list) }))
    .sort((a, b) => b.average - a.average)
  return {
    value: { groups },
    meta: metaFor('mood-outcomes', kept, excluded),
  }
}

export interface MistakeLabelComparison {
  label: string
  tagged: BehaviorGroupStats
  untagged: BehaviorGroupStats
  /** True when both sides reach minGroup (default 3). */
  sufficient: boolean
}

/**
 * One mistake label vs everything untagged with it. Pure association:
 * tagged and untagged samples, same formulas, no diagnosis.
 */
export function mistakeLabelComparison(
  trades: Trade[],
  label: string,
  opts?: SliceOpts,
  minGroup = 3
): MetricResult<MistakeLabelComparison> {
  const { eligible, allExcluded } = scopeRealized(trades, opts)
  const norm = label.trim().toLowerCase()
  const tagged = eligible.filter(t => t.mistakes.some(m => m.trim().toLowerCase() === norm))
  const untagged = eligible.filter(t => !t.mistakes.some(m => m.trim().toLowerCase() === norm))
  return {
    value: {
      label,
      tagged: statsOf(tagged),
      untagged: statsOf(untagged),
      sufficient: tagged.length >= minGroup && untagged.length >= minGroup,
    },
    meta: metaFor('mistake-label', eligible, allExcluded),
  }
}

export interface CriterionCoverage {
  id: string
  label: string
  yes: number
  no: number
  unanswered: number
}

export interface QualityDimensions {
  /** Plan-adherence answer distribution over eligible trades. */
  plan: { yes: number; no: number; partial: number; unrecorded: number }
  /** Share of eligible trades carrying any mistake tag. */
  mistakeTagged: number
  mistakeRate: number
  /** Share of eligible trades with a usable stop (planned-risk proxy). */
  withStop: number
  stopRate: number
  /** Average realized R over trades with risk (null when none). */
  avgR: number | null
  rCount: number
  /** Fee drag: recorded fees vs gross profit (null share without gross). */
  feeDrag: { recorded: number; gross: number; pct: number | null }
  feeMissing: number
  /** Per-criterion answer coverage. */
  checks: CriterionCoverage[]
}

/**
 * Execution Quality vs Outcome, presented as separate dimensions — NOT a
 * combined score. A single number would need weights for plan adherence vs
 * R-multiple vs costs, and any such weights would be arbitrary: there is no
 * validated model mapping them onto "skill". Each dimension below states
 * its own formula; consumers display them side by side with the financial
 * result instead of collapsing them.
 */
export function executionQuality(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<QualityDimensions> {
  const { eligible, allExcluded } = scopeRealized(trades, opts)
  const plan = { yes: 0, no: 0, partial: 0, unrecorded: 0 }
  for (const t of eligible) {
    if (t.planFollowed === 'yes' || t.planFollowed === 'no' || t.planFollowed === 'partial') {
      plan[t.planFollowed] += 1
    } else {
      plan.unrecorded += 1
    }
  }
  const mistakeTagged = eligible.filter(t => t.mistakes.length > 0).length
  const withStop = eligible.filter(t => t.stopLoss != null && t.stopLoss > 0).length
  const rPairs = eligible
    .map(t => rMultipleFor(t))
    .filter((r): r is number => r !== null && Number.isFinite(r))
  const fees = eligible.filter(t => typeof t.fee === 'number' && Number.isFinite(t.fee))
  const gross = eligible.map(t => realizedPnl(t) as number).filter(v => v > 0).reduce((s, v) => s + v, 0)
  const recorded = fees.reduce((s, t) => s + (t.fee as number), 0)
  const checks: CriterionCoverage[] = EXECUTION_CRITERIA.map(c => {
    let yes = 0
    let no = 0
    for (const t of eligible) {
      const v = t.planChecks?.[c.id]
      if (v === true) yes += 1
      else if (v === false) no += 1
    }
    return { id: c.id, label: c.label, yes, no, unanswered: eligible.length - yes - no }
  })
  const n = eligible.length
  return {
    value: {
      plan,
      mistakeTagged,
      mistakeRate: n > 0 ? (mistakeTagged / n) * 100 : 0,
      withStop,
      stopRate: n > 0 ? (withStop / n) * 100 : 0,
      avgR: rPairs.length > 0 ? rPairs.reduce((s, v) => s + v, 0) / rPairs.length : null,
      rCount: rPairs.length,
      feeDrag: { recorded, gross, pct: gross > 0 ? (recorded / gross) * 100 : null },
      feeMissing: eligible.filter(t => !(typeof t.fee === 'number' && Number.isFinite(t.fee))).length,
      checks,
    },
    meta: metaFor('execution-quality', eligible, allExcluded),
  }
}
