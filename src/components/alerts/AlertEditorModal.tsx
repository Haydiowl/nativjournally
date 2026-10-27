import React, { useMemo, useState } from 'react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import SearchableSelect from '../calculator/SearchableSelect'
import InfoHint from '../ui/InfoHint'
import type { AlertTrigger, PriceAlert } from '../../store/useTradeStore'
import { INSTRUMENT_OPTIONS, extraSymbolOptions } from '../../data/alertInstruments'
import { indicativePrice } from '../../lib/priceSource'
import type { Trade } from '../../data/trades'

interface AlertEditorModalProps {
  isOpen: boolean
  onClose: () => void
  /** Present when editing an existing alert. */
  alert?: PriceAlert | null
  onSubmit: (values: { pair: string; trigger: AlertTrigger; price: number; notes: string }) => void
  trades: Trade[]
}

/**
 * Add / Edit alert, presented in the shared `Modal` — the same dialog the Log
 * Trade overlay and every other flow uses (§1).
 *
 * The Pair field reuses `SearchableSelect`, the same searchable listbox the
 * Position Calculator uses, so it is keyboard accessible and styled by the
 * shared dark dropdown. Options come from the existing instrument registries,
 * not a hand-written subset (§4).
 */
const AlertEditorModal: React.FC<AlertEditorModalProps> = ({
  isOpen, onClose, alert, onSubmit, trades,
}) => {
  const [pair, setPair] = useState('')
  const [trigger, setTrigger] = useState<AlertTrigger>('above')
  const [price, setPrice] = useState('')
  const [notes, setNotes] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [seededFor, setSeededFor] = useState<string | null>(null)

  // Re-seed when the dialog opens for a different alert (or for "new").
  const seedKey = alert?.id ?? 'new'
  if (isOpen && seededFor !== seedKey) {
    setSeededFor(seedKey)
    setPair(alert?.pair ?? '')
    setTrigger(alert?.trigger ?? 'above')
    setPrice(alert ? String(alert.price) : '')
    setNotes(alert?.notes ?? '')
    setErrors({})
  }

  const options = useMemo(
    () => [...INSTRUMENT_OPTIONS, ...extraSymbolOptions(trades.map(t => t.symbol))],
    [trades],
  )

  const hint = pair ? indicativePrice(pair) : undefined

  const submit = () => {
    const errs: Record<string, string> = {}
    if (!pair.trim()) errs.pair = 'Choose the instrument to watch.'
    const value = Number.parseFloat(price)
    if (!Number.isFinite(value) || value <= 0) errs.price = 'Enter a price greater than 0.'
    setErrors(errs)
    if (Object.keys(errs).length > 0) return
    onSubmit({ pair: pair.trim().toUpperCase(), trigger, price: value, notes: notes.trim() })
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={alert ? 'Edit alert' : 'Add alert'}
      description={
        alert
          ? 'Change the level, direction or note for this alert.'
          : 'Get notified when a price crosses the level you set.'
      }
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit}>{alert ? 'Save changes' : 'Create alert'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <SearchableSelect
            id="alert-pair"
            label="Pair / Instrument"
            value={pair}
            onChange={v => { setPair(v); setErrors(p => ({ ...p, pair: '' })) }}
            options={options}
            placeholder="Search EURUSD, XAUUSD, ES…"
            describedByText={
              hint
                ? `Reference midpoint ${hint} — a starting point only, not a live quote.`
                : undefined
            }
          />
          {errors.pair && <p className="mt-1 text-xs text-red-500">{errors.pair}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-gray-700">
              Condition
              <InfoHint content="An alert fires when the observed price actually crosses your level in the direction you choose — not merely while it sits beyond it." />
            </span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Alert condition">
              {(['above', 'below'] as const).map(c => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={trigger === c}
                  onClick={() => setTrigger(c)}
                  className={[
                    'rounded-md border px-3 py-2 text-sm font-medium capitalize transition-colors',
                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                    trigger === c
                      ? 'border-primary-600/60 bg-primary-600/20 text-gray-900'
                      : 'border-line bg-elevated text-gray-400 hover:text-gray-900',
                  ].join(' ')}
                >
                  {c === 'above' ? 'Crosses above' : 'Crosses below'}
                </button>
              ))}
            </div>
          </div>

          <Input
            label="Target price"
            type="number"
            min={0}
            step="any"
            placeholder="1.1003"
            value={price}
            onChange={e => { setPrice(e.target.value); setErrors(p => ({ ...p, price: '' })) }}
            error={errors.price}
          />
        </div>

        <div>
          <label htmlFor="alert-note" className="mb-1.5 block text-sm font-medium text-gray-700">
            Note <span className="font-normal text-gray-500">(Optional)</span>
          </label>
          <textarea
            id="alert-note"
            rows={3}
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Why this level matters…"
            className="w-full resize-y rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>
      </div>
    </Modal>
  )
}

export default AlertEditorModal