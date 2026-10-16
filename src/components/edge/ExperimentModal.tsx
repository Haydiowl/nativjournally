import React, { useRef, useState } from 'react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import DarkSelect from '../ui/DarkSelect'
import { useToast } from '../ui/Toast'
import {
  validateExperimentInput,
  type AdherenceSignal,
  type ExperimentInput,
} from '../../data/experiments'
import type { ExecutionCriterionId } from '../../data/executionCriteria'
import { EXECUTION_CRITERIA } from '../../data/executionCriteria'

export interface ExperimentPrefill {
  name?: string
  hypothesis?: string
  behaviorChange?: string
  baselineFrom?: string
  baselineTo?: string
  discoveryId?: string
}

interface ExperimentModalProps {
  isOpen: boolean
  onClose: () => void
  /** Changes every time the modal opens — see FormBody key below. */
  formKey: string
  prefill: ExperimentPrefill
  portfolioOptions: { value: string; label: string }[]
  /** Return error string to keep the modal open, null/undefined on success. */
  onCreate: (input: ExperimentInput) => string | null | undefined
}

const inputClass =
  'w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500'

type SignalKind = AdherenceSignal['kind']

const thirtyDaysAgo = (): string => new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
const yesterday = (): string => new Date(Date.now() - 86400000).toISOString().slice(0, 10)
const today = (): string => new Date().toISOString().slice(0, 10)

/**
 * Create-experiment form (My Edge, Phase 5). Nothing starts automatically:
 * submitting creates a PLANNED experiment the user then starts explicitly.
 */
const ExperimentModal: React.FC<ExperimentModalProps> = ({
  isOpen,
  onClose,
  formKey,
  prefill,
  portfolioOptions,
  onCreate,
}) => {
  // Keyed by formKey: every opening (manual or from a discovery) mounts a
  // fresh form, so a prefill can never leak into the next create.
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="New experiment"
      description="Define a measurable change first — starting happens separately, and only by you."
      size="lg"
    >
      <FormBody
        key={formKey}
        prefill={prefill}
        portfolioOptions={portfolioOptions}
        onCreate={onCreate}
        onClose={onClose}
      />
    </Modal>
  )
}

interface FormBodyProps {
  prefill: ExperimentPrefill
  portfolioOptions: { value: string; label: string }[]
  onCreate: (input: ExperimentInput) => string | null | undefined
  onClose: () => void
}

const FormBody: React.FC<FormBodyProps> = ({ prefill, portfolioOptions, onCreate, onClose }) => {
  const toast = useToast()
  const [name, setName] = useState(prefill.name ?? '')
  const [description, setDescription] = useState('')
  const [hypothesis, setHypothesis] = useState(prefill.hypothesis ?? '')
  const [behaviorChange, setBehaviorChange] = useState(prefill.behaviorChange ?? '')
  const [signalKind, setSignalKind] = useState<SignalKind>('plan-yes')
  const [mistakeLabel, setMistakeLabel] = useState('')
  const [criterion, setCriterion] = useState<ExecutionCriterionId>('entry-setup')
  const [baselineFrom, setBaselineFrom] = useState(prefill.baselineFrom ?? thirtyDaysAgo())
  const [baselineTo, setBaselineTo] = useState(prefill.baselineTo ?? yesterday())
  const [targetTrades, setTargetTrades] = useState('20')
  const [targetEndDate, setTargetEndDate] = useState('')
  const [startDate, setStartDate] = useState(today())
  const [endDate, setEndDate] = useState('')
  const [portfolio, setPortfolio] = useState('all')
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  // Double-click / double-Enter must never create two experiments.
  const savingRef = useRef(false)

  const buildSignal = (): AdherenceSignal => {
    if (signalKind === 'mistake-absent') {
      return mistakeLabel.trim() ? { kind: 'mistake-absent', mistake: mistakeLabel.trim() } : { kind: 'mistake-absent' }
    }
    if (signalKind === 'check') return { kind: 'check', criterion }
    return { kind: 'plan-yes' }
  }

  const create = (e?: React.FormEvent) => {
    e?.preventDefault()
    if (savingRef.current) return
    const targetN = targetTrades.trim() === '' ? null : Number(targetTrades)
    const input: ExperimentInput = {
      name: name.trim(),
      description: description.trim(),
      hypothesis: hypothesis.trim(),
      behaviorChange: behaviorChange.trim(),
      adherenceSignal: buildSignal(),
      baselineFrom,
      baselineTo,
      targetTrades: targetN,
      targetEndDate: targetEndDate || null,
      startDate,
      endDate: endDate || null,
      portfolio,
      ...(prefill.discoveryId ? { discoveryId: prefill.discoveryId } : {}),
    }
    const errs = validateExperimentInput(input)
    setErrors(errs)
    if (errs.length > 0) return
    savingRef.current = true
    setSaving(true)
    try {
      const problem = onCreate(input)
      if (problem) {
        setErrors([problem])
        savingRef.current = false
        setSaving(false)
        return
      }
      toast.addToast({ title: 'Experiment created', description: `“${input.name}” is planned — start it when ready.`, variant: 'success' })
      onClose()
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Could not create the experiment.'])
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <form onSubmit={create}>
      <div className="space-y-4">
        {errors.length > 0 && (
          <div role="alert" className="rounded-md border border-red-500/50 bg-red-500/10 px-3 py-2">
            {errors.map(err => (
              <p key={err} className="text-xs text-red-500">{err}</p>
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input label="Name" placeholder="e.g. Follow the plan for 20 trades" value={name} onChange={e => setName(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor={`exp-hypothesis`} className="mb-1.5 block text-sm font-medium text-gray-700">Hypothesis</label>
            <textarea
              id={`exp-hypothesis`}
              value={hypothesis}
              onChange={e => setHypothesis(e.target.value)}
              placeholder="What pattern did you see, and what change are you testing?"
              rows={2}
              className={`${inputClass} min-h-[4.5rem] resize-y`}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor={`exp-behavior`} className="mb-1.5 block text-sm font-medium text-gray-700">Behavior change</label>
            <textarea
              id={`exp-behavior`}
              value={behaviorChange}
              onChange={e => setBehaviorChange(e.target.value)}
              placeholder="The specific behavior you intend to change (editable suggestion from the discovery)."
              rows={2}
              className={`${inputClass} min-h-[4.5rem] resize-y`}
            />
          </div>
          <div>
            <label htmlFor={`exp-signal`} className="mb-1.5 block text-sm font-medium text-gray-700">Adherence signal</label>
            <DarkSelect
              value={signalKind}
              onChange={v => setSignalKind(v as SignalKind)}
              aria-label="Adherence signal"
              options={[
                { value: 'plan-yes', label: 'Plan marked “yes”' },
                { value: 'mistake-absent', label: 'Mistake tag absent' },
                { value: 'check', label: 'Checklist answer “yes”' },
              ]}
            />
          </div>
          <div>
            {signalKind === 'mistake-absent' && (
              <Input label="Mistake label (optional)" placeholder="e.g. FOMO — blank means any tag" value={mistakeLabel} onChange={e => setMistakeLabel(e.target.value)} />
            )}
            {signalKind === 'check' && (
              <>
                <label htmlFor={`exp-criterion`} className="mb-1.5 block text-sm font-medium text-gray-700">Criterion</label>
                <DarkSelect
                  value={criterion}
                  onChange={v => setCriterion(v as ExecutionCriterionId)}
                  aria-label="Checklist criterion"
                  options={EXECUTION_CRITERIA.map(c => ({ value: c.id, label: c.label }))}
                />
              </>
            )}
            {signalKind === 'plan-yes' && (
              <p className="rounded-md bg-elevated px-3 py-2 text-xs leading-relaxed text-gray-500">
                Adherent = plan answer “yes”. Unanswered stays unknown — never a failure.
              </p>
            )}
          </div>
          <div>
            <label htmlFor={`exp-base-from`} className="mb-1.5 block text-sm font-medium text-gray-700">Baseline from</label>
            <input id={`exp-base-from`} type="date" value={baselineFrom} onChange={e => setBaselineFrom(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor={`exp-base-to`} className="mb-1.5 block text-sm font-medium text-gray-700">Baseline to</label>
            <input id={`exp-base-to`} type="date" value={baselineTo} onChange={e => setBaselineTo(e.target.value)} className={inputClass} />
          </div>
          <div>
            <Input label="Target trades" type="number" min="1" step="1" placeholder="e.g. 20" value={targetTrades} onChange={e => setTargetTrades(e.target.value)} />
          </div>
          <div>
            <label htmlFor={`exp-target-end`} className="mb-1.5 block text-sm font-medium text-gray-700">Target end date (optional)</label>
            <input id={`exp-target-end`} type="date" value={targetEndDate} onChange={e => setTargetEndDate(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor={`exp-start`} className="mb-1.5 block text-sm font-medium text-gray-700">Start date</label>
            <input id={`exp-start`} type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor={`exp-end`} className="mb-1.5 block text-sm font-medium text-gray-700">End date (optional)</label>
            <input id={`exp-end`} type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className={inputClass} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor={`exp-portfolio`} className="mb-1.5 block text-sm font-medium text-gray-700">Portfolio scope</label>
            <DarkSelect
              value={portfolio}
              onChange={setPortfolio}
              aria-label="Experiment portfolio"
              options={portfolioOptions}
            />
            <p className="mt-1.5 text-xs text-gray-500">Portfolios are never mixed: pick one account or all.</p>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor={`exp-desc`} className="mb-1.5 block text-sm font-medium text-gray-700">Description (optional)</label>
            <textarea
              id={`exp-desc`}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Anything else the future reviewer should know."
              rows={2}
              className={`${inputClass} min-h-[4.5rem] resize-y`}
            />
          </div>
        </div>
        <p className="mt-4 text-xs text-gray-500">
          Creates a <b>planned</b> experiment with a frozen baseline. Overlapping baseline and experiment
          windows are flagged at review time — they compare illustratively, not evaluatively.
        </p>
        {/* Native submit row inside the form (the Modal footer stays empty —
            footer buttons cannot submit this form without fragile form= wiring). */}
        <div className="mt-4 flex items-center justify-end gap-3">
          <Button variant="ghost" type="button" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={saving}>
            {saving ? 'Creating…' : 'Create experiment'}
          </Button>
        </div>
      </div>
    </form>
  )
}

export default ExperimentModal
