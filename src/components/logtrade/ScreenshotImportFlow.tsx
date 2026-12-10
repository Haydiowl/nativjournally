import React, { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, UploadCloud, ImagePlus, Loader2, CheckCircle2, Check, AlertTriangle, X } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useToast } from '../ui/Toast'
import { useTradeStore } from '../../store/useTradeStore'
import { nextTradeId } from '../../store/useTradeStore'
import DarkSelect from '../ui/DarkSelect'
import PageHeader from '../PageHeader'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Select from '../ui/Select'
import {
  getExtractionService,
  validateImageFile,
  detectionToTrade,
  STAGE_LABELS,
  type DetectedTrade,
  type ExtractionStage,
  type DetectedOutcome,
  meaningfulPriceLiterals,
} from '../../lib/screenshotImport'
import { validateExtraction } from '../../lib/extractionValidation.js'
import { defaultLogPortfolio, resolvePortfolioAccount } from '../../store/shellFilters'
import InstrumentPicker from './InstrumentPicker'
import { putTradeImageFile } from '../../lib/tradeImages'

type Step = 'upload' | 'analyzing' | 'failed' | 'review' | 'success'

const inputClass =
  'w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500'

const TIMEFRAMES = ['M15', 'H1', 'H4', 'D1']

interface Draft {
  pair: string
  direction: 'buy' | 'sell' | null
  entry: string
  stopLoss: string
  takeProfit: string
  exitPrice: string
  timeframe: string
  outcome: DetectedOutcome
  notes: string
  date: string
  quantity: string
  /** Read-only context shown to the user while they verify the extraction. */
  currentPrice: string
  riskReward: string
  riskAmount: string
  rewardAmount: string
  orderType: string
  /** Digits the model actually read, when they carry more information than the
   *  parsed number (e.g. the image showed "1.16580"). Shown, never applied. */
  literals: Record<string, string>
}

/** Shows the exact digits the model read, without ever changing the value. */
const ReadAs = ({ literal }: { literal?: string }): React.ReactElement | null => {
  if (!literal) return null
  return (
    <p className="mt-1 text-xs text-gray-500">
      Read from the screenshot as <span className="font-mono text-gray-700">{literal}</span> — confirm the
      digits, especially any trailing zero.
    </p>
  )
}

/** Marks fields the model could not read, so the review step never hides
 *  uncertainty behind a plausible-looking default. */
const Unread = ({ field, blank }: { field: boolean; blank: boolean }): React.ReactElement | null => {
  if (!field) return null
  return (
    <p className="mt-1 text-xs text-yellow-600">
      {blank ? 'Not visible in the screenshot — enter it to continue.' : 'Read from the screenshot — please confirm.'}
    </p>
  )
}

const ScreenshotImportFlow: React.FC<{ embedded?: boolean; onExit?: () => void }> = ({ embedded, onExit }) => {
  const navigate = useNavigate()
  const toast = useToast()
  const { portfolios, addTrade, trades, shellFilters, settings } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)
  const cancelled = useRef(false)
  const exportedRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  const busyRef = useRef(false)
  const [saving, setSaving] = useState(false)

  const [step, setStep] = useState<Step>('upload')
  const [dragOver, setDragOver] = useState(false)
  const [fileError, setFileError] = useState('')
  const [analysisError, setAnalysisError] = useState('')
  const [fileName, setFileName] = useState('')
  const [stage, setStage] = useState<ExtractionStage>('uploading')
  const [imageUrl, setImageUrl] = useState('')
  const [fileObj, setFileObj] = useState<File | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [warnings, setWarnings] = useState<string[]>([])
  /** Fields the model returned as null — surfaced as "needs your input". */
  const [unread, setUnread] = useState<Record<string, boolean>>({})
  // Phase 3 — initialize from the active shell context, not a hardcoded name.
  const [portfolio, setPortfolio] = useState(() =>
    defaultLogPortfolio(portfolios, shellFilters.portfolio, settings.defaultPortfolio)
  )

  useEffect(() => () => {
    cancelled.current = true
    // Only revoke drafts that were never saved — a confirmed trade owns its
    // image URL for the rest of the session (Trade Details renders it).
    if (imageUrl && !exportedRef.current) URL.revokeObjectURL(imageUrl)
  }, [imageUrl])

  const cancelToMethods = () => {
    cancelled.current = true
    if (onExit) onExit()
    else navigate('/log-trade')
  }

  /** Extraction failed: send the user somewhere they can still enter the trade
   *  by hand instead of leaving them with a dead end. */
  const goManualEntry = () => {
    cancelled.current = true
    navigate('/log-trade')
  }

  const startAnalysis = (file: File) => {
    // Guard: exactly one extraction at a time — rapid re-uploads while busy
    // are ignored instead of spawning parallel upstream requests.
    if (busyRef.current) return
    const problem = validateImageFile(file)
    if (problem) {
      setFileError(problem)
      return
    }
    busyRef.current = true
    const controller = new AbortController()
    abortRef.current = controller
    setFileError('')
    setFileName(file.name)
    setFileObj(file)
    setStep('analyzing')
    setStage('uploading')
    setAnalysisError('')
    cancelled.current = false
    const finish = () => {
      busyRef.current = false
      if (abortRef.current === controller) abortRef.current = null
    }
    void getExtractionService().analyze(file, s => {
      if (!cancelled.current) setStage(s)
    }, { signal: controller.signal }).then((detected: DetectedTrade | null) => {
      finish()
      if (cancelled.current) return
      if (!detected) {
        setStep('failed')
        return
      }
      setImageUrl(detected.imageUrl)
      setDraft({
        pair: detected.pair ?? '',
        direction: detected.direction,
        entry: detected.entry !== null ? String(detected.entry) : '',
        stopLoss: detected.stopLoss !== null ? String(detected.stopLoss) : '',
        takeProfit: detected.takeProfit !== null ? String(detected.takeProfit) : '',
        exitPrice: detected.exitPrice !== null ? String(detected.exitPrice) : '',
        timeframe: detected.timeframe ?? '',
        outcome: detected.outcome,
        notes: detected.notes,
        date: detected.tradeDate ?? new Date().toISOString().slice(0, 10),
        // Never invent a position size: an unread lot size stays empty and the
        // user must supply it before confirming.
        quantity: detected.positionSize !== null && detected.positionSize > 0 ? String(detected.positionSize) : '',
        currentPrice: detected.currentPrice !== null ? String(detected.currentPrice) : '',
        riskReward: detected.riskReward !== null ? String(detected.riskReward) : '',
        riskAmount: detected.riskAmount !== null ? String(detected.riskAmount) : '',
        rewardAmount: detected.rewardAmount !== null ? String(detected.rewardAmount) : '',
        orderType: detected.orderType ?? '',
        literals: meaningfulPriceLiterals(
          { entry: detected.entry, stopLoss: detected.stopLoss, takeProfit: detected.takeProfit },
          detected.priceLiterals
        ),
      })
      setUnread({
        pair: detected.pair === null,
        direction: detected.direction === null,
        entry: detected.entry === null,
        stopLoss: detected.stopLoss === null,
        takeProfit: detected.takeProfit === null,
        timeframe: detected.timeframe === null,
        quantity: detected.positionSize === null || detected.positionSize <= 0,
      })
      setErrors({})
      setWarnings(detected.warnings.map(w => w.message))
      setStep('review')
    }).catch((e: unknown) => {
      finish()
      // Intentional cancellation is silent — back to a clean idle state,
      // never a scary provider error.
      if (cancelled.current) {
        setStep('upload')
        if (fileRef.current) fileRef.current.value = ''
        return
      }
      if (e instanceof DOMException && e.name === 'AbortError') {
        setStep('upload')
        if (fileRef.current) fileRef.current.value = ''
        return
      }
      setAnalysisError(e instanceof Error ? e.message : 'Analysis failed.')
      setStep('failed')
    })
  }

  /** Abort the in-flight request and return to idle — no error is shown. */
  const cancelAnalysis = () => {
    cancelled.current = true
    abortRef.current?.abort()
    busyRef.current = false
    abortRef.current = null
    setStep('upload')
    if (fileRef.current) fileRef.current.value = ''
  }

  const handleFiles = (files: FileList | null) => {
    if (files && files.length > 0) startAnalysis(files[0])
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft(d => (d ? { ...d, [key]: value } : d))
    if (errors[key]) setErrors(prev => ({ ...prev, [key]: '' }))
  }

  const num = (v: string): number => {
    const n = parseFloat(v)
    return Number.isFinite(n) ? n : NaN
  }

  const handleConfirm = async () => {
    if (!draft || saving) return
    const errs: Record<string, string> = {}
    if (!draft.pair.trim()) errs.pair = 'Pair is required'
    if (!draft.direction) errs.direction = 'Select long or short'
    if (!(num(draft.entry) > 0)) errs.entry = 'Entry must be greater than 0'
    if (!(num(draft.quantity) > 0)) errs.quantity = 'Quantity must be greater than 0'
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) errs.date = 'Date is required'
    if (draft.stopLoss && !(num(draft.stopLoss) > 0)) errs.stopLoss = 'Must be greater than 0'
    if (draft.takeProfit && !(num(draft.takeProfit) > 0)) errs.takeProfit = 'Must be greater than 0'
    if (draft.outcome !== 'open' && !(num(draft.exitPrice) > 0)) {
      errs.exitPrice = 'Exit price is required for a closed outcome'
    }
    // Entry/SL/TP must agree with the direction — a user correction always
    // wins, but an inconsistent combination can never be confirmed.
    const entry = num(draft.entry)
    const sl = draft.stopLoss ? num(draft.stopLoss) : null
    const tp = draft.takeProfit ? num(draft.takeProfit) : null
    if (draft.direction === 'buy') {
      if (sl !== null && !(sl < entry)) errs.stopLoss = 'Long: stop loss must be below entry'
      if (tp !== null && !(tp > entry)) errs.takeProfit = 'Long: take profit must be above entry'
    }
    if (draft.direction === 'sell') {
      if (sl !== null && !(sl > entry)) errs.stopLoss = 'Short: stop loss must be above entry'
      if (tp !== null && !(tp < entry)) errs.takeProfit = 'Short: take profit must be below entry'
    }
    setErrors(errs)
    if (Object.keys(errs).length > 0) return
    // The form selection must resolve against the live registry.
    const account = resolvePortfolioAccount(portfolios, portfolio)
    if (!account) {
      setErrors({ ...errs, portfolio: 'Selected portfolio no longer exists — pick another portfolio.' })
      toast.addToast({
        title: 'Export blocked',
        description: 'The selected portfolio no longer exists. Pick another portfolio and try again.',
        variant: 'error',
      })
      return
    }

    setSaving(true)
    try {
      const tradeId = nextTradeId()
      let durableImage: { id: string; name: string; mime: string; size: number } | null = null
      if (fileObj) {
        durableImage = await putTradeImageFile(fileObj, tradeId)
      } else if (imageUrl) {
        try {
          const blob = await (await fetch(imageUrl)).blob()
          const file = new File([blob], fileName || 'screenshot.png', { type: blob.type || 'image/png' })
          durableImage = await putTradeImageFile(file, tradeId)
        } catch {
          // If the original screenshot cannot be durably saved, do not create a trade with a false-success image state.
          throw new Error('Image save failed')
        }
      }
      exportedRef.current = true
      const trade = detectionToTrade(
        {
          pair: draft.pair.trim().toUpperCase(),
          direction: draft.direction,
          entry: num(draft.entry),
          stopLoss: draft.stopLoss ? num(draft.stopLoss) : null,
          takeProfit: draft.takeProfit ? num(draft.takeProfit) : null,
          exitPrice: draft.outcome === 'open' ? null : num(draft.exitPrice),
          timeframe: draft.timeframe,
          outcome: draft.outcome,
          notes: draft.notes.trim(),
          imageUrl,
          date: draft.date,
          // FX lot sizes are fractional (0.25 / 0.5 / 1.5). Rounding here
          // silently turned 0.5 lots into 1 and corrupted every downstream
          // P&L and risk figure, so the user's value is preserved as typed.
          quantity: num(draft.quantity),
        },
        portfolio,
        fileName || 'screenshot',
        account.id
      )
      addTrade({
        ...trade,
        id: tradeId,
        images: durableImage ? [durableImage] : undefined,
      })
      toast.addToast({
        title: 'Trade created',
        description: `${draft.pair.trim().toUpperCase()} saved from screenshot`,
        variant: 'success',
      })
      setStep('success')
    } catch {
      toast.addToast({
        title: 'Image save failed',
        description: 'The screenshot could not be saved durably. Trade was not created.',
        variant: 'error',
      })
    } finally {
      setSaving(false)
    }
  }

  const reset = () => {
    // Object URL cleanup happens in the unmount/change effect below —
    // revoking here would break the still-mounted preview image.
    exportedRef.current = false
    setImageUrl('')
    setFileObj(null)
    setDraft(null)
    setFileName('')
    setFileError('')
    setAnalysisError('')
    setErrors({})
    setWarnings([])
    setStep('upload')
    if (fileRef.current) fileRef.current.value = ''
  }

  const stageIndex = STAGE_LABELS.findIndex(s => s.stage === stage)

  return (
    <div>
      {!embedded && (
        <>
          <button
            type="button"
            onClick={cancelToMethods}
            className="mb-4 flex items-center gap-2 text-sm text-gray-600 transition-colors hover:text-gray-900"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Log Trade
          </button>
          <PageHeader title="Chart Screenshot Import" subtitle="Upload a chart screenshot and review what was detected." />
        </>
      )}

      {step === 'upload' && (
        <div className="max-w-2xl">
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload chart screenshot"
            onClick={() => fileRef.current?.click()}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                fileRef.current?.click()
              }
            }}
            onDragOver={e => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={e => {
              e.preventDefault()
              setDragOver(false)
              handleFiles(e.dataTransfer.files)
            }}
            className={[
              'flex cursor-pointer flex-col items-center rounded-lg border border-dashed px-6 py-14 text-center transition-colors',
              dragOver ? 'border-primary-600 bg-primary-600/10' : 'border-gray-600 bg-panel hover:border-gray-400',
            ].join(' ')}
          >
            <ImagePlus className="h-10 w-10 text-primary-400" />
            <p className="mt-3 text-base font-semibold text-gray-900">Upload Screenshot</p>
            <p className="mt-1 text-sm text-gray-500">Drop image here or choose file</p>
            <span className="mt-4 inline-flex h-10 items-center rounded-lg bg-elevated px-5 text-sm font-semibold text-gray-700">
              Choose File
            </span>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              aria-label="Choose screenshot file"
              className="hidden"
              onChange={e => handleFiles(e.target.files)}
            />
          </div>
          {fileError && (
            <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-red-500">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {fileError}
              <button type="button" onClick={() => setFileError('')} className="ml-auto underline">
                Retry
              </button>
            </p>
          )}
          <p className="mt-2 text-xs text-gray-500">PNG, JPG, WEBP or GIF · Max 5 MB</p>
        </div>
      )}

      {step === 'analyzing' && (
        <div className="max-w-2xl rounded-xl border border-gray-200 bg-panel p-6 sm:p-8">
          <p className="truncate text-sm text-gray-500">{fileName}</p>
          <ol className="mt-4 space-y-3">
            {STAGE_LABELS.map((s, i) => {
              const done = i < stageIndex || stage === 'ready'
              const active = i === stageIndex && stage !== 'ready'
              return (
                <li key={s.stage} className="flex items-center gap-3" aria-current={active ? 'step' : undefined}>
                  <span
                    className={[
                      'flex h-7 w-7 items-center justify-center rounded-full',
                      done ? 'bg-green-500/15 text-green-500' : active ? 'bg-primary-600/15 text-primary-400' : 'bg-elevated text-gray-600',
                    ].join(' ')}
                  >
                    {done ? <Check className="h-4 w-4" /> : active ? <Loader2 className="h-4 w-4 animate-spin" /> : <span className="text-xs">{i + 1}</span>}
                  </span>
                  <span className={`text-sm font-medium ${done || active ? 'text-gray-900' : 'text-gray-600'}`}>
                    {s.label}{active ? '…' : ''}
                  </span>
                </li>
              )
            })}
          </ol>
          <div className="mt-6 flex justify-end">
            <Button variant="default" size="sm" onClick={cancelAnalysis}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {step === 'failed' && (
        <div className="max-w-2xl rounded-xl border border-red-500/40 bg-panel p-6 text-center sm:p-8">
          <X className="mx-auto h-8 w-8 text-red-500" />
          <p className="mt-3 text-base font-semibold text-gray-900">Could not detect a trade</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-gray-500">
            {analysisError ||
              `No chart pattern was recognized in ${fileName || 'this image'}. Try a larger, clearer screenshot and retry.`}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button variant="default" size="sm" onClick={cancelToMethods}>
              Cancel
            </Button>
            <Button variant="default" size="sm" onClick={goManualEntry}>
              Enter manually
            </Button>
            <Button variant="primary" size="sm" onClick={reset}>
              Retry
            </Button>
          </div>
        </div>
      )}

      {step === 'review' && draft && (
        <div className="max-w-4xl">
          {warnings.length > 0 && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-yellow-600/40 bg-yellow-500/10 p-4"
            >
              <p className="flex items-center gap-2 text-sm font-semibold text-yellow-600">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                Review required — {warnings.length} warning{warnings.length === 1 ? '' : 's'} from extraction
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-yellow-600">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-panel">
            {imageUrl ? (
              <img src={imageUrl} alt="Uploaded chart screenshot" className="max-h-[480px] w-full object-contain bg-elevated" />
            ) : (
              <div className="flex h-48 items-center justify-center text-sm text-gray-500">No preview</div>
            )}
            <p className="border-t border-gray-100 px-4 py-2 text-xs text-gray-500">
              AI-extracted draft — verify every field before confirming.
            </p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-panel p-5">
            <h2 className="text-lg font-semibold text-gray-900">Detected Trade</h2>
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <InstrumentPicker
                  value={draft.pair}
                  onChange={v => set('pair', v)}
                  journalSymbols={trades.map(t => t.symbol)}
                  error={errors.pair}
                />
                <div>
                  <p className="mb-1.5 text-sm font-medium text-gray-700">Direction</p>
                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Direction">
                    {(['buy', 'sell'] as const).map(d => (
                      <button
                        key={d}
                        type="button"
                        role="radio"
                        aria-checked={draft.direction === d}
                        onClick={() => set('direction', d)}
                        className={[
                          'rounded-md border px-3 py-2 text-sm font-medium capitalize transition-colors',
                          draft.direction === d
                            ? d === 'buy'
                              ? 'border-green-600/50 bg-green-600/20 text-green-500'
                              : 'border-red-500/50 bg-red-500/15 text-red-500'
                            : 'border-line bg-elevated text-gray-600 hover:text-gray-900',
                        ].join(' ')}
                      >
                        {d === 'buy' ? 'Long' : 'Short'}
                      </button>
                    ))}
                    {errors.direction && (
                      <p role="alert" className="mt-1.5 text-xs text-red-500">{errors.direction}</p>
                    )}
                  </div>
                  <Unread field={!!unread.direction} blank={!draft.direction} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Input
                    label="Entry"
                    type="number"
                    min="0"
                    step="any"
                    value={draft.entry}
                    onChange={e => set('entry', e.target.value)}
                    error={errors.entry}
                  />
                  <Unread field={!!unread.entry} blank={!draft.entry} />
                  <ReadAs literal={draft.literals.entry} />
                </div>
                <div>
                  <label htmlFor="det-outcome" className="mb-1.5 block text-sm font-medium text-gray-700">
                    Outcome
                  </label>
                  <Select
                    id="det-outcome"
                    value={draft.outcome}
                    onChange={e => set('outcome', e.target.value as Draft['outcome'])}
                    options={[
                      { value: 'open', label: 'Open' },
                      { value: 'win', label: 'Win' },
                      { value: 'loss', label: 'Loss' },
                    ]}
                  />
                </div>
              </div>
              {(draft.currentPrice || draft.riskReward || draft.riskAmount || draft.rewardAmount || draft.orderType) && (
                <div className="rounded-lg border border-gray-200 bg-elevated p-3">
                  <p className="text-xs font-medium text-gray-700">Also read from the screenshot</p>
                  <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-500 sm:grid-cols-3">
                    {draft.currentPrice && (
                      <div className="flex justify-between gap-2 sm:block">
                        <dt>Current price</dt>
                        <dd className="font-medium text-gray-700 sm:mt-0.5">{draft.currentPrice}</dd>
                      </div>
                    )}
                    {draft.riskReward && (
                      <div className="flex justify-between gap-2 sm:block">
                        <dt>R:R</dt>
                        <dd className="font-medium text-gray-700 sm:mt-0.5">{draft.riskReward}</dd>
                      </div>
                    )}
                    {draft.riskAmount && (
                      <div className="flex justify-between gap-2 sm:block">
                        <dt>Risk</dt>
                        <dd className="font-medium text-gray-700 sm:mt-0.5">{draft.riskAmount}</dd>
                      </div>
                    )}
                    {draft.rewardAmount && (
                      <div className="flex justify-between gap-2 sm:block">
                        <dt>Reward</dt>
                        <dd className="font-medium text-gray-700 sm:mt-0.5">{draft.rewardAmount}</dd>
                      </div>
                    )}
                    {draft.orderType && (
                      <div className="flex justify-between gap-2 sm:block">
                        <dt>Order type</dt>
                        <dd className="font-medium text-gray-700 sm:mt-0.5">{draft.orderType}</dd>
                      </div>
                    )}
                  </dl>
                </div>
              )}
              {draft.outcome !== 'open' && (
                <Input
                  label="Exit Price"
                  type="number"
                  min="0"
                  step="any"
                  value={draft.exitPrice}
                  onChange={e => set('exitPrice', e.target.value)}
                  error={errors.exitPrice}
                />
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Input
                    label="Stop Loss"
                    type="number"
                    min="0"
                    step="any"
                    value={draft.stopLoss}
                    placeholder="Optional"
                    onChange={e => set('stopLoss', e.target.value)}
                    error={errors.stopLoss}
                  />
                  <Unread field={!!unread.stopLoss} blank={!draft.stopLoss} />
                  <ReadAs literal={draft.literals.stopLoss} />
                </div>
                <div>
                  <Input
                    label="Take Profit"
                    type="number"
                    min="0"
                    step="any"
                    value={draft.takeProfit}
                    placeholder="Optional"
                    onChange={e => set('takeProfit', e.target.value)}
                    error={errors.takeProfit}
                  />
                  <Unread field={!!unread.takeProfit} blank={!draft.takeProfit} />
                  <ReadAs literal={draft.literals.takeProfit} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="det-timeframe" className="mb-1.5 block text-sm font-medium text-gray-700">
                    Timeframe
                  </label>
                  <Select
                    id="det-timeframe"
                    value={draft.timeframe}
                    onChange={e => set('timeframe', e.target.value)}
                    options={TIMEFRAMES.map(t => ({ value: t, label: t }))}
                  />
                  <Unread field={!!unread.timeframe} blank={!draft.timeframe} />
                </div>
                <Input
                  label="Date"
                  type="date"
                  value={draft.date}
                  onChange={e => set('date', e.target.value)}
                  error={errors.date}
                />
                <div>
                  <Input
                    label="Quantity"
                    type="number"
                    min="0"
                    step="any"
                    value={draft.quantity}
                    onChange={e => set('quantity', e.target.value)}
                    error={errors.quantity}
                  />
                  <Unread field={!!unread.quantity} blank={!draft.quantity} />
                </div>
              </div>
              <div>
                <label htmlFor="det-notes" className="mb-1.5 block text-sm font-medium text-gray-700">
                  Notes
                </label>
                <textarea
                  id="det-notes"
                  rows={3}
                  value={draft.notes}
                  onChange={e => set('notes', e.target.value)}
                  className="w-full resize-y rounded-lg border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                />
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="det-portfolio" className="text-xs text-gray-500">
                  Portfolio
                </label>
                <DarkSelect
                  id="det-portfolio"
                  aria-label="Portfolio"
                  value={portfolio}
                  onChange={setPortfolio}
                  options={portfolios.map(p => ({ value: p.name, label: p.name }))}
                />
              </div>
              <div className="flex justify-between border-t border-gray-100 pt-4">
                <Button variant="default" size="sm" onClick={reset}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" onClick={handleConfirm} className="min-w-32" disabled={saving}>
                  {saving ? 'Saving...' : 'Confirm Trade'}
                </Button>
              </div>
            </div>
          </div>
        </div>
        </div>
      )}

      {step === 'success' && (
        <div className="max-w-2xl rounded-xl border border-gray-200 bg-panel p-6 text-center sm:p-8">
          <CheckCircle2 className="mx-auto h-10 w-10 text-green-500" />
          <p className="mt-3 text-lg font-semibold text-gray-900">Trade created</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-gray-500">
            Saved to your journal from {fileName || 'screenshot'}.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Button variant="default" size="sm" onClick={reset}>
              Import another
            </Button>
            <Button variant="primary" size="sm" onClick={() => navigate('/journal')}>
              View in Journal
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export default ScreenshotImportFlow
