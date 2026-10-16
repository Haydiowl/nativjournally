import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useToast } from '../ui/Toast'
import Button from '../ui/Button'
import SectionCard, { GOAL_CARD_HEIGHT } from './SectionCard'
import InfoHint from '../ui/InfoHint'
import GoalFormModal, { GoalFormValue } from '../goals/GoalFormModal'
import {
  goalTargetAmount,
  goalTargetLabel,
  goalProgress,
  selectActiveGoal,
} from '../../store/useTradeStore'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

const ProfitGoalPanel: React.FC<{ currentPnl: number; currentBalance: number }> = ({
  currentPnl,
  currentBalance,
}) => {
  const { goals, addGoal, updateGoal } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  // The dashboard shows the active goal — the same record the Goals page lists.
  const activeGoal = selectActiveGoal(goals)

  const targetAmount = activeGoal ? goalTargetAmount(activeGoal) : 0
  const progress = activeGoal ? goalProgress(activeGoal, currentPnl) * 100 : 0
  const remaining = targetAmount - currentPnl

  const openModal = () => setOpen(true)

  const handleSubmit = (value: GoalFormValue) => {
    if (activeGoal) {
      updateGoal(activeGoal.id, value)
      toast.addToast({ title: 'Profit goal updated', description: value.title, variant: 'success' })
    } else {
      addGoal(value)
      toast.addToast({
        title: 'Profit goal set',
        description: `${value.title} — now tracking on the dashboard and in Goals`,
        variant: 'success',
      })
    }
    setOpen(false)
  }

  return (
    <>
      <SectionCard
        labelledBy="Profit goal"
        /* Phase 2 §4 — shares one definite height with Key Reminders, so both
           bottom edges line up and neither card can stretch the grid row. */
        className={GOAL_CARD_HEIGHT}
        title="Profit Goal"
        subtitle="Track your progress toward your current trading target."
        info={
          <InfoHint content="Compares your cumulative profit against your active goal amount and shows how much is still needed." />
        }
        action={
          <Button variant="default" size="sm" onClick={openModal}>
            {activeGoal ? 'Edit goal' : 'Set new goal'}
          </Button>
        }
      >
        {activeGoal ? (
          <>
            <p className="truncate text-sm font-medium text-gray-500">{activeGoal.title}</p>
            <p className="mt-0.5 text-lg font-bold text-gray-900">
              {money(currentPnl, true)} / {goalTargetLabel(activeGoal)}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              {progress.toFixed(1)}% reached
              {remaining > 0 && (
                <> · {money(remaining)} remaining</>
              )}
              {remaining <= 0 && <> · Goal achieved</>}
            </p>
            {/* §8 — the progress visualisation takes the card's leftover height
                (min 56px) instead of a thin strip, while the card itself stays
                at the shared fixed height. */}
            <div className="mt-3 flex min-h-[56px] flex-1 overflow-hidden rounded-md bg-elevated">
              <div
                className="h-full rounded-md bg-primary-600 transition-all"
                style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
              />
            </div>
            <div className="mt-2 flex justify-between text-xs text-gray-500">
              {['0%', '25%', '50%', '75%', '100%'].map(t => (
                <span key={t}>{t}</span>
              ))}
            </div>
            <button
              onClick={() => navigate('/goals')}
              className="mt-3 shrink-0 text-xs font-medium text-primary-400 hover:text-primary-500"
            >
              View all goals
            </button>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center py-4 text-center">
            <p className="text-sm text-gray-500">
              No profit goal yet. Set one to track your progress.
            </p>
            <button
              onClick={() => navigate('/goals')}
              className="mt-2 text-xs font-medium text-primary-400 hover:text-primary-500"
            >
              Go to Goals
            </button>
          </div>
        )}
      </SectionCard>

      <GoalFormModal
        isOpen={open}
        onClose={() => setOpen(false)}
        onSubmit={handleSubmit}
        goal={activeGoal}
        currentBalance={currentBalance}
        title={activeGoal ? 'Edit profit goal' : 'Set new profit goal'}
        submitLabel={activeGoal ? 'Save changes' : 'Set new goal'}
      />
    </>
  )
}

export default ProfitGoalPanel