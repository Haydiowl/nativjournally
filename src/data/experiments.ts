import type { ExecutionCriterionId } from './executionCriteria'

/**
 * Improvement experiments + weekly reviews (My Edge, Phase 5).
 *
 * Experiments test whether a behavior change is ASSOCIATED with better
 * outcomes — never whether it causes profit. All metrics reuse the Phase-2
 * eligibility layer; baselines are frozen snapshots so history cannot shift
 * as new trades arrive.
 */

export type ExperimentStatus = 'planned' | 'active' | 'paused' | 'completed' | 'abandoned'

/**
 * Which recorded signal counts as "adherent". Every variant resolves to
 * adherent / non-adherent / UNKNOWN per trade — unanswered stays unknown,
 * never a failure.
 */
export type AdherenceSignal =
  | { kind: 'plan-yes' }
  | { kind: 'mistake-absent'; mistake?: string }
  | { kind: 'check'; criterion: ExecutionCriterionId }

export const signalLabel = (s: AdherenceSignal): string => {
  switch (s.kind) {
    case 'plan-yes':
      return 'Trade marked as following the plan'
    case 'mistake-absent':
      return s.mistake ? `No "${s.mistake}" tag` : 'No mistake tags'
    case 'check':
      return 'Checklist answer “yes”'
  }
}

export interface ExperimentMetrics {
  eligible: number
  total: number
  average: number
  winRate: number
  wins: number
  losses: number
  avgR: number | null
  rCount: number
  maxDrawdown: number
  maxDrawdownPct: number
  grossProfit: number
  grossLoss: number
  feeTotal: number
  mistakeCount: number
  /** Adherence snapshot for the experiment's signal (null when not measured). */
  adherence: { adherent: number; evaluated: number; unknown: number; rate: number | null } | null
}

export const emptyMetrics = (): ExperimentMetrics => ({
  eligible: 0, total: 0, average: 0, winRate: 0, wins: 0, losses: 0,
  avgR: null, rCount: 0, maxDrawdown: 0, maxDrawdownPct: 0,
  grossProfit: 0, grossLoss: 0, feeTotal: 0, mistakeCount: 0,
  adherence: null,
})

export interface ExperimentEvent {
  at: string
  from: ExperimentStatus
  to: ExperimentStatus
  note?: string
}

export interface Experiment {
  id: string
  name: string
  description: string
  hypothesis: string
  behaviorChange: string
  adherenceSignal: AdherenceSignal
  baselineFrom: string
  baselineTo: string
  /** Frozen at creation — never recomputed, so history cannot shift. */
  baseline: ExperimentMetrics
  targetTrades: number | null
  targetEndDate: string | null
  startDate: string
  endDate: string | null
  status: ExperimentStatus
  /** 'all' or an exact portfolio name. Mixed scopes are never blended. */
  portfolio: string
  /** Source discovery kind id (a link, not a copied insight record). */
  discoveryId?: string
  createdAt: string
  updatedAt: string
  completedAt: string | null
  evaluationNotes: string
  conclusion: string
  history: ExperimentEvent[]
}

export interface ExperimentInput {
  name: string
  description?: string
  hypothesis: string
  behaviorChange: string
  adherenceSignal: AdherenceSignal
  baselineFrom: string
  baselineTo: string
  targetTrades?: number | null
  targetEndDate?: string | null
  startDate: string
  endDate?: string | null
  portfolio?: string
  discoveryId?: string
}

const TRANSITIONS: Record<ExperimentStatus, ExperimentStatus[]> = {
  planned: ['active', 'abandoned'],
  active: ['paused', 'completed', 'abandoned'],
  paused: ['active', 'completed', 'abandoned'],
  completed: [],
  abandoned: [],
}

/** Terminal states accept no further transitions — history is preserved. */
export const canTransition = (from: ExperimentStatus, to: ExperimentStatus): boolean =>
  TRANSITIONS[from].includes(to)

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const isDate = (d: string): boolean => {
  if (!DATE_RE.test(d)) return false
  const dt = new Date(`${d}T12:00:00`)
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === d
}

/** Blocking validation for the experiment form. Returns error strings. */
export function validateExperimentInput(input: ExperimentInput): string[] {
  const errs: string[] = []
  if (!input.name.trim()) errs.push('Name is required.')
  if (!input.hypothesis.trim()) errs.push('Hypothesis is required.')
  if (!input.behaviorChange.trim()) errs.push('Describe the behavior change being tested.')
  const s = input.adherenceSignal
  if (!s || (s.kind !== 'plan-yes' && s.kind !== 'mistake-absent' && s.kind !== 'check')) {
    errs.push('Choose how adherence is measured.')
  } else if (s.kind === 'mistake-absent' && s.mistake !== undefined && s.mistake.trim() === '') {
    errs.push('Name the mistake label, or measure any mistake tags.')
  }
  if (!isDate(input.baselineFrom) || !isDate(input.baselineTo)) {
    errs.push('Baseline period needs valid from/to dates.')
  } else if (input.baselineFrom > input.baselineTo) {
    errs.push('Baseline start must not be after baseline end.')
  }
  if (!isDate(input.startDate)) errs.push('Experiment start needs a valid date.')
  if (input.endDate !== undefined && input.endDate !== null && input.endDate !== '') {
    if (!isDate(input.endDate)) errs.push('Experiment end is not a valid date.')
    else if (isDate(input.startDate) && input.endDate < input.startDate) {
      errs.push('Experiment end must not be before the start.')
    }
  }
  const targetN = input.targetTrades ?? null
  const targetD = input.targetEndDate && input.targetEndDate !== '' ? input.targetEndDate : null
  if ((targetN === null || !(targetN > 0)) && !targetD) {
    errs.push('Set a target trade count or a target end date (or both).')
  }
  if (targetN !== null && !(targetN > 0 && Number.isInteger(targetN))) {
    errs.push('Target trade count must be a whole number above 0.')
  }
  if (targetD && !isDate(targetD)) errs.push('Target end date is not valid.')
  return errs
}

let edgeIdCounter = 0
export const nextEdgeId = (prefix: string): string =>
  `${prefix}-${Date.now().toString(36)}-${(edgeIdCounter++).toString(36)}-${Math.floor(Math.random() * 1296).toString(36)}`

// ---------------------------------------------------------------------------
// Weekly reviews
// ---------------------------------------------------------------------------

export interface WeekSnapshot {
  weekStart: string
  weekEnd: string
  tradeIds: string[]
  count: number
  net: number
  winRate: number
  wins: number
  losses: number
  profitFactor: number | null
  avgR: number | null
  rCount: number
  maxDrawdown: number
  feeTotal: number
  feeMissing: number
  mistakeCounts: { label: string; count: number }[]
  bestStrategy: { key: string; total: number; count: number } | null
  worstStrategy: { key: string; total: number; count: number } | null
  adherence: { adherent: number; evaluated: number; unknown: number; rate: number | null }
  experimentStates: { id: string; name: string; status: ExperimentStatus; eligible: number; adherenceRate: number | null }[]
  priority: { title: string; reason: string }
  /** Journal linkage: entries tied to this week's trades vs all entries. Counts only. */
  journalLinked: number
  journalTotal: number
}

export interface WeeklyReview {
  id: string
  weekStart: string
  weekEnd: string
  createdAt: string
  updatedAt: string
  portfolio: string
  /** Frozen at save — reopening never regenerates it. */
  snapshot: WeekSnapshot
  /** The only freely editable part after saving. */
  notes: string
  /** Optional link to a Journal entry created from this review. */
  journalEntryId?: string
}

export interface WeeklyReviewInput {
  weekStart: string
  weekEnd: string
  portfolio: string
  snapshot: WeekSnapshot
  notes?: string
}
