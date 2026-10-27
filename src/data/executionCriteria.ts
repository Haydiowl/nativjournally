/**
 * Execution-criteria registry (My Edge, Phase 4).
 *
 * The fixed, clearly-defined set of plan-adherence questions a trade can
 * answer. Each criterion is USER-confirmed per trade (`Trade.planChecks`);
 * there is no automatic evaluation — the stored model keeps no plan record,
 * no stop-loss history, and no target-fill trail, so any machine judgment
 * would be inference, and the spec forbids inferring execution quality.
 *
 * Unknown stays unknown: an unanswered criterion renders as "Unanswered",
 * never as a pass or a fail.
 */

export type ExecutionCriterionId =
  | 'entry-setup'
  | 'position-size'
  | 'stop-loss'
  | 'exit-plan'
  | 'entry-conditions'

export interface ExecutionCriterion {
  id: ExecutionCriterionId
  /** Short label shown beside the Yes/No controls. */
  label: string
  /** What a "yes" means, in the user's own terms. */
  description: string
  /**
   * What reliable data WOULD evaluate this without asking (informational —
   * the stored model currently keeps none of it, hence user-only).
   */
  reliableData: string
}

export const EXECUTION_CRITERIA: ExecutionCriterion[] = [
  {
    id: 'entry-setup',
    label: 'Entry followed the intended setup',
    description: 'The entry matched the setup described before the trade.',
    reliableData: 'A recorded pre-trade plan to compare the entry against (not stored).',
  },
  {
    id: 'position-size',
    label: 'Position size respected the planned risk',
    description: 'Size stayed within the risk the plan allowed.',
    reliableData: 'A per-trade risk budget to compare currency risk against (not stored).',
  },
  {
    id: 'stop-loss',
    label: 'Stop-loss plan was respected',
    description: 'The stop was placed as planned and never moved away.',
    reliableData: 'A stop-loss edit history (only the final stop is stored).',
  },
  {
    id: 'exit-plan',
    label: 'Exit followed the intended plan',
    description: 'The exit happened at, or for the reason, the plan gave.',
    reliableData: 'Target-fill records distinguishing planned from improvised exits (only the final exit is stored).',
  },
  {
    id: 'entry-conditions',
    label: 'Entry met the stated conditions',
    description: 'Every must-hold condition for entry was true at entry time.',
    reliableData: 'A condition checklist snapshot at entry time (not stored).',
  },
]

export const criterionById = (id: string): ExecutionCriterion | undefined =>
  EXECUTION_CRITERIA.find(c => c.id === id)

/** Plan-adherence answers. Absent = unrecorded (never a default label). */
export type PlanFollowed = 'yes' | 'no' | 'partial'

export const PLAN_FOLLOWED_OPTIONS: { value: PlanFollowed; label: string }[] = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
  { value: 'partial', label: 'Partially' },
]

/** Common pre-trade states offered as suggestions; free text stays allowed. */
export const COMMON_MOODS = [
  'Calm',
  'Focused',
  'Confident',
  'Neutral',
  'Anxious',
  'Impatient',
  'Frustrated',
  'Tired',
]

/** Common rule-violation labels offered beside the user's own mistake tags. */
export const COMMON_MISTAKES = [
  'FOMO',
  'Revenge trading',
  'Early exit',
  'Late entry',
  'Moving stop',
  'Overtrading',
  'Missed setup',
]
