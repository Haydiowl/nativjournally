import React, { useState, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, X, ImagePlus, Bookmark, BookmarkPlus, Trash2 } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useTradeStore } from '../../store/useTradeStore'
import { useToast } from '../ui/Toast'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Select from '../ui/Select'
import NotesEditor from '../addtrade/NotesEditor'
import TokenInput from '../addtrade/TokenInput'
import ConfidenceDots from '../addtrade/ConfidenceDots'
import BehaviorInputs from '../addtrade/BehaviorInputs'
import InstrumentPicker from './InstrumentPicker'
import { tags as knownTags, type Trade } from '../../data/trades'
import { defaultLogPortfolio, resolvePortfolioAccount } from '../../store/shellFilters'
import { COMMON_MISTAKES, type ExecutionCriterionId, type PlanFollowed } from '../../data/executionCriteria'
import { num } from '../addtrade/types'
import { cleanPrice, computeTradePnl } from '../../lib/pnl'

const inputClass =
  'w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500'

const sectionClass = 'rounded-xl border border-gray-200 bg-panel p-5 sm:p-6'
const sectionTitleClass = 'mb-4 text-sm font-bold uppercase tracking-wider text-gray-400'

const COMMON_BIAS = ['Bullish Structure', 'Bearish Structure', 'CHoCH', 'BOS', 'Range']
const COMMON_ENTRY = ['FVG Fill', 'Pullback', 'Breakout', 'Order Block', 'CHoCH Entry']
const TIMEFRAMES = ['M15', 'H1', 'H4', 'D1']

interface ShotItem {
  id: string
  name: string
  url: string
}

let shotId = 0

const ManualLogFlow: React.FC<{ embedded?: boolean; onExit?: () => void }> = ({ embedded, onExit }) => {
  const navigate = useNavigate()
  const { trades, addTrade, addNotification, settings, portfolios, shellFilters } = useApp()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)

  const [pair, setPair] = useState('')
  const [direction, setDirection] = useState<'buy' | 'sell'>('buy')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [time, setTime] = useState('12:00')
  const [entry, setEntry] = useState('')
  const [exit, setExit] = useState('')

  const [quantity, setQuantity] = useState('')
  const [stopLoss, setStopLoss] = useState('')
  const [takeProfit, setTakeProfit] = useState('')

  const [bias, setBias] = useState('')
  const [entrySituation, setEntrySituation] = useState('')
  const [strategy, setStrategy] = useState('')
  // Phase 3 — portfolio comes from the active shell context (a live registry
  // name), else the default-portfolio setting, else Default Portfolio. The
  // manual flow previously hardcoded Default Portfolio for every trade.
  const [portfolio, setPortfolio] = useState(() =>
    defaultLogPortfolio(portfolios, shellFilters.portfolio, settings.defaultPortfolio)
  )
  const [timeframe, setTimeframe] = useState('H1')
  const [confidence, setConfidence] = useState<[number, number] | null>(null)
  const [tags, setTags] = useState<string[]>([])
  const [mistakes, setMistakes] = useState<string[]>([])
  const [takeAgain, setTakeAgain] = useState<'yes' | 'no' | 'maybe' | ''>('')
  const [riskReward, setRiskReward] = useState('')
  // Phase 4 behavior context — all optional, never preset or auto-labelled.
  const [mood, setMood] = useState('')
  const [planFollowed, setPlanFollowed] = useState<PlanFollowed | ''>('')
  const [planChecks, setPlanChecks] = useState<Partial<Record<ExecutionCriterionId, boolean>>>({})

  const [notes, setNotes] = useState('')
  const [shots, setShots] = useState<ShotItem[]>([])

  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  // Synchronous double-submit guard: the `submitting` state above only takes
  // effect after a re-render, so two clicks in the same task would both pass
  // its check. The ref flips synchronously and blocks the second submit.
  const submittingRef = useRef(false)

  // Part 16: presets are owned by the central store so they persist across
  // screens and sessions without introducing a second state source.
  const presets = useTradeStore(st => st.presets)
  const savePreset = useTradeStore(st => st.savePreset)
  const deletePreset = useTradeStore(st => st.deletePreset)
  const [namingPreset, setNamingPreset] = useState(false)
  const [presetName, setPresetName] = useState('')

  /** Only the reusable setup fields — never the per-trade facts. */
  const currentPresetValues = (): Record<string, string> => ({
    strategy: strategy.trim(),
    timeframe,
    bias: bias.trim(),
    entrySituation: entrySituation.trim(),
    riskReward: riskReward.trim(),
    confidenceLevel: String(Math.round(((confidence?.[0] ?? 0) + (confidence?.[1] ?? 0)) / 2 / 10)),
    tags: tags.join(', '),
    mistakes: mistakes.join(', '),
    takeAgain,
  })

  const applyPreset = (values: Record<string, string>) => {
    if (values.strategy !== undefined) setStrategy(values.strategy)
    if (values.timeframe) setTimeframe(values.timeframe)
    if (values.bias !== undefined) setBias(values.bias)
    if (values.entrySituation !== undefined) setEntrySituation(values.entrySituation)
    if (values.riskReward !== undefined) setRiskReward(values.riskReward)
    if (values.confidenceLevel) {
      const n = Number(values.confidenceLevel)
      setConfidence(n > 0 ? [n * 10 - 10, n * 10] : null)
    }
    if (values.tags !== undefined) setTags(values.tags.split(',').map(s => s.trim()).filter(Boolean))
    if (values.mistakes !== undefined) setMistakes(values.mistakes.split(',').map(s => s.trim()).filter(Boolean))
    if (values.takeAgain !== undefined) setTakeAgain(values.takeAgain as 'yes' | 'no' | 'maybe' | '')
    clearError('strategy')
  }

  const commitPreset = () => {
    if (!presetName.trim()) { setNamingPreset(false); setPresetName(''); return }
    savePreset(presetName, currentPresetValues())
    setPresetName('')
    setNamingPreset(false)
    toast.addToast({ title: 'Preset saved', description: `“${presetName.trim()}” is available on every Manual Entry`, variant: 'success' })
  }

  const pairSuggestions = useMemo(() => Array.from(new Set(trades.map(t => t.symbol))).sort(), [trades])
  const strategySuggestions = useMemo(() => Array.from(new Set(trades.map(t => t.strategy))).sort(), [trades])
  const tagSuggestions = useMemo(
    () => Array.from(new Set([...knownTags, ...trades.flatMap(t => t.tags)])),
    [trades]
  )
  const mistakeSuggestions = useMemo(
    () => Array.from(new Set([...COMMON_MISTAKES, ...trades.flatMap(t => t.mistakes)])),
    [trades]
  )
  const biasSuggestions = useMemo(
    () => Array.from(new Set([...COMMON_BIAS, ...trades.map(t => t.biasSituation ?? '').filter(s => s !== '')])),
    [trades]
  )
  const entrySuggestions = useMemo(
    () => Array.from(new Set([...COMMON_ENTRY, ...trades.map(t => t.entrySituation ?? '').filter(s => s !== '')])),
    [trades]
  )

  const entryNum = num(entry)
  const exitNum = exit.trim() === '' ? null : num(exit)
  const qtyNum = num(quantity)
  const closed = exitNum !== null && exitNum > 0
  const diff = direction === 'buy' ? (exitNum ?? 0) - entryNum : entryNum - (exitNum ?? 0)
  // Preview uses the central P&L service so what the user sees before saving
  // matches what the store will persist (instrument-aware, fee-aware).
  const previewPnl = closed && entryNum > 0 && qtyNum > 0
    ? (() => {
        const r = computeTradePnl({
          symbol: pair.trim().toUpperCase(), side: direction, quantity: qtyNum,
          entryPrice: entryNum, exitPrice: exitNum as number, status: 'closed',
        })
        return r.supported && r.netPnl != null ? Math.round(r.netPnl * 100) / 100 : 0
      })()
    : 0
  const slNum = stopLoss.trim() === '' ? null : num(stopLoss)
  const risk = slNum !== null && entryNum > 0 ? Math.abs(entryNum - slNum) : null
  const previewRR = risk !== null && risk > 0 && closed ? diff / risk : null

  const clearError = (key: string) => setErrors(prev => (prev[key] ? { ...prev, [key]: '' } : prev))

  const handleFiles = (files: FileList | null) => {
    if (!files) return
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) {
        toast.addToast({ title: 'Skipped file', description: `'${file.name}' is not an image`, variant: 'warning' })
        continue
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.addToast({ title: 'Skipped file', description: `'${file.name}' exceeds 5 MB`, variant: 'warning' })
        continue
      }
      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          shotId += 1
          const url = reader.result
          const name = file.name
          const id = `shot-${shotId}`
          setShots(prev => [...prev, { id, name, url }])
        }
      }
      reader.readAsDataURL(file)
    }
    if (fileRef.current) fileRef.current.value = ''
  }

  const validate = (): boolean => {
    const errs: Record<string, string> = {}
    if (!pair.trim()) errs.pair = 'Pair is required'
    if (!(entryNum > 0)) errs.entry = 'Entry must be greater than 0'
    if (!(qtyNum > 0)) errs.quantity = 'Position size must be greater than 0'
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errs.date = 'Date is required'
    if (exit.trim() !== '' && !(exitNum !== null && exitNum >= 0)) errs.exit = 'Exit must be a valid number'
    if (stopLoss.trim() !== '' && !(slNum !== null && slNum > 0)) errs.stopLoss = 'Must be greater than 0'
    if (takeProfit.trim() !== '' && !(num(takeProfit) > 0)) errs.takeProfit = 'Must be greater than 0'
    if (!strategy.trim()) errs.strategy = 'Strategy is required'
    // The selection must resolve against the live registry — a portfolio
    // deleted mid-session must never silently become another portfolio.
    if (!resolvePortfolioAccount(portfolios, portfolio)) {
      errs.portfolio = 'Selected portfolio no longer exists — pick another portfolio.'
    }
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!validate() || submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    window.setTimeout(() => {
      submittingRef.current = false
      const isClosed = closed
      const pnl = isClosed ? previewPnl : 0
      const pnlPercent = isClosed && entryNum > 0 ? Math.round((diff / entryNum) * 10000) / 100 : 0
      const tpNum = takeProfit.trim() === '' ? null : num(takeProfit)
      // Resolved from the live registry at submit time, so a stale selection
      // can never be persisted (validation above already rejected it).
      const account = resolvePortfolioAccount(portfolios, portfolio)
      if (!account) return
      const payload: Omit<Trade, 'id'> = {
        date,
        symbol: pair.trim().toUpperCase(),
        side: direction,
        quantity: qtyNum,
        entryPrice: cleanPrice(entryNum),
        exitPrice: isClosed ? cleanPrice(exitNum as number) : 0,
        pnl,
        pnlPercent,
        strategy: strategy.trim(),
        notes,
        status: isClosed ? 'closed' : 'open',
        tags,
        mistakes,
        portfolio: account.name,
        portfolioId: account.id,
        source: 'manual',
        ...(slNum !== null && slNum > 0 ? { stopLoss: cleanPrice(slNum) } : {}),
        ...(tpNum !== null && tpNum > 0 ? { targets: [cleanPrice(tpNum)] } : {}),
        ...(confidence ? { confidence } : {}),
        ...(shots.length > 0 ? { images: shots.map(s => s.url) } : {}),
        ...(time ? { time } : {}),
        ...(bias.trim() ? { biasSituation: bias.trim() } : {}),
        ...(entrySituation.trim() ? { entrySituation: entrySituation.trim() } : {}),
        ...(timeframe ? { timeframe } : {}),
        ...(takeAgain ? { takeAgain } : {}),
        ...(num(riskReward) > 0 ? { riskReward: cleanPrice(num(riskReward)) } : {}),
        // Behavior context is per-trade state, not reusable setup — it is
        // saved with the trade and never with presets.
        ...(mood.trim() ? { mood: mood.trim() } : {}),
        ...(planFollowed ? { planFollowed } : {}),
        ...(Object.keys(planChecks).length > 0 ? { planChecks } : {}),
      }
      try {
        addTrade(payload)
      } catch {
        // Persistence failed: stay open and keep everything the user entered.
        setSubmitting(false)
        toast.addToast({
          title: 'Trade not saved',
          description: 'The trade could not be saved. Your entries are preserved — please try again.',
          variant: 'error',
        })
        return
      }
      if (settings.notifyTrades) {
        addNotification({
          title: 'Trade logged',
          description: `${payload.symbol} saved to your journal`,
          type: 'success',
          read: false,
          timestamp: new Date().toISOString(),
        })
      }
      toast.addToast({ title: 'Trade logged', description: `${payload.symbol} saved to your journal`, variant: 'success' })
      setSubmitting(false)
      // The trade is persisted: dismiss the hosting popup when embedded
      // (the Log Trade overlay passes onExit). The standalone Add Trade page
      // passes no onExit, so its navigation-only behavior is unchanged.
      if (onExit) onExit()
      navigate('/journal')
    }, 600)
  }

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

  const leave = () => {
    if (onExit) onExit()
    else navigate('/log-trade')
  }

  return (
    <div className="mx-auto max-w-3xl">
      {!embedded && (
        <>
          <button
            type="button"
            onClick={leave}
            className="mb-4 flex items-center gap-2 text-sm text-gray-600 transition-colors hover:text-gray-900"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Log Trade
          </button>
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-gray-900">Log Trade</h1>
            <p className="mt-1 text-sm text-gray-500">Manual entry — review, then save to your journal.</p>
          </div>
        </>
      )}

      {/* §8 — preset selector, top-left of Manual Entry. Apply only fills the
          form; it never submits a trade. */}
      {presets.length > 0 && (
        <section aria-label="Saved presets" className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-elevated px-3 py-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gray-500">
            <Bookmark className="h-3.5 w-3.5" aria-hidden="true" /> Presets
          </span>
            {presets.map(p => (
              <span key={p.id} className="inline-flex items-center overflow-hidden rounded-md border border-line">
                <button
                  type="button"
                  onClick={() => applyPreset(p.values)}
                  aria-label={`Apply preset ${p.name}`}
                  className="px-2.5 py-1 text-sm text-gray-700 transition-colors hover:bg-gray-200 hover:text-gray-900"
                >
                  {p.name}
                </button>
                <button
                  type="button"
                  onClick={() => deletePreset(p.id)}
                  aria-label={`Delete preset ${p.name}`}
                  className="border-l border-line px-1.5 py-1 text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
          ))}
        </section>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <section aria-label="Trade" className={sectionClass}>
          <h2 className={sectionTitleClass}>Trade</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <InstrumentPicker
                value={pair}
                journalSymbols={pairSuggestions}
                onChange={v => { setPair(v); clearError('pair') }}
                error={errors.pair}
              />
            </div>
            <div>
              <p className="mb-1.5 text-sm font-medium text-gray-700">Direction</p>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Direction">
                {(['buy', 'sell'] as const).map(d => (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={direction === d}
                    onClick={() => setDirection(d)}
                    className={[
                      'rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                      direction === d
                        ? d === 'buy'
                          ? 'border-green-600/50 bg-green-600/20 text-green-500'
                          : 'border-red-500/50 bg-red-500/15 text-red-500'
                        : 'border-line bg-elevated text-gray-600 hover:text-gray-900',
                    ].join(' ')}
                  >
                    {d === 'buy' ? 'Long' : 'Short'}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ml-date" className="mb-1.5 block text-sm font-medium text-gray-700">Date</label>
                <input id="ml-date" type="date" value={date} onChange={e => { setDate(e.target.value); clearError('date') }} className={inputClass} />
                {errors.date && <p className="mt-1 text-xs text-red-500">{errors.date}</p>}
              </div>
              <div>
                <label htmlFor="ml-time" className="mb-1.5 block text-sm font-medium text-gray-700">Time</label>
                <input id="ml-time" type="time" value={time} onChange={e => setTime(e.target.value)} className={inputClass} />
              </div>
            </div>
            <Input
              label="Entry"
              type="number" min="0" step="any" placeholder="0.00"
              value={entry} onChange={e => { setEntry(e.target.value); clearError('entry') }} error={errors.entry}
            />
            <Input
              label="Exit (optional)"
              type="number" min="0" step="any" placeholder="Leave empty for open"
              value={exit} onChange={e => { setExit(e.target.value); clearError('exit') }} error={errors.exit}
            />
            <div className="sm:col-span-2">
              <label htmlFor="ml-portfolio" className="mb-1.5 block text-sm font-medium text-gray-700">Portfolio</label>
              <Select
                id="ml-portfolio"
                value={portfolio}
                onChange={e => { setPortfolio(e.target.value); clearError('portfolio') }}
                options={portfolios.map(p => ({ value: p.name, label: p.name }))}
                error={errors.portfolio}
              />
            </div>
          </div>
        </section>

        <section aria-label="Risk" className={sectionClass}>
          <h2 className={sectionTitleClass}>Risk</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Position Size"
              type="number" min="0" step="any" placeholder="0"
              value={quantity} onChange={e => { setQuantity(e.target.value); clearError('quantity') }} error={errors.quantity}
            />
            <Input
              label="Stop Loss (optional)"
              type="number" min="0" step="any" placeholder="0.00"
              value={stopLoss} onChange={e => { setStopLoss(e.target.value); clearError('stopLoss') }} error={errors.stopLoss}
            />
            <Input
              label="Take Profit (optional)"
              type="number" min="0" step="any" placeholder="0.00"
              value={takeProfit} onChange={e => { setTakeProfit(e.target.value); clearError('takeProfit') }} error={errors.takeProfit}
            />
            <Input
              label="Planned R:R"
              type="number" min="0" step="any" placeholder="e.g. 2"
              value={riskReward} onChange={e => setRiskReward(e.target.value)}
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 rounded-lg bg-elevated px-4 py-3 text-sm">
            <p className="text-gray-500">
              P&L{' '}
              <span className={`ml-1 font-semibold ${previewPnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                {closed ? `${previewPnl >= 0 ? '+' : ''}$${previewPnl.toFixed(2)}` : '—'}
              </span>
            </p>
            <p className="text-gray-500">
              Risk/Reward{' '}
              <span className="ml-1 font-semibold text-gray-900">
                {previewRR !== null ? `${previewRR >= 0 ? '+' : ''}${previewRR.toFixed(2)}R` : '—'}
              </span>
            </p>
          </div>
        </section>

        <section aria-label="Setup" className={sectionClass}>
          <h2 className={sectionTitleClass}>Setup</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Input label="Bias Situation" placeholder="e.g. Bullish Structure" value={bias} onChange={e => setBias(e.target.value)} />
              <Suggest values={biasSuggestions} onPick={setBias} />
            </div>
            <div>
              <Input label="Entry Situation" placeholder="e.g. FVG Fill" value={entrySituation} onChange={e => setEntrySituation(e.target.value)} />
              <Suggest values={entrySuggestions} onPick={setEntrySituation} />
            </div>
            <div className="sm:col-span-2">
              <Input
                label="Strategy / Setup"
                placeholder="e.g. Momentum"
                value={strategy} onChange={e => { setStrategy(e.target.value); clearError('strategy') }} error={errors.strategy}
              />
              <Suggest values={strategySuggestions} onPick={v => { setStrategy(v); clearError('strategy') }} />
            </div>
            <div>
              <label htmlFor="ml-timeframe" className="mb-1.5 block text-sm font-medium text-gray-700">Timeframe</label>
              <Select id="ml-timeframe" value={timeframe} onChange={e => setTimeframe(e.target.value)} options={TIMEFRAMES.map(t => ({ value: t, label: t }))} />
            </div>
            <div>
              <p className="mb-1.5 text-sm font-medium text-gray-700">Take it again?</p>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Take it again">
                {(['yes', 'no', 'maybe'] as const).map(v => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={takeAgain === v}
                    onClick={() => setTakeAgain(takeAgain === v ? '' : v)}
                    className={[
                      'rounded-md border px-3 py-2 text-sm font-medium capitalize transition-colors',
                      takeAgain === v
                        ? 'border-primary-600/60 bg-primary-600/20 text-primary-300'
                        : 'border-line bg-elevated text-gray-600 hover:text-gray-900',
                    ].join(' ')}
                  >
                    {v === 'yes' ? 'Yes' : v === 'no' ? 'No' : 'Maybe'}
                  </button>
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <p className="mb-1.5 text-sm font-medium text-gray-700">Confidence</p>
              <ConfidenceDots value={confidence} onChange={setConfidence} />
            </div>
            <div>
              <TokenInput label="Tags" hint="" placeholder="Type to search tags..." values={tags} onChange={setTags} suggestions={tagSuggestions} lowercase />
            </div>
            <div>
              <TokenInput label="Mistakes" hint="" placeholder="Type to search mistakes..." values={mistakes} onChange={setMistakes} suggestions={mistakeSuggestions} />
            </div>
            <BehaviorInputs
              mood={mood}
              onMoodChange={setMood}
              planFollowed={planFollowed}
              onPlanFollowedChange={setPlanFollowed}
              planChecks={planChecks}
              onPlanChecksChange={setPlanChecks}
            />
          </div>
        </section>

        <section aria-label="Review" className={sectionClass}>
          <h2 className={sectionTitleClass}>Review</h2>
          <NotesEditor onChange={setNotes} resetKey={0} />
          <div className="mt-4">
            <p className="mb-1.5 text-sm font-medium text-gray-700">Screenshots</p>
            {shots.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {shots.map(s => (
                  <span key={s.id} className="relative overflow-hidden rounded-lg border border-line">
                    <img src={s.url} alt={s.name} className="h-16 w-24 object-cover" />
                    <button
                      type="button"
                      onClick={() => setShots(prev => prev.filter(x => x.id !== s.id))}
                      aria-label={`Remove ${s.name}`}
                      className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white hover:bg-black/80"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-md border border-line bg-elevated px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:text-gray-900"
            >
              <ImagePlus className="h-4 w-4" /> Add Image
            </button>
            <input ref={fileRef} type="file" accept="image/*" multiple aria-label="Add screenshots" className="hidden" onChange={e => handleFiles(e.target.files)} />
          </div>
          <div className="mt-4 rounded-lg bg-elevated px-4 py-3 text-sm text-gray-400">
            Review: {pair.trim() ? pair.trim().toUpperCase() : '—'} · {direction === 'buy' ? 'Long' : 'Short'} · {strategy.trim() || '—'}
            {closed && entryNum > 0 && qtyNum > 0 && (
              <> · <span className={previewPnl >= 0 ? 'text-green-600' : 'text-red-600'}>{previewPnl >= 0 ? '+' : ''}${previewPnl.toFixed(2)}</span></>
            )}
          </div>
          <div className="mt-4 border-t border-line pt-4">
            <p className="mb-3 text-xs text-gray-500">
              Saves your setup fields only (strategy, timeframe, setup, R:R, tags, mistakes,
              confidence). Applying a preset fills the form — it never saves a trade.
            </p>
            {namingPreset ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={presetName}
                  onChange={e => setPresetName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitPreset() } }}
                  placeholder="Preset name"
                  aria-label="Preset name"
                  autoFocus
                  className={inputClass + ' max-w-xs'}
                />
                <Button variant="primary" size="sm" onClick={commitPreset}>Save preset</Button>
                <Button variant="default" size="sm" onClick={() => { setNamingPreset(false); setPresetName('') }}>Cancel</Button>
              </div>
            ) : (
              <Button
                variant="default"
                size="sm"
                leftIcon={<BookmarkPlus className="h-4 w-4" />}
                onClick={() => setNamingPreset(true)}
              >
                Save as preset
              </Button>
            )}
          </div>

          <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="default" size="sm" onClick={leave}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={submitting} className="min-w-32">
              {submitting ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" /> Saving…
                </span>
              ) : (
                'Save Trade'
              )}
            </Button>
          </div>
        </section>
      </form>
    </div>
  )
}

export default ManualLogFlow
