import React, { useState, useEffect } from 'react'
import { Check } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import DarkSelect from '../ui/DarkSelect'
import {
  DEFAULT_STARTING_BALANCE,
  MAX_PORTFOLIO_BALANCE,
  normalizeStartingBalance,
  type PortfolioAccount,
} from '../../store/useTradeStore'
import type { CurrencyCode } from '../../lib/positionCalculator/types'
import { CURRENCIES, currencyLabel } from '../../data/currencies'
import { formatMoney } from '../../lib/positionCalculator/format'

export const PORTFOLIO_COLORS = [
  '#EF4444',
  '#EC4899',
  '#A855F7',
  '#8B5CF6',
  '#22D3EE',
  '#22C55E',
  '#84CC16',
  '#EAB308',
  '#F97316',
  '#3B82F6',
]

interface PortfolioFormModalProps {
  isOpen: boolean
  onClose: () => void
  /** When set, the modal edits this account; otherwise it creates one. */
  account?: PortfolioAccount | null
  existingNames: string[]
  onSubmit: (name: string, color: string, startingBalance: number, currency: CurrencyCode) => string | null
}

const PortfolioFormModal: React.FC<PortfolioFormModalProps> = ({
  isOpen,
  onClose,
  account,
  existingNames,
  onSubmit,
}) => {
  const isEdit = account != null
  const [name, setName] = useState('')
  const [color, setColor] = useState(PORTFOLIO_COLORS[9])
  const [balance, setBalance] = useState('')
  const [currency, setCurrency] = useState<CurrencyCode>('USD')
  const [error, setError] = useState('')

  useEffect(() => {
    if (isOpen) {
      setName(account?.name ?? '')
      setColor(account?.color ?? PORTFOLIO_COLORS[9])
      // Edit prefills the saved balance; create starts at the $100,000 default
      // (Correction Phase 4 §2), which the user can change before saving.
      setBalance(account ? String(account.startingBalance) : String(DEFAULT_STARTING_BALANCE))
      // Absent on older records, which read as USD — existing portfolios keep
      // working with no change until the user picks otherwise.
      setCurrency(account?.currency ?? 'USD')
      setError('')
    }
  }, [isOpen, account])

  const handleSubmit = () => {
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Portfolio name is required')
      return
    }
    const clash = existingNames.some(
      n => n.toLowerCase() === trimmed.toLowerCase() && n.toLowerCase() !== account?.name.toLowerCase()
    )
    if (clash) {
      setError('A portfolio with this name already exists')
      return
    }
    const parsedBalance = normalizeStartingBalance(balance)
    if (parsedBalance == null) {
      const raw = balance.trim()
      if (raw === '') {
        setError('Account balance is required')
      } else if (!Number.isFinite(Number(raw)) || Number(raw) <= 0) {
        setError('Enter a positive account balance')
      } else {
        setError(`Account balance must be at most $${MAX_PORTFOLIO_BALANCE.toLocaleString('en-US')}`)
      }
      return
    }
    const failure = onSubmit(trimmed, color, parsedBalance, currency)
    if (failure) {
      setError(failure)
      return
    }
    onClose()
  }

  const balancePreview = normalizeStartingBalance(balance)

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? 'Edit Portfolio' : 'New Portfolio'}
      description={
        isEdit
          ? 'Rename the portfolio, change its color, or update its account balance.'
          : 'Create a portfolio to group your trades.'
      }
      size="md"
      footer={
        <>
          <Button variant="default" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={handleSubmit} className="min-w-28">
            {isEdit ? 'Save' : 'Create'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Input
          label="Portfolio Name"
          placeholder="Portfolio Name"
          value={name}
          onChange={e => {
            setName(e.target.value)
            if (error) setError('')
          }}
          error={error}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              handleSubmit()
            }
          }}
        />
        <Input
          label={`Account Balance (${currency})`}
          type="number"
          min="0"
          step="any"
          placeholder={String(DEFAULT_STARTING_BALANCE)}
          value={balance}
          onChange={e => {
            setBalance(e.target.value)
            if (error) setError('')
          }}
          hint={
            balancePreview != null
              ? `Stored as ${formatMoney(balancePreview, currency)}`
              : 'Used as the starting balance for equity and return calculations.'
          }
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              handleSubmit()
            }
          }}
        />
        <div>
          <label htmlFor="portfolio-currency" className="mb-1.5 block text-sm font-medium text-gray-700">
            Currency
          </label>
          <DarkSelect
            value={currency}
            onChange={v => setCurrency(v as CurrencyCode)}
            aria-label="Portfolio currency"
            options={CURRENCIES.map(c => ({ value: c.code, label: currencyLabel(c.code) }))}
          />
          <p className="mt-1.5 text-xs text-gray-500">
            Display denomination for this portfolio. Stored amounts are never rewritten by this choice.
          </p>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-gray-800">Color</p>
          <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Portfolio color">
            {PORTFOLIO_COLORS.map(c => {
              const selected = color === c
              return (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`Color ${c}`}
                  onClick={() => setColor(c)}
                  className={[
                    'flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110',
                    selected ? 'ring-2 ring-gray-900 ring-offset-2 ring-offset-panel' : '',
                  ].join(' ')}
                  style={{ backgroundColor: c }}
                >
                  {selected && <Check className="h-4 w-4 text-white" />}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </Modal>
  )
}

export default PortfolioFormModal
