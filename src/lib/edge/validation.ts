import type { Trade } from '../../data/trades'
import { criterionById } from '../../data/executionCriteria'
import { isDuplicateTrade } from '../brokers'
import { pnlFor } from '../pnl'
import { INSTRUMENTS } from '../../data/instruments'
import type { HealthIssue, HealthSummary } from './types'

/**
 * Read-only data validation for the My Edge foundation (Phase 2).
 *
 * Every function inspects and reports; nothing here modifies, deletes, or
 * migrates records. A suspected duplicate is a warning — never permission to
 * delete anything automatically.
 *
 * Severity contract:
 * - `error`: the record cannot be trusted in calculations (missing required
 *   values, invalid numerics, uncomputable P&L).
 * - `warning`: usable with caveats (suspected duplicates, contradictory
 *   exit data, dangling journal/portfolio references).
 * - `info`: coverage gaps that shape interpretation (missing fee, missing
 *   stop loss, unknown instrument, open position).
 */

const catalogSymbols = new Set(INSTRUMENTS.map(i => i.symbol.toUpperCase()))

const issue = (
  type: HealthIssue['type'],
  severity: HealthIssue['severity'],
  message: string,
  resolution: string,
  tradeId?: string
): HealthIssue => ({ type, severity, message, resolution, ...(tradeId ? { tradeId } : {}) })

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

const isValidDate = (d: string): boolean => {
  if (!DATE_RE.test(d)) return false
  const dt = new Date(`${d}T12:00:00`)
  if (Number.isNaN(dt.getTime())) return false
  // Guard against rollover (e.g. month 13 becoming next January).
  return dt.toISOString().slice(0, 10) === d
}

/**
 * Parse a trade entry timestamp into a Date for submission-time validation.
 * Accepts "YYYY-MM-DD" (date-only trading day) and "YYYY-MM-DDTHH:MM[:SS]"
 * (local trading time). Returns null for missing or unparseable values so
 * callers surface a validation error instead of fabricating a fallback date.
 */
export const parseTradeEntryAt = (at: string | null | undefined): Date | null => {
  if (!at) return null
  const dateStr = at.slice(0, 10)
  if (!DATE_RE.test(dateStr)) return null
  const iso = /^\d{4}-\d{2}-\d{2}T/.test(at) ? at : `${dateStr}T00:00:00`
  const parsed = new Date(iso)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

/**
 * Compose a trade entry timestamp from a trading date (YYYY-MM-DD) and an
 * optional entry time (HH:MM). An absent/empty optional time falls back to the
 * documented default (12:00) so the composed timestamp is never malformed;
 * invalid dates return null and must surface as validation errors.
 */
export const composeTradeEntryAt = (date: string | null | undefined, time?: string | null): string | null => {
  if (!date) return null
  const dateStr = date.slice(0, 10)
  if (!DATE_RE.test(dateStr)) return null
  const t = time && TIME_RE.test(time) ? time : '12:00'
  const composed = `${dateStr}T${t}:00`
  const parsed = new Date(composed)
  return Number.isNaN(parsed.getTime()) ? null : composed
}

export interface TradeValidationContext {
  /** Registered portfolio names, for resolving `trade.portfolio`. */
  portfolioNames?: string[]
}

/**
 * Validate one trade record. Returns issues ordered error → warning → info.
 * Pure and side-effect free.
 */
export function validateTrade(t: Trade, ctx: TradeValidationContext = {}): HealthIssue[] {
  const out: HealthIssue[] = []
  const id = t.id

  // ---- required values -----------------------------------------------------
  if (!t.id || typeof t.id !== 'string') {
    out.push(issue('missing-id', 'error', 'Trade has no usable id.', 'Assign a stable unique id before analysis; exclude until then.'))
  }
  if (!t.date || !isValidDate(t.date)) {
    out.push(issue('invalid-date', 'error', `Date "${t.date ?? ''}" is not a valid YYYY-MM-DD day.`, 'Correct the date; exclude from date-range and weekday analysis until then.', id))
  }
  if (!t.symbol || !t.symbol.trim()) {
    out.push(issue('missing-symbol', 'error', 'Trade has no instrument symbol.', 'Set the traded instrument; exclude from instrument breakdowns until then.', id))
  }
  if (t.side !== 'buy' && t.side !== 'sell') {
    out.push(issue('invalid-side', 'error', `Direction "${String(t.side)}" is not buy/sell.`, 'Correct the direction; direction analysis is meaningless until then.', id))
  }
  if (!t.strategy || !t.strategy.trim()) {
    out.push(issue('missing-strategy', 'warning', 'Trade has no strategy label.', 'Label the setup; it currently lands in no strategy cohort.', id))
  }

  // ---- numerics ------------------------------------------------------------
  if (!(typeof t.quantity === 'number') || !Number.isFinite(t.quantity) || t.quantity <= 0) {
    out.push(issue('invalid-quantity', 'error', `Quantity "${String(t.quantity)}" is not a positive number.`, 'Correct the size; P&L and risk math need it.', id))
  }
  if (!(typeof t.entryPrice === 'number') || !Number.isFinite(t.entryPrice) || t.entryPrice <= 0) {
    out.push(issue('invalid-entry', 'error', `Entry price "${String(t.entryPrice)}" is not a positive number.`, 'Correct the entry; it anchors every calculation.', id))
  }
  if (typeof t.exitPrice !== 'number' || !Number.isFinite(t.exitPrice) || t.exitPrice < 0) {
    out.push(issue('invalid-exit', 'error', `Exit price "${String(t.exitPrice)}" is not a non-negative number.`, 'Correct the exit; use 0 only for open trades.', id))
  }
  if (t.fee !== undefined && (!(typeof t.fee === 'number') || !Number.isFinite(t.fee) || t.fee < 0)) {
    out.push(issue('invalid-fee', 'error', `Fee "${String(t.fee)}" is not a non-negative number.`, 'Correct or remove the fee; it feeds net P&L.', id))
  }

  // ---- status / exit consistency -------------------------------------------
  if (t.status !== 'open' && t.status !== 'closed') {
    out.push(issue('invalid-status', 'error', `Status "${String(t.status)}" is not open/closed.`, 'Correct the status; realized metrics depend on it.', id))
  } else if (t.status === 'closed' && !(t.exitPrice > 0)) {
    // Matches the engine: withDerivedPnl/pnlFor treat these as open.
    out.push(issue('exit-missing', 'warning', 'Marked closed but exit price is 0 — the P&L engine treats this as an open trade with $0 realized.', 'Record the actual exit to close the trade, or mark it open.', id))
  }
  if (t.time !== undefined && t.time !== '' && !TIME_RE.test(t.time)) {
    out.push(issue('invalid-time', 'warning', `Time "${t.time}" is not HH:MM (24h).`, 'Correct the time or clear it; session analysis needs valid times.', id))
  }

  // ---- coverage gaps (info: usable record, limited interpretation) ---------
  if (t.status === 'open') {
    out.push(issue('open-position', 'info', 'Open trade: excluded from realized metrics (no unrealized P&L is tracked).', 'Close the trade to include its outcome.', id))
  }
  if (t.stopLoss == null) {
    out.push(issue('no-stop-loss', 'info', 'No stop loss recorded: excluded from R-multiple and planned-risk metrics.', 'Record the stop to enable risk-based analysis. Risk is never inferred.', id))
  }
  if (t.fee === undefined) {
    out.push(issue('fee-missing', 'info', 'No fee recorded: totals count only recorded fees (see feeReport).', 'Record commissions where known; otherwise note the gap.', id))
  }
  if (t.symbol && t.symbol.trim() && !catalogSymbols.has(t.symbol.trim().toUpperCase())) {
    out.push(issue('unknown-instrument', 'info', `Symbol "${t.symbol}" is outside the instrument catalog: P&L falls back to share-units math on stored figures.`, 'Confirm the spelling against the catalog, or accept catalog-fallback math.', id))
  }
  if (
    ctx.portfolioNames !== undefined &&
    (t.portfolio ?? 'Default Portfolio') !== 'Default Portfolio' &&
    !ctx.portfolioNames.includes(t.portfolio as string)
  ) {
    out.push(issue('unregistered-portfolio', 'warning', `Portfolio "${t.portfolio}" is not in the portfolio registry.`, 'Register the portfolio or correct the name; per-account results may mix otherwise.', id))
  }

  // ---- Phase 4 behavior fields (all optional; validate shape only) ---------
  if (t.planFollowed !== undefined && t.planFollowed !== 'yes' && t.planFollowed !== 'no' && t.planFollowed !== 'partial') {
    out.push(issue('invalid-plan-followed', 'warning', `Plan answer "${String(t.planFollowed)}" is not yes/no/partially.`, 'Re-answer whether the trade followed the plan, or clear the answer.', id))
  }
  if (t.planChecks !== undefined) {
    for (const [key, value] of Object.entries(t.planChecks)) {
      if (!criterionById(key)) {
        out.push(issue('unknown-criterion', 'warning', `Execution answer "${key}" matches no known criterion.`, 'Remove the stale answer; criteria come from the shared registry.', id))
      } else if (typeof value !== 'boolean') {
        out.push(issue('invalid-criterion-answer', 'error', `Execution answer for "${key}" is not yes/no.`, 'Re-answer the criterion or clear it.', id))
      }
    }
  }

  // ---- computability --------------------------------------------------------
  if (t.status === 'closed' && !Number.isFinite(pnlFor(t))) {
    out.push(issue('uncomputable-pnl', 'error', 'Realized P&L is neither computable nor recoverable from storage.', 'Fix entry/quantity/exit first; exclude from all money metrics until then.', id))
  }

  const rank: Record<HealthIssue['severity'], number> = { error: 0, warning: 1, info: 2 }
  return out.sort((a, b) => rank[a.severity] - rank[b.severity])
}

/**
 * Pairwise suspected duplicates using the app's own rule (same instrument,
 * day, direction, size and entry). Returns id pairs; the FIRST record of each
 * pair is the keeper by convention, but nothing is removed here.
 */
export function findPotentialDuplicates(trades: Trade[]): { tradeIds: [string, string]; reason: string }[] {
  const out: { tradeIds: [string, string]; reason: string }[] = []
  for (let i = 0; i < trades.length; i += 1) {
    for (let j = i + 1; j < trades.length; j += 1) {
      const a = trades[i]
      const b = trades[j]
      if (a.id !== b.id && isDuplicateTrade(a, [b])) {
        out.push({
          tradeIds: [a.id, b.id],
          reason: `Same ${a.symbol} ${a.date} ${a.side} ${a.quantity}@${a.entryPrice} as ${a.id}.`,
        })
      }
    }
  }
  return out
}

export interface DatasetValidationContext extends TradeValidationContext {
  /** Minimal journal refs to check link integrity: `{ id, tradeId? }`. */
  journalEntries?: { id: string; tradeId?: string }[]
}

/**
 * Join point between validation and metrics: drop eligible records that
 * carry error-severity issues. Eligibility alone keeps app-consistent edge
 * cases (e.g. closed-without-exit reads as $0); pairing it with validation
 * lets a consumer require fully clean inputs. Warnings and infos never drop.
 */
export function excludeErrored(
  eligible: Trade[],
  issues: HealthIssue[]
): { kept: Trade[]; dropped: { trade: Trade; issueTypes: string[] }[] } {
  const errored = new Map<string, string[]>()
  for (const i of issues) {
    if (i.severity === 'error' && i.tradeId) {
      const list = errored.get(i.tradeId) ?? []
      list.push(i.type)
      errored.set(i.tradeId, list)
    }
  }
  const kept: Trade[] = []
  const dropped: { trade: Trade; issueTypes: string[] }[] = []
  for (const t of eligible) {
    const issueTypes = errored.get(t.id)
    if (issueTypes) dropped.push({ trade: t, issueTypes })
    else kept.push(t)
  }
  return { kept, dropped }
}

/**
 * Validate a whole dataset: per-trade issues, suspected duplicates, and
 * dangling journal links. Returns the HealthSummary structure the future
 * Trade Data Health interface will render (counts, details, severities,
 * suggested actions are the per-issue `resolution` strings).
 */
export function validateDataset(trades: Trade[], ctx: DatasetValidationContext = {}): HealthSummary {
  const issues: HealthIssue[] = []
  for (const t of trades) issues.push(...validateTrade(t, ctx))
  for (const d of findPotentialDuplicates(trades)) {
    issues.push(
      issue(
        'suspected-duplicate',
        'warning',
        `Trades ${d.tradeIds[0]} and ${d.tradeIds[1]} look identical. ${d.reason}`,
        'Keep the correct record and delete the other manually — never auto-delete.',
        d.tradeIds[1]
      )
    )
  }
  if (ctx.journalEntries) {
    const ids = new Set(trades.map(t => t.id))
    for (const e of ctx.journalEntries) {
      if (e.tradeId && !ids.has(e.tradeId)) {
        issues.push(
          issue(
            'dangling-journal-link',
            'warning',
            `Journal entry ${e.id} links to missing trade ${e.tradeId}.`,
            'Relink the entry to a live trade or clear its link.',
          )
        )
      }
    }
  }
  const bySeverity: HealthSummary['bySeverity'] = { error: 0, warning: 0, info: 0 }
  const byType: HealthSummary['byType'] = {}
  for (const i of issues) {
    bySeverity[i.severity] += 1
    byType[i.type] = (byType[i.type] ?? 0) + 1
  }
  return {
    datasetSize: trades.length,
    issueCount: issues.length,
    bySeverity,
    byType,
    issues,
    generatedAt: new Date().toISOString(),
  }
}
