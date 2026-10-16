import type { Trade } from '../../data/trades'

/**
 * Shared evidence and eligibility types for the My Edge foundation
 * (Phase 2). Every analytical result carries the metadata a future finding
 * needs: which records were included, what was excluded and why, and how far
 * the result may be interpreted.
 */

/** Why a record was left out of a particular calculation. */
export type ExclusionReason =
  | 'open-position'
  | 'missing-entry-data'
  | 'uncomputable-pnl'
  | 'missing-risk'
  | 'missing-dimension'
  | 'out-of-date-range'
  | 'outside-portfolio'
  | 'duplicate-id'

/**
 * How far a result may be interpreted. Deliberately coarse: these are
 * sample-size conventions with plain-language reasons, not a statistical
 * confidence score.
 * - `insufficient`: fewer than 5 eligible trades — too limited to interpret.
 * - `preliminary`: 5–19 eligible trades — suggestive only.
 * - `descriptive`: 20+ eligible trades — describes this sample; still not a
 *   prediction about future trades.
 */
export type Basis = 'descriptive' | 'preliminary' | 'insufficient'

export const INSUFFICIENT_N = 5
export const PRELIMINARY_N = 20

export interface EvidenceMeta {
  metricId: string
  /** Ids of the trades the value was computed from, in input order. */
  tradeIds: string[]
  eligibleCount: number
  excludedCount: number
  /** Exclusion reason → number of records skipped for it. */
  exclusions: Partial<Record<ExclusionReason, number>>
  /** Inclusive YYYY-MM-DD bounds of the eligible set, or null when empty. */
  dateRange: { from: string; to: string } | null
  sampleSize: number
  basis: Basis
  basisReason: string
}

export interface MetricResult<T> {
  value: T
  meta: EvidenceMeta
}

/** Cohort slicing. Dates are inclusive YYYY-MM-DD strings compared
 *  lexicographically (timezone-naive, matching how the app stores dates). */
export interface SliceOpts {
  from?: string
  to?: string
  /** Exact portfolio name; uses the app's `?? 'Default Portfolio'` fallback. */
  portfolio?: string
}

export interface Partitioned {
  inScope: Trade[]
  outOfScope: { trade: Trade; reasons: ExclusionReason[] }[]
}

export interface Eligibility {
  eligible: Trade[]
  excluded: { trade: Trade; reasons: ExclusionReason[] }[]
}

export type ValidationSeverity = 'error' | 'warning' | 'info'

export interface HealthIssue {
  type: string
  severity: ValidationSeverity
  tradeId?: string
  message: string
  resolution: string
}

export interface HealthSummary {
  datasetSize: number
  issueCount: number
  bySeverity: Record<ValidationSeverity, number>
  byType: Record<string, number>
  issues: HealthIssue[]
  generatedAt: string
}
