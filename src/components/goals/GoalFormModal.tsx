import React, { useEffect, useState } from 'react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import {
  ProfitGoal,
  GoalType,
  isoToday,
} from '../../store/useTradeStore'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

export interface GoalFormValue {
  title: string
  type: GoalType
  target: number
  startBalance: number
  startDate: string
  endDate: string | null
}

interface GoalFormModalProps {
  isOpen: boolean
  onClose: () => void
  onSubmit: (value: GoalFormValue) => void
  /** Present when editing; the form then pre-fills from the stored goal. */
  goal?: ProfitGoal | null
  currentBalance: number
  title?: string
  submitLabel?: string
}

/** Single write path for goals — the Dashboard panel and the Goals page both
 *  use this form, so a goal created in one place is identical to the other. */
const GoalFormModal: React.FC<GoalFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  goal = null,
  currentBalance,
  title,
  submitLabel,
}) => {
  const [goalTitle, setGoalTitle] = useState('')
  const [goalType, setGoalType] = useState<GoalType>('fiat')
  const [target, setTarget] = useState('')
  const [balanceMode, setBalanceMode] = useState<'current' | 'custom'>('current')
  const [customBalance, setCustomBalance] = useState('')
  const [startDate, setStartDate] = useState(isoToday())
  const [endDate, setEndDate] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isOpen) return
    setGoalTitle(goal?.title ?? '')
    setGoalType(goal?.type ?? 'fiat')
    setTarget(goal ? String(goal.target) : '')
    setBalanceMode(goal ? 'custom' : 'current')
    setCustomBalance(goal ? String(goal.startBalance) : '')
    setStartDate(goal?.startDate ?? isoToday())
    setEndDate(goal?.endDate ?? '')
    setError('')
  }, [isOpen, goal])

  const handleSubmit = () => {
    const trimmedTitle = goalTitle.trim()
    if (!trimmedTitle) {
      setError('Enter a goal title')
      return
    }
    const targetValue = parseFloat(target)
    if (!Number.isFinite(targetValue) || targetValue <= 0) {
      setError('Enter a target greater than 0')
      return
    }
    let startBalance = currentBalance
    if (balanceMode === 'custom') {
      const custom = parseFloat(customBalance)
      if (!Number.isFinite(custom)) {
        setError('Enter a valid starting balance')
        return
      }
      startBalance = custom
    }
    if (!startDate) {
      setError('Enter a start date')
      return
    }
    const trimmedEnd = endDate.trim()
    if (trimmedEnd && trimmedEnd < startDate) {
      setError('End date cannot be before the start date')
      return
    }
    onSubmit({
      title: trimmedTitle,
      type: goalType,
      target: targetValue,
      startBalance,
      startDate,
      endDate: trimmedEnd || null,
    })
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title ?? (goal ? 'Edit profit goal' : 'Set new profit goal')}
      size="md"
      footer={
        <>
          <Button variant="default" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={handleSubmit} className="min-w-28">
            {submitLabel ?? (goal ? 'Save changes' : 'Set new goal')}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Input
          label="Goal Title"
          type="text"
          placeholder="e.g. April profit target"
          value={goalTitle}
          onChange={e => {
            setGoalTitle(e.target.value)
            if (error) setError('')
          }}
        />

        <div>
          <p className="mb-1.5 text-sm font-medium text-gray-800">Goal Type</p>
          <div className="space-y-2" role="radiogroup" aria-label="Goal type">
            {(['fiat', 'percent'] as const).map(t => (
              <label key={t} className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
                <input
                  type="radio"
                  name="goal-type"
                  checked={goalType === t}
                  onChange={() => setGoalType(t)}
                  className="h-4 w-4 text-primary-600 focus:ring-primary-500"
                />
                {t === 'fiat' ? 'Fiat Amount' : 'Percentage'}
              </label>
            ))}
          </div>
        </div>

        <Input
          label={goalType === 'fiat' ? 'Target Amount ($)' : 'Target Percentage (%)'}
          type="number"
          min="0"
          step="any"
          placeholder={goalType === 'fiat' ? 'e.g. 50' : '15'}
          value={target}
          onChange={e => {
            setTarget(e.target.value)
            if (error) setError('')
          }}
          error={error}
        />

        <div>
          <p className="mb-1.5 text-sm font-medium text-gray-800">Starting Balance</p>
          <div className="space-y-2" role="radiogroup" aria-label="Starting balance">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
              <input
                type="radio"
                name="goal-balance"
                checked={balanceMode === 'current'}
                onChange={() => setBalanceMode('current')}
                className="h-4 w-4 text-primary-600 focus:ring-primary-500"
              />
              Current Balance ({money(currentBalance)})
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
              <input
                type="radio"
                name="goal-balance"
                checked={balanceMode === 'custom'}
                onChange={() => setBalanceMode('custom')}
                className="h-4 w-4 text-primary-600 focus:ring-primary-500"
              />
              Custom Starting Balance
            </label>
          </div>
        </div>

        {balanceMode === 'custom' && (
          <Input
            label="Custom Starting Balance ($)"
            type="number"
            step="any"
            placeholder="e.g. 100"
            value={customBalance}
            onChange={e => {
              setCustomBalance(e.target.value)
              if (error) setError('')
            }}
          />
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Start Date"
            type="date"
            value={startDate}
            onChange={e => {
              setStartDate(e.target.value)
              if (error) setError('')
            }}
          />
          <Input
            label="End Date (optional)"
            type="date"
            value={endDate}
            onChange={e => {
              setEndDate(e.target.value)
              if (error) setError('')
            }}
          />
        </div>
      </div>
    </Modal>
  )
}

export default GoalFormModal