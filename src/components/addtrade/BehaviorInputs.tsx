import React, { useMemo } from 'react'
import Input from '../ui/Input'
import { useApp } from '../../context/AppContext'
import {
  COMMON_MOODS,
  EXECUTION_CRITERIA,
  PLAN_FOLLOWED_OPTIONS,
  type ExecutionCriterionId,
  type PlanFollowed,
} from '../../data/executionCriteria'

const Suggest = ({ values, onPick }: { values: string[]; onPick: (v: string) => void }) =>
  values.length === 0 ? null : (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {values.slice(0, 6).map(v => (
        <button
          key={v}
          type="button"
          onClick={() => onPick(v)}
          className="rounded-full bg-elevated px-2 py-0.5 text-xs text-gray-400 transition-colors hover:text-primary-400"
        >
          {v}
        </button>
      ))}
    </div>
  )

interface BehaviorInputsProps {
  mood: string
  onMoodChange: (v: string) => void
  planFollowed: PlanFollowed | ''
  onPlanFollowedChange: (v: PlanFollowed | '') => void
  planChecks: Partial<Record<ExecutionCriterionId, boolean>>
  onPlanChecksChange: (v: Partial<Record<ExecutionCriterionId, boolean>>) => void
}

/**
 * Phase 4 behavior capture, shared by Log Trade and Edit Trade so both flows
 * record the same optional fields into the same Trade properties.
 *
 * Everything here is optional and unanswered stays unanswered: the Yes/No
 * toggles clear on re-click (same pattern as "Take it again?"), and mood is
 * free text with suggestions only — never an automatic label.
 */
const BehaviorInputs: React.FC<BehaviorInputsProps> = ({
  mood,
  onMoodChange,
  planFollowed,
  onPlanFollowedChange,
  planChecks,
  onPlanChecksChange,
}) => {
  const { trades } = useApp()

  const moodSuggestions = useMemo(
    () =>
      Array.from(
        new Set([...COMMON_MOODS, ...trades.map(t => t.mood?.trim() ?? '').filter(s => s !== '')])
      ),
    [trades]
  )

  const setCheck = (id: ExecutionCriterionId, val: boolean | undefined) => {
    const next = { ...planChecks }
    if (val === undefined) delete next[id]
    else next[id] = val
    onPlanChecksChange(next)
  }

  return (
    <>
      <div>
        <Input
          label="Pre-trade mood (optional)"
          placeholder="e.g. Calm"
          value={mood}
          onChange={e => onMoodChange(e.target.value)}
        />
        <Suggest values={moodSuggestions} onPick={onMoodChange} />
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium text-gray-700">Followed plan?</p>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Followed plan">
          {PLAN_FOLLOWED_OPTIONS.map(o => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={planFollowed === o.value}
              onClick={() => onPlanFollowedChange(planFollowed === o.value ? '' : o.value)}
              className={[
                'rounded-md border px-3 py-2 text-sm font-medium capitalize transition-colors',
                planFollowed === o.value
                  ? 'border-primary-600/60 bg-primary-600/20 text-primary-300'
                  : 'border-line bg-elevated text-gray-600 hover:text-gray-900',
              ].join(' ')}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      <div className="sm:col-span-2">
        <p className="mb-1.5 text-sm font-medium text-gray-700">Execution checklist</p>
        <p className="mb-2 text-xs text-gray-500">
          Confirm what held true. Unanswered stays unknown — never a pass or a fail.
        </p>
        <div className="space-y-2">
          {EXECUTION_CRITERIA.map(c => {
            const v = planChecks[c.id]
            return (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-gray-700" title={c.description}>
                  {c.label}
                </span>
                <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={c.label}>
                  {(['yes', 'no'] as const).map(opt => {
                    const active = opt === 'yes' ? v === true : v === false
                    return (
                      <button
                        key={opt}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={`${c.label}: ${opt === 'yes' ? 'Yes' : 'No'}`}
                        onClick={() => setCheck(c.id, active ? undefined : opt === 'yes')}
                        className={[
                          'rounded-md border px-4 py-1.5 text-xs font-medium capitalize transition-colors',
                          active
                            ? opt === 'yes'
                              ? 'border-green-600/50 bg-green-600/20 text-green-500'
                              : 'border-red-500/50 bg-red-500/15 text-red-500'
                            : 'border-line bg-elevated text-gray-600 hover:text-gray-900',
                        ].join(' ')}
                      >
                        {opt === 'yes' ? 'Yes' : 'No'}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}

export default BehaviorInputs
