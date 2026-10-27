import type { Trade } from '../../data/trades'
import {
  basisForCount,
  breakdown,
  feeReport,
  partitionTrades,
  pnlSummary,
  realizedPnl,
  selectRealized,
  selectWithRisk,
} from './metrics'
import { mistakeLabelComparison, moodOutcomes, planAdherence } from './behavior'
import { rMultipleFor } from '../pnl'
import type { Basis, ExclusionReason, SliceOpts } from './types'

/**
 * Edge Finder discovery generation (My Edge, Phase 3).
 *
 * Pure functions over persisted trade records. Every discovery is computed
 * from the actual dataset — no hardcoded statistics, no fabricated findings.
 * Each carries its sample, date range, metric, limitations, and the ids of
 * its supporting trades so the UI can list exactly what was analyzed.
 *
 * Supported dimensions (per the Phase 1 audit — only what the schema holds):
 * strategy, instrument, direction, weekday, month, R-by-strategy, fees,
 * mistake-tagged trades. Sessions, Sharpe, duration, funding and unrealized
 * P&L are NOT analyzable and therefore never produce claims here.
 *
 * Claim rules (documented per kind below): a comparison claim needs at least
 * MIN_GROUP eligible trades on EACH side. Anything thinner becomes an
 * "insufficient evidence" card that states the requirement and the current
 * counts instead of a confident claim.
 *
 * Language discipline: associations only ("totals X vs Y", "averages..."),
 * never causal ("causes", "edge", "reliable"). Opportunities name an
 * actionable lever (costs, tagged mistakes, setup focus) without promising
 * outcomes.
 */

export type DiscoveryKind =
  | 'strategy-pnl'
  | 'instrument-pnl'
  | 'direction'
  | 'weekday'
  | 'monthly-trend'
  | 'setup-r'
  | 'fees'
  | 'mistakes'
  | 'plan-adherence'
  | 'mood-outcomes'
  | 'mistake-focus'

export type DiscoveryLabel = 'observation' | 'opportunity' | 'insufficient'

export interface DiscoveryComparison {
  aLabel: string
  aValue: number
  bLabel: string
  bValue: number
  /** Display unit for both values. */
  unit: '$' | '%' | 'R'
  aNote?: string
  bNote?: string
}

export interface Discovery {
  id: DiscoveryKind
  kind: DiscoveryKind
  label: DiscoveryLabel
  labelText: 'Observation' | 'Potential opportunity' | 'Insufficient evidence'
  headline: string
  explanation: string
  /** Human name of the metric behind the claim. */
  metric: string
  comparison: DiscoveryComparison | null
  /** Ids of the supporting trades; length always equals sampleSize. */
  tradeIds: string[]
  sampleSize: number
  dateRange: { from: string; to: string } | null
  excluded: Partial<Record<ExclusionReason, number>>
  limitations: string[]
  basis: Basis
  basisReason: string
}

export interface DiscoveryInput extends SliceOpts {
  trades: Trade[]
}

export interface Coverage {
  total: number
  closed: number
  open: number
  withStop: number
  withFee: number
  withStrategy: number
  withRiskReward: number
  withMistakes: number
}

export interface DiscoveryResult {
  discoveries: Discovery[]
  coverage: Coverage
  eligibleCount: number
  dateRange: { from: string; to: string } | null
}

/** Minimum eligible trades per side of a comparison claim. */
export const MIN_GROUP = 3
/** Minimum eligible trades per side for thin weekday/month groups. */
export const MIN_THIN_GROUP = 2
/** Fee drag at or above this share of gross profit is opportunity-worthy. */
export const FEE_OPPORTUNITY_PCT = 2

const fmtUSD = (v: number): string => `${v > 0 ? '+' : ''}$${v.toFixed(2)}`
const fmtPct = (v: number): string => `${v.toFixed(1)}%`
const fmtR = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(2)}R`
/** Round comparison values to cents so float dust never leaks into results. */
const r2 = (v: number): number => Math.round(v * 100) / 100

const periodOf = (dates: string[]): string => {
  if (dates.length === 0) return 'the selected period'
  const sorted = [...dates].sort()
  const from = sorted[0]
  const to = sorted[sorted.length - 1]
  return from === to ? `on ${from}` : `from ${from} to ${to}`
}

interface ClaimCtx {
  eligible: Trade[]
  excluded: Partial<Record<ExclusionReason, number>>
}

const basisFor = (n: number): { basis: Basis; reason: string } => basisForCount(n)

const rangeOf = (trades: Trade[]): { from: string; to: string } | null => {
  if (trades.length === 0) return null
  const dates = trades.map(t => t.date).sort()
  return { from: dates[0], to: dates[dates.length - 1] }
}

function insufficient(
  kind: DiscoveryKind,
  headline: string,
  explanation: string,
  metric: string,
  ctx: ClaimCtx
): Discovery {
  const basis = basisFor(ctx.eligible.length)
  return {
    id: kind,
    kind,
    label: 'insufficient',
    labelText: 'Insufficient evidence',
    headline,
    explanation,
    metric,
    comparison: null,
    tradeIds: [],
    sampleSize: ctx.eligible.length,
    dateRange: rangeOf(ctx.eligible),
    excluded: ctx.excluded,
    limitations: [basis.reason],
    basis: basis.basis,
    basisReason: basis.reason,
  }
}

interface GroupClaim {
  key: string
  total: number
  average: number
  winRate: number
  count: number
  tradeIds: string[]
}

const claimable = (groups: GroupClaim[], min: number): GroupClaim[] =>
  groups.filter(g => g.count >= min)

/** Shared limitation lines: open/missing-risk context for a metric family. */
const openNote = (ctx: ClaimCtx): string | null => {
  const n = ctx.excluded['open-position'] ?? 0
  return n > 0 ? `${n} open trade${n === 1 ? ' is' : 's are'} excluded (unrealized P&L is not tracked).` : null
}

export function generateDiscoveries(input: DiscoveryInput): DiscoveryResult {
  const { trades, ...slice } = input
  const part = partitionTrades(trades, slice)
  const sel = selectRealized(part.inScope)
  const eligible = sel.eligible
  const excluded: Partial<Record<ExclusionReason, number>> = {}
  for (const e of [...part.outOfScope, ...sel.excluded]) {
    for (const r of e.reasons) excluded[r] = (excluded[r] ?? 0) + 1
  }
  const ctx: ClaimCtx = { eligible, excluded }

  const coverage: Coverage = {
    total: part.inScope.length,
    closed: part.inScope.filter(t => t.status === 'closed').length,
    open: part.inScope.filter(t => t.status !== 'closed').length,
    withStop: part.inScope.filter(t => t.stopLoss != null && t.stopLoss > 0).length,
    withFee: part.inScope.filter(t => typeof t.fee === 'number' && Number.isFinite(t.fee)).length,
    withStrategy: part.inScope.filter(t => t.strategy.trim() !== '').length,
    withRiskReward: part.inScope.filter(t => typeof t.riskReward === 'number' && Number.isFinite(t.riskReward)).length,
    withMistakes: part.inScope.filter(t => t.mistakes.length > 0).length,
  }

  const out: Discovery[] = []
  out.push(strategyDiscovery(trades, slice, ctx))
  out.push(instrumentDiscovery(trades, slice, ctx))
  out.push(directionDiscovery(trades, slice, ctx))
  out.push(weekdayDiscovery(trades, slice, ctx))
  out.push(monthlyDiscovery(trades, slice, ctx))
  out.push(setupRDiscovery(trades, slice, ctx))
  out.push(feesDiscovery(trades, slice, ctx))
  out.push(mistakesDiscovery(trades, slice, ctx))
  out.push(planAdherenceDiscovery(trades, slice, ctx))
  out.push(moodDiscovery(trades, slice, ctx))
  out.push(mistakeFocusDiscovery(trades, slice, ctx))

  return {
    discoveries: out,
    coverage,
    eligibleCount: eligible.length,
    dateRange: rangeOf(eligible),
  }
}

const toClaim = (g: { key: string; total: number; winRate: number; eligible: number; average: number }, ids: string[]): GroupClaim => ({
  key: g.key,
  total: g.total,
  average: g.average,
  winRate: g.winRate,
  count: g.eligible,
  tradeIds: ids,
})

function strategyDiscovery(trades: Trade[], slice: SliceOpts, ctx: ClaimCtx): Discovery {
  const metric = 'Total net P&L by strategy'
  const res = breakdown(trades, 'strategy', slice)
  const groups = claimable(
    res.value.groups.map(g => toClaim(g, g.tradeIds)),
    MIN_GROUP
  )
  if (groups.length < 2) {
    return insufficient(
      'strategy-pnl',
      'Not enough data to compare setups yet',
      `Setup comparison needs at least ${MIN_GROUP} closed trades on each of 2 setups. ` +
        `Currently: ${res.value.groups.map(g => `${g.key || '(blank)'} (${g.eligible})`).join(', ') || 'no closed trades'}. ` +
        `Label each trade with its strategy to unlock this analysis.`,
      metric,
      ctx
    )
  }
  const sorted = [...groups].sort((a, b) => b.total - a.total)
  const best = sorted[0]
  const worst = sorted[sorted.length - 1]
  const ids = [...best.tradeIds, ...worst.tradeIds]
  const basis = basisFor(ids.length)
  const period = periodOf(ids.map(id => ctx.eligible.find(t => t.id === id)?.date ?? '').filter(Boolean))
  const open = openNote(ctx)
  return {
    id: 'strategy-pnl',
    kind: 'strategy-pnl',
    label: 'observation',
    labelText: 'Observation',
    headline: `Your ${best.key} trades total ${fmtUSD(best.total)} vs ${fmtUSD(worst.total)} for ${worst.key} ${period}.`,
    explanation:
      `Across ${best.count} ${best.key} trades (win rate ${fmtPct(best.winRate)}) and ` +
      `${worst.count} ${worst.key} trades (win rate ${fmtPct(worst.winRate)}), total net P&L differs by ` +
      `${fmtUSD(best.total - worst.total)}. This describes past association only — it does not show that ` +
      `the setup caused the difference.`,
    metric,
    comparison: {
      aLabel: `${best.key} (${best.count})`, aValue: r2(best.total),
      bLabel: `${worst.key} (${worst.count})`, bValue: r2(worst.total),
      unit: '$',
    },
    tradeIds: ids,
    sampleSize: ids.length,
    dateRange: rangeOf(ctx.eligible.filter(t => ids.includes(t.id))),
    excluded: ctx.excluded,
    limitations: [basis.reason, ...(open ? [open] : [])],
    basis: basis.basis,
    basisReason: basis.reason,
  }
}

function instrumentDiscovery(trades: Trade[], slice: SliceOpts, ctx: ClaimCtx): Discovery {
  const metric = 'Total net P&L by instrument'
  const res = breakdown(trades, 'symbol', slice)
  const groups = claimable(
    res.value.groups.map(g => toClaim(g, g.tradeIds)),
    MIN_GROUP
  )
  if (groups.length < 2) {
    return insufficient(
      'instrument-pnl',
      'Not enough data to compare instruments yet',
      `Instrument comparison needs at least ${MIN_GROUP} closed trades on each of 2 instruments. ` +
        `Currently: ${res.value.groups.map(g => `${g.key} (${g.eligible})`).join(', ') || 'no closed trades'}.`,
      metric,
      ctx
    )
  }
  const sorted = [...groups].sort((a, b) => b.total - a.total)
  const best = sorted[0]
  const worst = sorted[sorted.length - 1]
  const ids = [...best.tradeIds, ...worst.tradeIds]
  const basis = basisFor(ids.length)
  const period = periodOf(ids.map(id => ctx.eligible.find(t => t.id === id)?.date ?? '').filter(Boolean))
  const open = openNote(ctx)
  return {
    id: 'instrument-pnl',
    kind: 'instrument-pnl',
    label: 'observation',
    labelText: 'Observation',
    headline: `Your ${best.key} trades total ${fmtUSD(best.total)} vs ${fmtUSD(worst.total)} for ${worst.key} ${period}.`,
    explanation:
      `Across ${best.count} ${best.key} trades and ${worst.count} ${worst.key} trades, total net P&L differs by ` +
      `${fmtUSD(best.total - worst.total)}. Instrument totals mix market conditions with execution — treat this ` +
      `as a prompt to review those trades, not as proof of an edge.`,
    metric,
    comparison: {
      aLabel: `${best.key} (${best.count})`, aValue: r2(best.total),
      bLabel: `${worst.key} (${worst.count})`, bValue: r2(worst.total),
      unit: '$',
    },
    tradeIds: ids,
    sampleSize: ids.length,
    dateRange: rangeOf(ctx.eligible.filter(t => ids.includes(t.id))),
    excluded: ctx.excluded,
    limitations: [basis.reason, ...(open ? [open] : [])],
    basis: basis.basis,
    basisReason: basis.reason,
  }
}

function directionDiscovery(trades: Trade[], slice: SliceOpts, ctx: ClaimCtx): Discovery {
  const metric = 'Total net P&L by direction'
  const res = breakdown(trades, 'side', slice)
  const bySide = new Map(res.value.groups.map(g => [g.key, toClaim(g, g.tradeIds)]))
  const longs = bySide.get('buy')
  const shorts = bySide.get('sell')
  if (!longs || !shorts || longs.count < MIN_GROUP || shorts.count < MIN_GROUP) {
    return insufficient(
      'direction',
      'Not enough data to compare longs and shorts yet',
      `Direction comparison needs at least ${MIN_GROUP} closed longs and ${MIN_GROUP} closed shorts. ` +
        `Currently: ${longs?.count ?? 0} longs, ${shorts?.count ?? 0} shorts.`,
      metric,
      ctx
    )
  }
  const ids = [...longs.tradeIds, ...shorts.tradeIds]
  const basis = basisFor(ids.length)
  const period = periodOf(ids.map(id => ctx.eligible.find(t => t.id === id)?.date ?? '').filter(Boolean))
  const open = openNote(ctx)
  return {
    id: 'direction',
    kind: 'direction',
    label: 'observation',
    labelText: 'Observation',
    headline:
      `Your longs total ${fmtUSD(longs.total)} across ${longs.count} trades vs ` +
      `${fmtUSD(shorts.total)} across ${shorts.count} shorts ${period}.`,
    explanation:
      `Long win rate ${fmtPct(longs.winRate)} vs short win rate ${fmtPct(shorts.winRate)}. A directional ` +
      `difference often reflects the markets traded during the period rather than directional skill — ` +
      `compare with the instrument breakdown before drawing conclusions.`,
    metric,
    comparison: {
      aLabel: `Longs (${longs.count})`, aValue: r2(longs.total),
      bLabel: `Shorts (${shorts.count})`, bValue: r2(shorts.total),
      unit: '$',
    },
    tradeIds: ids,
    sampleSize: ids.length,
    dateRange: rangeOf(ctx.eligible.filter(t => ids.includes(t.id))),
    excluded: ctx.excluded,
    limitations: [basis.reason, ...(open ? [open] : [])],
    basis: basis.basis,
    basisReason: basis.reason,
  }
}

function weekdayDiscovery(trades: Trade[], slice: SliceOpts, ctx: ClaimCtx): Discovery {
  const metric = 'Average net P&L by weekday'
  const res = breakdown(trades, 'weekday', slice)
  const groups = claimable(
    res.value.groups.map(g => toClaim(g, g.tradeIds)),
    MIN_THIN_GROUP
  ).filter(g => g.key !== 'Unknown')
  if (groups.length < 2) {
    return insufficient(
      'weekday',
      'Not enough data for a weekday pattern yet',
      `Weekday comparison needs at least ${MIN_THIN_GROUP} closed trades on each of 2 weekdays. ` +
        `Day-of-week effects are small and need larger samples — keep logging.`,
      metric,
      ctx
    )
  }
  const sorted = [...groups].sort((a, b) => b.average - a.average)
  const best = sorted[0]
  const worst = sorted[sorted.length - 1]
  const ids = [...best.tradeIds, ...worst.tradeIds]
  const basis = basisFor(ids.length)
  return {
    id: 'weekday',
    kind: 'weekday',
    label: 'observation',
    labelText: 'Observation',
    headline: `Your ${best.key} trades average ${fmtUSD(best.average)} vs ${fmtUSD(worst.average)} on ${worst.key}.`,
    explanation:
      `${best.count} ${best.key} trades average ${fmtUSD(best.average)} each; ${worst.count} ${worst.key} ` +
      `trades average ${fmtUSD(worst.average)} each. Weekday patterns are noisy at small samples — treat this ` +
      `as a prompt to review what differs about those sessions, not as a rule.`,
    metric,
    comparison: {
      aLabel: `${best.key} avg (${best.count})`, aValue: r2(best.average),
      bLabel: `${worst.key} avg (${worst.count})`, bValue: r2(worst.average),
      unit: '$',
    },
    tradeIds: ids,
    sampleSize: ids.length,
    dateRange: rangeOf(ctx.eligible.filter(t => ids.includes(t.id))),
    excluded: ctx.excluded,
    limitations: [basis.reason],
    basis: basis.basis,
    basisReason: basis.reason,
  }
}

function monthlyDiscovery(trades: Trade[], slice: SliceOpts, ctx: ClaimCtx): Discovery {
  const metric = 'Total net P&L by month'
  const res = breakdown(trades, 'month', slice)
  const groups = claimable(
    res.value.groups.map(g => toClaim(g, g.tradeIds)),
    MIN_THIN_GROUP
  ).filter(g => g.key !== 'Unknown')
  if (groups.length < 2) {
    return insufficient(
      'monthly-trend',
      'Not enough history for a monthly trend yet',
      `Monthly comparison needs at least ${MIN_THIN_GROUP} closed trades in each of 2 months. ` +
        `Performance over time becomes readable as history accumulates.`,
      metric,
      ctx
    )
  }
  const sorted = [...groups].sort((a, b) => b.total - a.total)
  const best = sorted[0]
  const worst = sorted[sorted.length - 1]
  const ids = [...best.tradeIds, ...worst.tradeIds]
  const basis = basisFor(ids.length)
  return {
    id: 'monthly-trend',
    kind: 'monthly-trend',
    label: 'observation',
    labelText: 'Observation',
    headline: `${best.key} is your strongest month at ${fmtUSD(best.total)} vs ${fmtUSD(worst.total)} in ${worst.key}.`,
    explanation:
      `${best.key} (${best.count} trades) vs ${worst.key} (${worst.count} trades). Monthly swings mix ` +
      `market regime with execution — use the supporting trades to review what actually differed.`,
    metric,
    comparison: {
      aLabel: `${best.key} (${best.count})`, aValue: r2(best.total),
      bLabel: `${worst.key} (${worst.count})`, bValue: r2(worst.total),
      unit: '$',
    },
    tradeIds: ids,
    sampleSize: ids.length,
    dateRange: rangeOf(ctx.eligible.filter(t => ids.includes(t.id))),
    excluded: ctx.excluded,
    limitations: [basis.reason],
    basis: basis.basis,
    basisReason: basis.reason,
  }
}

function setupRDiscovery(trades: Trade[], slice: SliceOpts, ctx: ClaimCtx): Discovery {
  const metric = 'Average R-multiple by strategy'
  const riskSel = selectWithRisk(partitionTrades(trades, slice).inScope)
  const byStrategy = new Map<string, { total: number; count: number; ids: string[] }>()
  for (const t of riskSel.eligible) {
    const r = rMultipleFor(t)
    if (r === null || !Number.isFinite(r)) continue
    const g = byStrategy.get(t.strategy) ?? { total: 0, count: 0, ids: [] }
    g.total += r
    g.count += 1
    g.ids.push(t.id)
    byStrategy.set(t.strategy, g)
  }
  const groups = [...byStrategy.entries()]
    .filter(([, g]) => g.count >= MIN_THIN_GROUP)
    .map(([key, g]) => ({ key, average: g.total / g.count, count: g.count, ids: g.ids }))
  if (groups.length < 2) {
    const withRisk = riskSel.eligible.length
    return insufficient(
      'setup-r',
      'R-multiple comparison needs stop-loss data',
      `Comparing setups by average R needs at least ${MIN_THIN_GROUP} closed trades with a stop loss on each ` +
        `of 2 strategies. Currently ${withRisk} trade${withRisk === 1 ? ' has' : 's have'} a usable stop. ` +
        `Record a stop loss on future trades to unlock risk-based analysis — risk is never inferred.`,
      metric,
      ctx
    )
  }
  const sorted = [...groups].sort((a, b) => b.average - a.average)
  const best = sorted[0]
  const worst = sorted[sorted.length - 1]
  const ids = [...best.ids, ...worst.ids]
  const basis = basisFor(ids.length)
  return {
    id: 'setup-r',
    kind: 'setup-r',
    label: 'observation',
    labelText: 'Observation',
    headline: `Your average R-multiple is ${fmtR(best.average)} for ${best.key} vs ${fmtR(worst.average)} for ${worst.key}.`,
    explanation:
      `Across ${best.count} ${best.key} trades and ${worst.count} ${worst.key} trades with recorded stops, ` +
      `realized R differs by ${fmtR(best.average - worst.average)}. R-multiples already account for position ` +
      `size, so this compares execution quality rather than size.`,
    metric,
    comparison: {
      aLabel: `${best.key} (${best.count})`, aValue: r2(best.average),
      bLabel: `${worst.key} (${worst.count})`, bValue: r2(worst.average),
      unit: 'R',
    },
    tradeIds: ids,
    sampleSize: ids.length,
    dateRange: rangeOf(ctx.eligible.filter(t => ids.includes(t.id))),
    excluded: ctx.excluded,
    limitations: [basis.reason, 'Only trades with a recorded stop loss are included.'],
    basis: basis.basis,
    basisReason: basis.reason,
  }
}

function feesDiscovery(trades: Trade[], slice: SliceOpts, ctx: ClaimCtx): Discovery {
  const metric = 'Fees absorbed vs gross profit'
  const fees = feeReport(trades, slice)
  const pnl = pnlSummary(trades, slice)
  const recorded = fees.value.recordedTotal
  const gross = pnl.value.grossProfit
  const missing = fees.value.missingCount
  const missingNote =
    missing > 0 ? `${missing} trade${missing === 1 ? ' has' : 's have'} no recorded fee, so the drag is understated.` : null
  if (!(recorded > 0)) {
    return insufficient(
      'fees',
      'Fee drag cannot be measured yet',
      'No commissions are recorded on the in-scope trades, so there is nothing to compare against gross profit. ' +
        'Record commissions where known to unlock cost analysis.',
      metric,
      ctx
    )
  }
  if (!(gross > 0)) {
    return insufficient(
      'fees',
      'Fee drag needs gross profit to compare against',
      `Fees of ${fmtUSD(recorded)} are recorded, but gross profit in scope is ${fmtUSD(gross)} — ` +
        `a share cannot be computed. Profitable trades will unlock this comparison.`,
      metric,
      ctx
    )
  }
  const pct = (recorded / gross) * 100
  const pctText = `${pct.toFixed(1)}%`
  const ids = ctx.eligible.map(t => t.id)
  const basis = basisFor(ids.length)
  if (pct >= FEE_OPPORTUNITY_PCT) {
    return {
      id: 'fees',
      kind: 'fees',
      label: 'opportunity',
      labelText: 'Potential opportunity',
      headline: `Fees absorbed ${pctText} of gross profit (${fmtUSD(recorded)} recorded).`,
      explanation:
        `Gross profit ${fmtUSD(gross)} cost ${fmtUSD(recorded)} in recorded commissions. ` +
        `Cost structure is one of the few fully controllable levers — reviewing commission-heavy ` +
        `instruments or venues may be worthwhile. This measures cost drag, not trading performance.`,
      metric,
      comparison: {
        aLabel: 'Gross profit', aValue: r2(gross),
        bLabel: 'Recorded fees', bValue: r2(recorded),
        unit: '$',
      },
      tradeIds: ids,
      sampleSize: ids.length,
      dateRange: rangeOf(ctx.eligible),
      excluded: ctx.excluded,
      limitations: [basis.reason, ...(missingNote ? [missingNote] : [])],
      basis: basis.basis,
      basisReason: basis.reason,
    }
  }
  return {
    id: 'fees',
    kind: 'fees',
    label: 'observation',
    labelText: 'Observation',
    headline: `Fees are ${pctText} of gross profit — a modest drag.`,
    explanation:
      `Gross profit ${fmtUSD(gross)} against ${fmtUSD(recorded)} recorded commissions. ` +
      `Costs look contained in this sample; keep recording them to keep this reading honest.`,
    metric,
    comparison: {
      aLabel: 'Gross profit', aValue: r2(gross),
      bLabel: 'Recorded fees', bValue: r2(recorded),
      unit: '$',
    },
    tradeIds: ids,
    sampleSize: ids.length,
    dateRange: rangeOf(ctx.eligible),
    excluded: ctx.excluded,
    limitations: [basis.reason, ...(missingNote ? [missingNote] : [])],
    basis: basis.basis,
    basisReason: basis.reason,
  }
}

function mistakesDiscovery(trades: Trade[], slice: SliceOpts, ctx: ClaimCtx): Discovery {
  const metric = 'Mistake-tagged vs untagged total P&L'
  const part = partitionTrades(trades, slice)
  const sel = selectRealized(part.inScope)
  const withM = sel.eligible.filter(t => t.mistakes.length > 0)
  const clean = sel.eligible.filter(t => t.mistakes.length === 0)
  if (withM.length < MIN_GROUP || clean.length < MIN_GROUP) {
    return insufficient(
      'mistakes',
      'Mistake analysis needs tagged trades',
      `Comparing mistake-tagged trades against untagged ones needs at least ${MIN_GROUP} closed trades on ` +
        `each side. Currently: ${withM.length} tagged, ${clean.length} untagged. ` +
        `Tag mistakes on review to unlock this analysis.`,
      metric,
      ctx
    )
  }
  const mTotal = withM.reduce((s, t) => s + (realizedPnl(t) ?? 0), 0)
  const cTotal = clean.reduce((s, t) => s + (realizedPnl(t) ?? 0), 0)
  const ids = [...withM.map(t => t.id), ...clean.map(t => t.id)]
  const basis = basisFor(ids.length)
  const period = periodOf(ids.map(id => ctx.eligible.find(t => t.id === id)?.date ?? '').filter(Boolean))
  if (mTotal < cTotal) {
    return {
      id: 'mistakes',
      kind: 'mistakes',
      label: 'opportunity',
      labelText: 'Potential opportunity',
      headline: `Trades tagged with mistakes total ${fmtUSD(mTotal)} vs ${fmtUSD(cTotal)} untagged ${period}.`,
      explanation:
        `${withM.length} tagged trades vs ${clean.length} untagged. Reviewing the tagged trades — what broke ` +
        `down and what the plan was — may be worthwhile. This links tagging with outcomes; it does not prove ` +
        `the tags caused them.`,
      metric,
      comparison: {
        aLabel: `Untagged (${clean.length})`, aValue: r2(cTotal),
        bLabel: `Tagged (${withM.length})`, bValue: r2(mTotal),
        unit: '$',
      },
      tradeIds: ids,
      sampleSize: ids.length,
      dateRange: rangeOf(ctx.eligible.filter(t => ids.includes(t.id))),
      excluded: ctx.excluded,
      limitations: [basis.reason, 'Mistake tags are self-reported and may be incomplete.'],
      basis: basis.basis,
      basisReason: basis.reason,
    }
  }
  return {
    id: 'mistakes',
    kind: 'mistakes',
    label: 'observation',
    labelText: 'Observation',
    headline: `Mistake-tagged trades perform in line with untagged ones ${period}.`,
    explanation:
      `${withM.length} tagged trades total ${fmtUSD(mTotal)} vs ${fmtUSD(cTotal)} across ${clean.length} ` +
      `untagged. Tagging discipline itself is useful data — keep it up.`,
    metric,
    comparison: {
      aLabel: `Untagged (${clean.length})`, aValue: r2(cTotal),
      bLabel: `Tagged (${withM.length})`, bValue: r2(mTotal),
      unit: '$',
    },
    tradeIds: ids,
    sampleSize: ids.length,
    dateRange: rangeOf(ctx.eligible.filter(t => ids.includes(t.id))),
    excluded: ctx.excluded,
    limitations: [basis.reason, 'Mistake tags are self-reported and may be incomplete.'],
    basis: basis.basis,
    basisReason: basis.reason,
  }
}

const adherencePhrase = (answer: string): string =>
  answer === 'yes' ? 'followed the plan' : answer === 'no' ? 'did not follow the plan' : 'partially followed the plan'

function planAdherenceDiscovery(trades: Trade[], slice: SliceOpts, ctx: ClaimCtx): Discovery {
  const metric = 'Total net P&L by plan adherence'
  const res = planAdherence(trades, slice)
  const claimed = res.value.groups.filter(
    g => g.answer !== '(unrecorded)' && g.count >= MIN_GROUP
  )
  if (claimed.length < 2) {
    const counts = res.value.groups.map(g => `${g.answer} (${g.count})`).join(', ')
    return insufficient(
      'plan-adherence',
      'Plan adherence needs recorded answers',
      `Comparing plan-following against the rest needs at least ${MIN_GROUP} closed trades on each of ` +
        `2 answers (yes / no / partially). Currently: ${counts}. ` +
        `Answer “followed the plan?” when logging or editing a trade to unlock this.`,
      metric,
      ctx
    )
  }
  const sorted = [...claimed].sort((a, b) => b.total - a.total)
  const best = sorted[0]
  const worst = sorted[sorted.length - 1]
  const ids = [...best.tradeIds, ...worst.tradeIds]
  const basis = basisFor(ids.length)
  const period = periodOf(ids.map(id => ctx.eligible.find(t => t.id === id)?.date ?? '').filter(Boolean))
  return {
    id: 'plan-adherence',
    kind: 'plan-adherence',
    label: 'observation',
    labelText: 'Observation',
    headline:
      `Trades where you ${adherencePhrase(best.answer)} total ${fmtUSD(best.total)} vs ` +
      `${fmtUSD(worst.total)} where you ${adherencePhrase(worst.answer)} ${period}.`,
    explanation:
      `${best.count} trades (${fmtPct(best.winRate)} win rate) vs ${worst.count} trades ` +
      `(${fmtPct(worst.winRate)} win rate). Adherence is self-reported and market conditions differ ` +
      `across the groups — this is association to review, not proof that following the plan caused it.`,
    metric,
    comparison: {
      aLabel: `${best.answer} (${best.count})`, aValue: r2(best.total),
      bLabel: `${worst.answer} (${worst.count})`, bValue: r2(worst.total),
      unit: '$',
    },
    tradeIds: ids,
    sampleSize: ids.length,
    dateRange: rangeOf(ctx.eligible.filter(t => ids.includes(t.id))),
    excluded: ctx.excluded,
    limitations: [basis.reason],
    basis: basis.basis,
    basisReason: basis.reason,
  }
}

function moodDiscovery(trades: Trade[], slice: SliceOpts, ctx: ClaimCtx): Discovery {
  const metric = 'Average net P&L by recorded mood'
  const res = moodOutcomes(trades, slice)
  const claimed = res.value.groups.filter(g => g.count >= MIN_GROUP)
  if (claimed.length < 2) {
    return insufficient(
      'mood-outcomes',
      'Mood comparison needs recorded states',
      `Comparing pre-trade states needs at least ${MIN_GROUP} closed trades sharing each of 2 recorded ` +
        `moods. Currently: ${res.value.groups.map(g => `${g.mood} (${g.count})`).join(', ') || 'no moods recorded'}. ` +
        `Record your pre-trade state when logging a trade to unlock this.`,
      metric,
      ctx
    )
  }
  const sorted = [...claimed].sort((a, b) => b.average - a.average)
  const best = sorted[0]
  const worst = sorted[sorted.length - 1]
  const ids = [...best.tradeIds, ...worst.tradeIds]
  const basis = basisFor(ids.length)
  return {
    id: 'mood-outcomes',
    kind: 'mood-outcomes',
    label: 'observation',
    labelText: 'Observation',
    headline: `Your ${best.mood} trades average ${fmtUSD(best.average)} vs ${fmtUSD(worst.average)} for ${worst.mood}.`,
    explanation:
      `${best.count} ${best.mood} trades vs ${worst.count} ${worst.mood} trades. Mood labels are your own ` +
      `words for context, not measurements, and market conditions are not held constant — this compares ` +
      `groups, it does not say a state causes results and it never diagnoses anything.`,
    metric,
    comparison: {
      aLabel: `${best.mood} avg (${best.count})`, aValue: r2(best.average),
      bLabel: `${worst.mood} avg (${worst.count})`, bValue: r2(worst.average),
      unit: '$',
    },
    tradeIds: ids,
    sampleSize: ids.length,
    dateRange: rangeOf(ctx.eligible.filter(t => ids.includes(t.id))),
    excluded: ctx.excluded,
    limitations: [basis.reason, 'Mood labels are self-reported context, not measurements.'],
    basis: basis.basis,
    basisReason: basis.reason,
  }
}

function mistakeFocusDiscovery(trades: Trade[], slice: SliceOpts, ctx: ClaimCtx): Discovery {
  const metric = 'Mistake label vs untagged total P&L'
  const part = partitionTrades(trades, slice)
  const sel = selectRealized(part.inScope)
  const seen = new Map<string, string>()
  for (const t of sel.eligible) {
    for (const m of t.mistakes) {
      const key = m.trim().toLowerCase()
      if (key && !seen.has(key)) seen.set(key, m.trim())
    }
  }
  let pick: { label: string; gap: number; comp: ReturnType<typeof mistakeLabelComparison> } | null = null
  for (const [, display] of seen) {
    const comp = mistakeLabelComparison(trades, display, slice, MIN_GROUP)
    if (!comp.value.sufficient) continue
    const gap = comp.value.untagged.total - comp.value.tagged.total
    if (!pick || gap > pick.gap) pick = { label: display, gap, comp }
  }
  if (!pick || pick.gap <= 0) {
    return insufficient(
      'mistake-focus',
      pick ? 'No mistake label underperforms right now' : 'No mistake label has enough data yet',
      pick
        ? `Every sufficiently-tagged label performs in line with untagged trades in this sample. ` +
          `Keep tagging — the comparison updates as history grows.`
        : `Comparing one mistake label needs at least ${MIN_GROUP} closed trades carrying it and ` +
          `${MIN_GROUP} without it. Tag rule breaks on review to unlock this.`,
      metric,
      ctx
    )
  }
  const { label, comp } = pick
  const ids = [...comp.value.tagged.tradeIds, ...comp.value.untagged.tradeIds]
  const basis = basisFor(ids.length)
  const period = periodOf(ids.map(id => ctx.eligible.find(t => t.id === id)?.date ?? '').filter(Boolean))
  return {
    id: 'mistake-focus',
    kind: 'mistake-focus',
    label: 'opportunity',
    labelText: 'Potential opportunity',
    headline: `Trades tagged ${label} total ${fmtUSD(comp.value.tagged.total)} vs ${fmtUSD(comp.value.untagged.total)} untagged ${period}.`,
    explanation:
      `${comp.value.tagged.count} trades tagged ${label} vs ${comp.value.untagged.count} without it. ` +
      `Reviewing what breaks down on those trades may be worthwhile. Tags are self-reported and the ` +
      `comparison is association, not proof of cause.`,
    metric,
    comparison: {
      aLabel: `Untagged (${comp.value.untagged.count})`, aValue: r2(comp.value.untagged.total),
      bLabel: `${label} (${comp.value.tagged.count})`, bValue: r2(comp.value.tagged.total),
      unit: '$',
    },
    tradeIds: ids,
    sampleSize: ids.length,
    dateRange: rangeOf(ctx.eligible.filter(t => ids.includes(t.id))),
    excluded: ctx.excluded,
    limitations: [basis.reason, 'Mistake tags are self-reported and may be incomplete.'],
    basis: basis.basis,
    basisReason: basis.reason,
  }
}
