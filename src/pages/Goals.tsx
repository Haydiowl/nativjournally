import React, { useMemo, useState } from 'react'
import { Target, Pencil, Trash2, CheckCircle2, RotateCcw, CalendarDays } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'
import Card from '../components/ui/Card'
import EmptyState from '../components/ui/EmptyState'
import Modal from '../components/ui/Modal'
import GoalFormModal, { GoalFormValue } from '../components/goals/GoalFormModal'
import {
  useTradeStore,
  ProfitGoal,
  GoalStatus,
  goalTargetAmount,
  goalTargetLabel,
  goalProgress,
  selectActiveGoal,
} from '../store/useTradeStore'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

const formatDate = (iso: string | null): string => {
  if (!iso) return '—'
  const d = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

const statusVariant: Record<GoalStatus, 'primary' | 'success' | 'default'> = {
  active: 'primary',
  completed: 'success',
  archived: 'default',
}

const statusLabel: Record<GoalStatus, string> = {
  active: 'Active',
  completed: 'Completed',
  archived: 'Archived',
}

const Goals: React.FC = () => {
  const trades = useTradeStore(s => s.trades)
  const portfolios = useTradeStore(s => s.portfolios)
  const goals = useTradeStore(s => s.goals)
  const addGoal = useTradeStore(s => s.addGoal)
  const updateGoal = useTradeStore(s => s.updateGoal)
  const deleteGoal = useTradeStore(s => s.deleteGoal)
  const setGoalStatus = useTradeStore(s => s.setGoalStatus)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ProfitGoal | null>(null)
  const [pendingDelete, setPendingDelete] = useState<ProfitGoal | null>(null)

  const accountStart = useMemo(
    () => portfolios.reduce((s, p) => s + p.startingBalance, 0),
    [portfolios]
  )
  const accountPnl = useMemo(() => trades.reduce((s, t) => s + t.pnl, 0), [trades])
  const currentBalance = accountStart + accountPnl
  const activeGoal = selectActiveGoal(goals)

  // Active first, then most recently created.
  const ordered = useMemo(
    () =>
      [...goals].sort((a, b) => {
        if (a.status === 'active' && b.status !== 'active') return -1
        if (b.status === 'active' && a.status !== 'active') return 1
        return b.createdAt.localeCompare(a.createdAt)
      }),
    [goals]
  )

  const handleSubmit = (value: GoalFormValue) => {
    if (editing) {
      updateGoal(editing.id, value)
    } else {
      addGoal(value)
    }
    setFormOpen(false)
    setEditing(null)
  }

  const openCreate = () => {
    setEditing(null)
    setFormOpen(true)
  }

  const openEdit = (goal: ProfitGoal) => {
    setEditing(goal)
    setFormOpen(true)
  }

  const confirmDelete = () => {
    if (pendingDelete) deleteGoal(pendingDelete.id)
    setPendingDelete(null)
  }

  return (
    <>
      <PageHeader
        title="Goals"
        subtitle={
          activeGoal
            ? `Active goal: ${activeGoal.title}`
            : 'Set a profit target and track it here and on your dashboard.'
        }
        actions={
          <Button variant="primary" onClick={openCreate} leftIcon={<Target className="h-4 w-4" />}>
            New goal
          </Button>
        }
      />

      {ordered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Target className="h-8 w-8" />}
            title="No goals yet"
            description="Create a profit goal to track your target, progress and results here and on your dashboard."
            action={{ label: 'Create your first goal', onClick: openCreate }}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-2 xl:grid-cols-3">
          {ordered.map(goal => {
            const progress = goalProgress(goal, accountPnl)
            const targetAmount = goalTargetAmount(goal)
            const remaining = targetAmount - accountPnl
            const percent = progress * 100
            return (
              <Card
                key={goal.id}
                className={[
                  'flex flex-col',
                  goal.status === 'active' ? 'border-primary-600/60' : '',
                ].join(' ')}
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-gray-900">{goal.title}</h2>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {goal.type === 'fiat' ? 'Fixed amount' : 'Percentage of start balance'}
                    </p>
                  </div>
                  <Badge variant={statusVariant[goal.status]} size="xs">
                    {statusLabel[goal.status]}
                  </Badge>
                </div>

                <p className="text-lg font-bold text-gray-900">
                  {money(accountPnl, true)} <span className="text-gray-500">/ {goalTargetLabel(goal)}</span>
                </p>
                <p className="mt-0.5 text-sm text-gray-500">
                  {percent.toFixed(1)}% reached
                  {remaining > 0 ? <> · {money(remaining)} remaining</> : <> · Goal achieved</>}
                </p>

                <div
                  className="mt-3 h-2.5 overflow-hidden rounded-full bg-elevated"
                  role="progressbar"
                  aria-label={`${goal.title} progress`}
                  aria-valuenow={Math.round(percent)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full bg-primary-600 transition-all"
                    style={{ width: `${percent}%` }}
                  />
                </div>

                <dl className="mt-4 mb-4 space-y-1.5 text-xs text-gray-500">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5" />
                      Period
                    </dt>
                    <dd className="text-right text-gray-700">
                      {formatDate(goal.startDate)} – {formatDate(goal.endDate)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt>Target amount</dt>
                    <dd className="text-right text-gray-700">{money(targetAmount)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt>Starting balance</dt>
                    <dd className="text-right text-gray-700">{money(goal.startBalance)}</dd>
                  </div>
                </dl>

                <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-gray-200 pt-3">
                  <Button variant="default" size="sm" onClick={() => openEdit(goal)} leftIcon={<Pencil className="h-3.5 w-3.5" />}>
                    Edit
                  </Button>
                  {goal.status === 'completed' ? (
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => setGoalStatus(goal.id, 'active')}
                      leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                    >
                      Reopen
                    </Button>
                  ) : (
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => setGoalStatus(goal.id, 'completed')}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                    >
                      Complete
                    </Button>
                  )}
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() => setPendingDelete(goal)}
                    leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                    aria-label={`Delete ${goal.title}`}
                    className="ml-auto text-red-400 hover:text-red-300"
                  >
                    Delete
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <GoalFormModal
        isOpen={formOpen}
        onClose={() => {
          setFormOpen(false)
          setEditing(null)
        }}
        onSubmit={handleSubmit}
        goal={editing}
        currentBalance={currentBalance}
      />

      <Modal
        isOpen={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title="Delete goal"
        size="sm"
        footer={
          <>
            <Button variant="default" size="sm" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDelete} className="min-w-24">
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-gray-700">
          Delete <span className="font-semibold">{pendingDelete?.title}</span>? This removes the goal from
          both the Goals page and your dashboard.
        </p>
      </Modal>
    </>
  )
}

export default Goals