import type { Trade } from '../../data/trades'
import { computeTradeRisk, pnlFor, rMultipleFor } from '../pnl'
import type {
  Eligibility,
  EvidenceMeta,
  ExclusionReason,
  MetricResult,
  Partitioned,
  SliceOpts,
} from './types'
import { INSUFFICIENT_N, PRELIMINARY_N } from './types'

/**
 * Canonical analytics engine for the My Edge foundation (Phase 2).
 *
 * Reuses the app's proven primitives (`pnlFor`, `rMultipleFor`,
 * `computeTradeRisk` from `lib/pnl.ts`) instead of re-deriving P&L, and adds
 * the one thing those primitives lack: eligibility + evidence metadata on
 * every result.
 *
 * Deliberately NOT changed: the three legacy engines
 * (`useAnalyticsMetrics`, `useDashboardMetrics`, `TradeStatsCards`) keep
 * serving their existing pages untouched. Where this engine canonicalizes a
 * disputed definition, the choice is documented below.
 *
 * Canonical rules (each also stated on the function it governs):
 * - Population: CLOSED trades only for realized metrics. Open trades carry no
 *   realized P&L in this app's model (`pnl.ts`) and are excluded as
 *   `open-position`, never zero-filled into averages.
 * - Value source: `pnlFor` — computed when the instrument is supported,
 *   otherwise the stored figure (app convention). Non-finite results are
 *   excluded as `uncomputable-pnl`, never coerced.
 * - Breakeven (net P&L === 0): counted in denominators and reported as
 *   `scratches`, in neither wins nor losses.
 * - winRate = wins / eligibleTotal × 100 (scratches dilute, documented).
 * - avgLoss is a POSITIVE magnitude (dashboard convention, documented).
 * - Ratios are `null` — never NaN/Infinity — when their denominator is empty.
 * - Dates are inclusive YYYY-MM-DD strings compared lexicographically
 *   (timezone-naive, matching storage). Intraday order follows input order:
 *   records carry no intraday timestamps.
 * - Equity/drawdown run from a $0 baseline: the app stores no starting
 *   balance per trade series, so drawdown-% is relative to peak cumulative
 *   P&L (0 when the peak never exceeds 0).
 * - Currency follows `computeTradePnl` (USD via static reference rates when
 *   conversion applies — those rates are labelled reference data in
 *   `lib/positionCalculator/rates.ts`, not live).
 * - Fees: only recorded fees enter totals. Missing fees are NOT assumed
 *   zero silently — `feeReport` discloses the missing count beside every
 *   total that mixes them.
 * - Risk is never inferred: R-metrics exclude trades without a usable stop
 *   loss (`missing-risk`).
 * - Portfolio boundaries are intact: `portfolio` slices with the app's
 *   `?? 'Default Portfolio'` fallback, and per-record ids stay attached.
 * - Partial exits / multiple executions: the stored model keeps one averaged
 *   record per trade (fills collapse on save), so each trade counts exactly
 *   once. Same-id duplicates are excluded defensively as `duplicate-id`.
 *
 * Explicitly UNSUPPORTED (cannot be derived from available fields):
 * Sharpe ratio (no daily-return series, no risk-free rate), unrealized P&L
 * (no market-price feed — `LIVE_FEED_AVAILABLE` is false), trade duration /
 * holding time (no exit timestamps), funding/swaps (no field), session
 * analysis such as London/New-York (no timezone-aware session data),
 * return-on-capital (no per-trade capital attribution).
 */

// Same fallback the app applies everywhere (`tradePortfolio`, Portfolio page).
const tradePortfolioName = (t: Trade): string => t.portfolio ?? 'Default Portfolio'

/** Net realized P&L for a closed trade, or null when unavailable. */
export function realizedPnl(t: Trade): number | null {
  if (t.status !== 'closed') return null
  const v = pnlFor(t)
  return Number.isFinite(v) ? v : null
}

/**
 * Cohort slicing: portfolio + inclusive date range. First occurrence of an id
 * wins; repeats are excluded as `duplicate-id` (defensive — store ids are
 * unique in practice, and a suspected duplicate is never deleted).
 */
export function partitionTrades(trades: Trade[], opts: SliceOpts = {}): Partitioned {
  const seen = new Set<string>()
  const inScope: Trade[] = []
  const outOfScope: Partitioned['outOfScope'] = []
  for (const t of trades) {
    const reasons: ExclusionReason[] = []
    if (seen.has(t.id)) reasons.push('duplicate-id')
    else seen.add(t.id)
    if (opts.portfolio !== undefined && tradePortfolioName(t) !== opts.portfolio) {
      reasons.push('outside-portfolio')
    }
    if ((opts.from !== undefined && t.date < opts.from) || (opts.to !== undefined && t.date > opts.to)) {
      reasons.push('out-of-date-range')
    }
    if (reasons.length > 0) outOfScope.push({ trade: t, reasons })
    else inScope.push(t)
  }
  return { inScope, outOfScope }
}

/**
 * Eligible = closed with a finite realized P&L. Open trades are excluded as
 * `open-position`; closed trades whose P&L cannot be computed or recovered
 * from storage are excluded as `uncomputable-pnl` (or `missing-entry-data`
 * when entry/quantity itself is invalid — the actionable distinction).
 */
export function selectRealized(inScope: Trade[]): Eligibility {
  const eligible: Trade[] = []
  const excluded: Eligibility['excluded'] = []
  for (const t of inScope) {
    if (t.status !== 'closed') {
      excluded.push({ trade: t, reasons: ['open-position'] })
      continue
    }
    if (!(t.entryPrice > 0) || !(t.quantity > 0)) {
      excluded.push({ trade: t, reasons: ['missing-entry-data'] })
      continue
    }
    if (!Number.isFinite(pnlFor(t))) {
      excluded.push({ trade: t, reasons: ['uncomputable-pnl'] })
      continue
    }
    eligible.push(t)
  }
  return { eligible, excluded }
}

/**
 * Eligible for R-based metrics: realized set further restricted to trades
 * with a usable stop loss. `computeTradeRisk` returns null without one (or
 * with invalid entry/quantity) — those records are excluded as
 * `missing-risk`. Risk is never inferred from an incomplete record.
 */
export function selectWithRisk(inScope: Trade[]): Eligibility {
  const base = selectRealized(inScope)
  const eligible: Trade[] = []
  const excluded: Eligibility['excluded'] = [...base.excluded]
  for (const t of base.eligible) {
    const risk = computeTradeRisk(t)
    if (risk == null || !(risk > 0)) excluded.push({ trade: t, reasons: ['missing-risk'] })
    else eligible.push(t)
  }
  return { eligible, excluded }
}

function basisFor(n: number): { basis: EvidenceMeta['basis']; reason: string } {  if (n < INSUFFICIENT_N) {
    return {
      basis: 'insufficient',
      reason: `Only ${n} eligible trade${n === 1 ? '' : 's'} (fewer than ${INSUFFICIENT_N}) — too limited to interpret.`,
    }
  }
  if (n < PRELIMINARY_N) {
    return {
      basis: 'preliminary',
      reason: `${n} eligible trades — suggestive only, not a basis for conclusions.`,
    }
  }
  return {
    basis: 'descriptive',
    reason: `${n} eligible trades — describes this sample; not a prediction about future trades.`,
  }
}

/** Public basis reading for a sample size (shared with the discovery layer). */
export function basisForCount(n: number): { basis: EvidenceMeta['basis']; reason: string } {
  return basisFor(n)
}

function metaFor(
  metricId: string,
  eligible: Trade[],
  excluded: { reasons: ExclusionReason[] }[]
): EvidenceMeta {
  const exclusions: Partial<Record<ExclusionReason, number>> = {}
  for (const e of excluded) {
    for (const r of e.reasons) exclusions[r] = (exclusions[r] ?? 0) + 1
  }
  const dates = eligible.map(t => t.date).sort()
  const basis = basisFor(eligible.length)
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

interface Scoped {
  eligible: Trade[]
  allExcluded: { reasons: ExclusionReason[] }[]
}

function scope(trades: Trade[], opts: SliceOpts | undefined, needRisk: boolean): Scoped {
  const part = partitionTrades(trades, opts ?? {})
  const sel = needRisk ? selectWithRisk(part.inScope) : selectRealized(part.inScope)
  return { eligible: sel.eligible, allExcluded: [...part.outOfScope, ...sel.excluded] }
}

const sum = (xs: number[]): number => xs.reduce((s, v) => s + v, 0)

/**
 * Total / average net P&L plus gross legs.
 * Formula: total = Σ realizedPnl; average = total ÷ count (0 when empty);
 * grossProfit = Σ pnl>0; grossLoss = |Σ pnl<0|.
 */
export function pnlSummary(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<{ total: number; average: number; grossProfit: number; grossLoss: number; count: number }> {
  const { eligible, allExcluded } = scope(trades, opts, false)
  const pnls = eligible.map(t => realizedPnl(t) as number)
  const total = sum(pnls)
  const grossProfit = sum(pnls.filter(v => v > 0))
  const grossLoss = Math.abs(sum(pnls.filter(v => v < 0)))
  return {
    value: {
      total,
      average: pnls.length > 0 ? total / pnls.length : 0,
      grossProfit,
      grossLoss,
      count: pnls.length,
    },
    meta: metaFor('pnl-summary', eligible, allExcluded),
  }
}

/**
 * Wins / losses / scratches and win rate.
 * Formula: wins = pnl>0, losses = pnl<0, scratches = pnl===0;
 * winRate = wins ÷ eligibleTotal × 100 (0 when empty). Scratches dilute the
 * rate and are reported separately — the documented breakeven rule.
 */
export function winLossRate(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<{ wins: number; losses: number; scratches: number; total: number; winRate: number }> {
  const { eligible, allExcluded } = scope(trades, opts, false)
  const pnls = eligible.map(t => realizedPnl(t) as number)
  const wins = pnls.filter(v => v > 0).length
  const losses = pnls.filter(v => v < 0).length
  const scratches = pnls.filter(v => v === 0).length
  return {
    value: { wins, losses, scratches, total: pnls.length, winRate: pnls.length > 0 ? (wins / pnls.length) * 100 : 0 },
    meta: metaFor('win-loss-rate', eligible, allExcluded),
  }
}

/**
 * Profit factor = grossProfit ÷ grossLoss, or null when there is no gross
 * loss (never Infinity). A null factor with grossProfit > 0 means "no losing
 * trades in scope", not an infinite edge.
 */
export function profitFactor(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<{ grossProfit: number; grossLoss: number; factor: number | null }> {
  const { eligible, allExcluded } = scope(trades, opts, false)
  const pnls = eligible.map(t => realizedPnl(t) as number)
  const grossProfit = sum(pnls.filter(v => v > 0))
  const grossLoss = Math.abs(sum(pnls.filter(v => v < 0)))
  return {
    value: { grossProfit, grossLoss, factor: grossLoss > 0 ? grossProfit / grossLoss : null },
    meta: metaFor('profit-factor', eligible, allExcluded),
  }
}

/**
 * Average winning / losing trade. avgLoss is a POSITIVE magnitude
 * (dashboard convention, documented here) so expectancy reads naturally.
 * Both are 0 when their side is empty.
 */
export function avgWinLoss(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<{ avgWin: number; avgLoss: number; winCount: number; lossCount: number }> {
  const { eligible, allExcluded } = scope(trades, opts, false)
  const pnls = eligible.map(t => realizedPnl(t) as number)
  const won = pnls.filter(v => v > 0)
  const lost = pnls.filter(v => v < 0)
  return {
    value: {
      avgWin: won.length > 0 ? sum(won) / won.length : 0,
      avgLoss: lost.length > 0 ? Math.abs(sum(lost)) / lost.length : 0,
      winCount: won.length,
      lossCount: lost.length,
    },
    meta: metaFor('avg-win-loss', eligible, allExcluded),
  }
}

/**
 * Expectancy per trade = (wins/total) × avgWin − (losses/total) × avgLoss,
 * with rates over the eligible total (scratches dilute, matching winRate).
 */
export function expectancy(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<{ expectedValue: number; winRate: number; avgWin: number; avgLoss: number }> {
  const wl = winLossRate(trades, opts)
  const aw = avgWinLoss(trades, opts)
  const total = wl.value.total
  const expectedValue =
    total > 0 ? (wl.value.wins / total) * aw.value.avgWin - (wl.value.losses / total) * aw.value.avgLoss : 0
  return {
    value: { expectedValue, winRate: wl.value.winRate, avgWin: aw.value.avgWin, avgLoss: aw.value.avgLoss },
    meta: { ...wl.meta, metricId: 'expectancy' },
  }
}

/**
 * R-multiples on NET P&L over currency risk (`rMultipleFor`).
 * averageR is null when empty (never NaN); cumulativeR sums the multiples.
 */
export function rMultiples(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<{ count: number; averageR: number | null; cumulativeR: number; pairs: { tradeId: string; realized: number }[] }> {
  const { eligible, allExcluded } = scope(trades, opts, true)
  const pairs = eligible.map(t => ({ tradeId: t.id, realized: rMultipleFor(t) as number }))
  const rs = pairs.map(p => p.realized)
  return {
    value: {
      count: rs.length,
      averageR: rs.length > 0 ? sum(rs) / rs.length : null,
      cumulativeR: sum(rs),
      pairs,
    },
    meta: metaFor('r-multiples', eligible, allExcluded),
  }
}

/**
 * Planned (Trade.riskReward) vs realized (R-multiple) per trade, paired only
 * where BOTH are finite and positive. Unpaired records stay out of the
 * averages and are counted in exclusions (`missing-risk` covers the realized
 * side; a missing plan simply has no pair).
 */
export function plannedVsRealized(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<{
  count: number
  plannedAvg: number | null
  realizedAvg: number | null
  pairs: { tradeId: string; planned: number; realized: number }[]
}> {
  const { eligible, allExcluded } = scope(trades, opts, true)
  const pairs: { tradeId: string; planned: number; realized: number }[] = []
  for (const t of eligible) {
    const planned = typeof t.riskReward === 'number' && Number.isFinite(t.riskReward) ? t.riskReward : null
    const realized = rMultipleFor(t)
    if (planned !== null && planned > 0 && realized !== null && Number.isFinite(realized)) {
      pairs.push({ tradeId: t.id, planned, realized })
    }
  }
  return {
    value: {
      count: pairs.length,
      plannedAvg: pairs.length > 0 ? sum(pairs.map(p => p.planned)) / pairs.length : null,
      realizedAvg: pairs.length > 0 ? sum(pairs.map(p => p.realized)) / pairs.length : null,
      pairs,
    },
    meta: metaFor('planned-vs-realized', eligible, allExcluded),
  }
}

/**
 * Planned currency risk vs realized outcome per trade.
 * plannedRisk = `computeTradeRisk` (same instrument maths as P&L);
 * realized = net realized P&L. Totals sum the paired legs.
 */
export function plannedRiskOutcomes(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<{
  count: number
  totalPlannedRisk: number
  totalRealized: number
  pairs: { tradeId: string; plannedRisk: number; realized: number }[]
}> {
  const { eligible, allExcluded } = scope(trades, opts, true)
  const pairs = eligible.map(t => ({
    tradeId: t.id,
    plannedRisk: computeTradeRisk(t) as number,
    realized: realizedPnl(t) as number,
  }))
  return {
    value: {
      count: pairs.length,
      totalPlannedRisk: sum(pairs.map(p => p.plannedRisk)),
      totalRealized: sum(pairs.map(p => p.realized)),
      pairs,
    },
    meta: metaFor('planned-risk-outcomes', eligible, allExcluded),
  }
}

/**
 * Equity progression from per-day net sums, sorted lexicographically.
 * Intraday order follows input order (records carry no intraday timestamps).
 * Drawdown is peak-to-trough on that curve from a $0 baseline — the app
 * stores no starting balance per series, so maxDrawdownPct is relative to
 * peak cumulative P&L and stays 0 when the peak never exceeds 0.
 */
export function equityProgression(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<{ points: { date: string; cumulative: number }[]; maxDrawdown: number; maxDrawdownPct: number }> {
  const { eligible, allExcluded } = scope(trades, opts, false)
  const byDay = new Map<string, number>()
  for (const t of eligible) {
    byDay.set(t.date, (byDay.get(t.date) ?? 0) + (realizedPnl(t) as number))
  }
  const days = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
  let cumulative = 0
  let peak = 0
  let maxDrawdown = 0
  let maxDrawdownPct = 0
  const points = days.map(([date, pnl]) => {
    cumulative += pnl
    if (cumulative > peak) peak = cumulative
    const dd = cumulative - peak
    if (dd < maxDrawdown) {
      maxDrawdown = dd
      maxDrawdownPct = peak > 0 ? (dd / peak) * 100 : 0
    }
    return { date, cumulative }
  })
  return {
    value: { points, maxDrawdown, maxDrawdownPct },
    meta: metaFor('equity-progression', eligible, allExcluded),
  }
}

/**
 * Fee coverage. Totals sum RECORDED fees only; records without a fee are
 * disclosed via missingCount/missingIds rather than silently treated as
 * zero-cost. Applies to all in-scope trades (a fee on an open trade is still
 * a cost paid), so eligibility here is scope-only, not realized-only.
 * missingIds is capped at 100 with `truncated` set when capped.
 */
export function feeReport(
  trades: Trade[],
  opts?: SliceOpts
): MetricResult<{
  recordedTotal: number
  withFeeCount: number
  missingCount: number
  missingIds: string[]
  truncated: boolean
  assumption: string
}> {
  const { inScope, outOfScope } = partitionTrades(trades, opts ?? {})
  const withFee = inScope.filter(t => typeof t.fee === 'number' && Number.isFinite(t.fee))
  const missing = inScope.filter(t => !(typeof t.fee === 'number' && Number.isFinite(t.fee)))
  const CAP = 100
  return {
    value: {
      recordedTotal: sum(withFee.map(t => t.fee as number)),
      withFeeCount: withFee.length,
      missingCount: missing.length,
      missingIds: missing.slice(0, CAP).map(t => t.id),
      truncated: missing.length > CAP,
      assumption:
        'Totals sum recorded fees only. Records without a fee are disclosed here, not assumed zero-cost.',
    },
    meta: metaFor('fee-report', inScope, outOfScope),
  }
}

export type BreakdownKey =
  | 'symbol'
  | 'strategy'
  | 'side'
  | 'timeframe'
  | 'portfolio'
  | 'biasSituation'
  | 'entrySituation'
  | 'takeAgain'
  | 'mood'
  | 'planFollowed'
  | 'weekday'
  | 'month'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/**
 * Timezone-stable weekday bucket for a YYYY-MM-DD string. Constructing local
 * noon from parts (instead of parsing UTC midnight) keeps the calendar day
 * fixed in every timezone. Malformed input buckets as 'Unknown' — the
 * validation layer flags it separately.
 */
export function bucketWeekday(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date)
  if (!m) return 'Unknown'
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)
  if (Number.isNaN(d.getTime())) return 'Unknown'
  return WEEKDAYS[d.getDay()]
}

const groupValue = (t: Trade, key: BreakdownKey): string => {
  switch (key) {
    case 'symbol':
    case 'strategy':
    case 'side':
      return t[key]
    case 'portfolio':
      return tradePortfolioName(t)
    case 'weekday':
      return bucketWeekday(t.date)
    case 'month':
      return /^(\d{4}-\d{2})/.exec(t.date)?.[1] ?? 'Unknown'
    case 'timeframe':
    case 'biasSituation':
    case 'entrySituation':
    case 'takeAgain':
      return t[key] ?? '(unspecified)'
    case 'mood': {
      const mood = t.mood?.trim() ?? ''
      return mood === '' ? '(unrecorded)' : mood
    }
    case 'planFollowed':
      return t.planFollowed ?? '(unrecorded)'
  }
}

export interface BreakdownGroup {
  key: string
  scoped: number
  eligible: number
  wins: number
  losses: number
  scratches: number
  total: number
  average: number
  winRate: number
  tradeIds: string[]
}

/**
 * Per-group realized performance for a breakdown dimension. Groups form over
 * the in-scope set; totals/averages/win-rate use realized-eligible members
 * only (same formulas as the top-level metrics). Missing dimension values
 * bucket as '(unspecified)'; malformed dates as 'Unknown'. Sorted by total
 * descending, matching the app's existing breakdown convention.
 */
export function breakdown(
  trades: Trade[],
  key: BreakdownKey,
  opts?: SliceOpts
): MetricResult<{ groups: BreakdownGroup[] }> {
  const part = partitionTrades(trades, opts ?? {})
  const sel = selectRealized(part.inScope)
  const byKey = new Map<string, { scoped: number; members: Trade[] }>()
  for (const t of part.inScope) {
    const k = groupValue(t, key)
    const g = byKey.get(k) ?? { scoped: 0, members: [] }
    g.scoped += 1
    byKey.set(k, g)
  }
  for (const t of sel.eligible) byKey.get(groupValue(t, key))?.members.push(t)
  const groups: BreakdownGroup[] = [...byKey.entries()].map(([k, g]) => {
    const pnls = g.members.map(t => realizedPnl(t) as number)
    const wins = pnls.filter(v => v > 0).length
    const losses = pnls.filter(v => v < 0).length
    const scratches = pnls.filter(v => v === 0).length
    const total = sum(pnls)
    return {
      key: k,
      scoped: g.scoped,
      eligible: pnls.length,
      wins,
      losses,
      scratches,
      total,
      average: pnls.length > 0 ? total / pnls.length : 0,
      winRate: pnls.length > 0 ? (wins / pnls.length) * 100 : 0,
      tradeIds: g.members.map(t => t.id),
    }
  })
  groups.sort((a, b) => b.total - a.total)
  return {
    value: { groups },
    meta: metaFor(`breakdown-${key}`, sel.eligible, [...part.outOfScope, ...sel.excluded]),
  }
}
