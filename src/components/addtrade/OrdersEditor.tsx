import React, { useEffect, useMemo, useRef, useState } from 'react'
import { X, ImagePlus, Bookmark, BookmarkPlus, Trash2, ChevronDown, ImageOff } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useTradeStore } from '../../store/useTradeStore'
import { useToast } from '../ui/Toast'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Select from '../ui/Select'
import NotesEditor from './NotesEditor'
import TokenInput from './TokenInput'
import ConfidenceDots from './ConfidenceDots'
import BehaviorInputs from './BehaviorInputs'
import OrdersTab from './OrdersTab'
import InstrumentPicker from '../logtrade/InstrumentPicker'
import { tags as knownTags } from '../../data/trades'
import { COMMON_MISTAKES, type ExecutionCriterionId, type PlanFollowed } from '../../data/executionCriteria'
import { tradePortfolio } from '../../store/shellFilters'
import { OrderRow, ImageItem, num } from './types'
import { computeTradePnl } from '../../lib/pnl'
import { getTradeImageDataUrl, isTradeImageRef, putTradeImageFile } from '../../lib/tradeImages'

const inputClass =
  'w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500'

const sectionClass = 'rounded-xl border border-gray-200 bg-panel p-5 sm:p-6'
const sectionTitleClass = 'text-sm font-bold uppercase tracking-wider text-gray-400'
const headingDivider = <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />

const COMMON_BIAS = ['Bullish Structure', 'Bearish Structure', 'CHoCH', 'BOS', 'Range']
const COMMON_ENTRY = ['FVG Fill', 'Pullback', 'Breakout', 'Order Block', 'CHoCH Entry']
const TIMEFRAMES = ['M15', 'H1', 'H4', 'D1']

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

interface OrdersEditorProps {
  /** Trade section */
  symbol: string
  onSymbolChange: (v: string) => void
  symbolError?: string
  portfolio: string
  onPortfolioChange: (v: string) => void
  side: 'buy' | 'sell'
  onSideChange: (v: 'buy' | 'sell') => void
  fee: string
  onFeeChange: (v: string) => void
  /** Order rows — the single source for Entry/Exit/Position Size/Stop Loss/Take Profit. */
  entries: OrderRow[]
  onEntriesChange: (rows: OrderRow[]) => void
  targets: OrderRow[]
  onTargetsChange: (rows: OrderRow[]) => void
  stopLoss: OrderRow
  onStopLossChange: (row: OrderRow) => void
  closes: OrderRow[]
  onClosesChange: (rows: OrderRow[]) => void
  collapsed: Record<string, boolean>
  onToggleCollapse: (key: string) => void
  riskReward: string
  onRiskRewardChange: (v: string) => void
  errors: Record<string, string>
  onClearError: (key: string) => void
  /** Setup */
  strategy: string
  onStrategyChange: (v: string) => void
  bias: string
  onBiasChange: (v: string) => void
  entrySituation: string
  onEntrySituationChange: (v: string) => void
  timeframe: string
  onTimeframeChange: (v: string) => void
  takeAgain: 'yes' | 'no' | 'maybe' | ''
  onTakeAgainChange: (v: 'yes' | 'no' | 'maybe' | '') => void
  confidence: [number, number] | null
  onConfidenceChange: (v: [number, number] | null) => void
  tags: string[]
  onTagsChange: (v: string[]) => void
  mistakes: string[]
  onMistakesChange: (v: string[]) => void
  /** Phase 4 behavior context (optional, per-trade — never presets). */
  mood: string
  onMoodChange: (v: string) => void
  planFollowed: PlanFollowed | ''
  onPlanFollowedChange: (v: PlanFollowed | '') => void
  planChecks: Partial<Record<ExecutionCriterionId, boolean>>
  onPlanChecksChange: (v: Partial<Record<ExecutionCriterionId, boolean>>) => void
  /** Review */
  notes: string
  onNotesChange: (v: string) => void
  resetKey: number
  images: ImageItem[]
  onImagesChange: (v: ImageItem[]) => void
  tradeId?: string
}

const TradeEditorImageThumb: React.FC<{ img: ImageItem }> = ({ img }) => {
  const [src, setSrc] = useState(img.url)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let cancelled = false
    if (img.url) { setSrc(img.url); setMissing(false); return () => { cancelled = true } }
    if (img.id) {
      void getTradeImageDataUrl(img.id).then((dataUrl) => {
        if (cancelled) return
        if (dataUrl) { setSrc(dataUrl); setMissing(false) }
        else setMissing(true)
      }).catch(() => { if (!cancelled) setMissing(true) })
    } else if (img.isLegacy) {
      setMissing(true)
    }
    return () => { cancelled = true }
  }, [img.id, img.url, img.isLegacy])
  if (missing || !src) {
    return (
      <div className="flex h-16 w-24 items-center justify-center bg-elevated text-gray-500">
        <ImageOff className="h-4 w-4" />
      </div>
    )
  }
  return <img src={src} alt={img.name} className="h-16 w-24 object-cover" />
}

/**
 * Phase 2 — the full Orders tab of the Edit Trade modal.
 *
 * Mirrors the Log Trade form field-for-field (Trade, Risk, Setup, Review) while
 * keeping the existing multi-order rows (Entries / Targets / Stoploss / Manual
 * closes) as an extra "Multiple orders" section. The primary inputs and the
 * first row of each section read and write the SAME state, so there is one
 * source of truth and nothing can drift.
 */
const OrdersEditor: React.FC<OrdersEditorProps> = ({
  symbol, onSymbolChange, symbolError,
  portfolio, onPortfolioChange,
  side, onSideChange,
  fee, onFeeChange,
  entries, onEntriesChange,
  targets, onTargetsChange,
  stopLoss, onStopLossChange,
  closes, onClosesChange,
  collapsed, onToggleCollapse,
  riskReward, onRiskRewardChange,
  errors, onClearError,
  strategy, onStrategyChange,
  bias, onBiasChange,
  entrySituation, onEntrySituationChange,
  timeframe, onTimeframeChange,
  takeAgain, onTakeAgainChange,
  confidence, onConfidenceChange,
  tags, onTagsChange,
  mistakes, onMistakesChange,
  mood, onMoodChange,
  planFollowed, onPlanFollowedChange,
  planChecks, onPlanChecksChange,
  notes, onNotesChange, resetKey,
  images, onImagesChange,
  tradeId,
}) => {
  const { trades, portfolios } = useApp()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [portfolioOpen, setPortfolioOpen] = useState(false)
  const portfolioRef = useRef<HTMLDivElement>(null)

  // Part 16: presets are owned by the central store — same as Log Trade.
  const presets = useTradeStore(st => st.presets)
  const savePreset = useTradeStore(st => st.savePreset)
  const deletePreset = useTradeStore(st => st.deletePreset)
  const [namingPreset, setNamingPreset] = useState(false)
  const [presetName, setPresetName] = useState('')

  const symbolSuggestions = useMemo(() => {
    const fromTrades = Array.from(new Set(trades.map(t => t.symbol)))
    const common = ['AAPL', 'TSLA', 'MSFT', 'NVDA', 'AMZN', 'META', 'GOOGL', 'AMD', 'SPY', 'QQQ', 'NFLX', 'COIN', 'JPM']
    return Array.from(new Set([...fromTrades, ...common]))
  }, [trades])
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

  const portfolioNames = useMemo(() => {
    const names = new Set<string>(portfolios.map(p => p.name))
    for (const t of trades) names.add(tradePortfolio(t))
    return Array.from(names).sort((a, b) =>
      a === 'Default Portfolio' ? -1 : b === 'Default Portfolio' ? 1 : a.localeCompare(b)
    )
  }, [portfolios, trades])
  const portfolioColor = (name: string): string =>
    portfolios.find(p => p.name === name)?.color ?? '#3B82F6'

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (portfolioRef.current && !portfolioRef.current.contains(e.target as Node)) setPortfolioOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Primary inputs read row 0 of the matching sections (one source of truth).
  const first = entries[0]
  const entryValue = first?.price ?? ''
  const quantityValue = first?.amount ?? ''
  const exitValue = closes[0]?.price ?? ''
  const stopLossValue = stopLoss.price
  const takeProfitValue = targets[0]?.price ?? ''
  const dateValue = first?.at ? first.at.slice(0, 10) : ''
  const timeValue = first?.at ? first.at.slice(11, 16) : ''

  const patchFirstEntryPrice = (v: string) => {
    if (!first) return
    onEntriesChange(entries.map((r, i) => (i === 0 ? { ...r, price: v } : r)))
  }
  const patchFirstEntryAmount = (v: string) => {
    if (!first) return
    onEntriesChange(entries.map((r, i) => (i === 0 ? { ...r, amount: v } : r)))
  }
  const patchFirstClosePrice = (v: string) => {
    if (closes.length === 0) {
      onClosesChange([{ id: Math.random().toString(36).slice(2, 9), price: v, amount: '', live: false }])
      return
    }
    onClosesChange(closes.map((r, i) => (i === 0 ? { ...r, price: v } : r)))
  }
  const patchFirstTargetPrice = (v: string) => {
    if (targets.length === 0) {
      onTargetsChange([{ id: Math.random().toString(36).slice(2, 9), price: v, amount: '', live: false }])
      return
    }
    onTargetsChange(targets.map((r, i) => (i === 0 ? { ...r, price: v } : r)))
  }

  const pickDate = (v: string) => {
    if (!first) return
    const time = timeValue || '12:00'
    onEntriesChange(entries.map((r, i) => (i === 0 ? { ...r, at: v ? `${v}T${time}:00` : undefined, live: true } : r)))
    onClearError('date')
  }
  const pickTime = (v: string) => {
    if (!first) return
    const date = dateValue || new Date().toISOString().slice(0, 10)
    const time = v || '12:00'
    onEntriesChange(entries.map((r, i) => (i === 0 ? { ...r, at: `${date}T${time}:00`, live: true } : r)))
  }

  // Preview mirrors Log Trade: central P&L service so the strip matches what
  // the store persists after save.
  const validEntries = entries
    .map(r => ({ price: num(r.price), amount: num(r.amount) }))
    .filter(r => r.price > 0 && r.amount > 0)
  const qtyNum = validEntries.reduce((s, r) => s + r.amount, 0)
  const entryNum = qtyNum > 0 ? validEntries.reduce((s, r) => s + r.price * r.amount, 0) / qtyNum : 0
  const exitRaw = (closes[0]?.price ?? '').trim()
  const exitNum = exitRaw === '' ? null : num(exitRaw)
  const closed = exitNum !== null && exitNum > 0 && entryNum > 0 && qtyNum > 0
  const diff = side === 'buy' ? (exitNum ?? 0) - entryNum : entryNum - (exitNum ?? 0)
  const previewPnl = closed
    ? (() => {
        const r = computeTradePnl({
          symbol: symbol.trim().toUpperCase(), side, quantity: qtyNum,
          entryPrice: entryNum, exitPrice: exitNum as number, status: 'closed',
        })
        return r.supported && r.netPnl != null ? Math.round(r.netPnl * 100) / 100 : 0
      })()
    : 0
  const slRaw = stopLoss.price.trim()
  const slNum = slRaw === '' ? null : num(slRaw)
  const risk = slNum !== null && slNum !== 0 && entryNum > 0 ? Math.abs(entryNum - slNum) : null
  const previewRR = risk !== null && risk > 0 && closed ? diff / risk : null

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
    if (values.strategy !== undefined) onStrategyChange(values.strategy)
    if (values.timeframe) onTimeframeChange(values.timeframe)
    if (values.bias !== undefined) onBiasChange(values.bias)
    if (values.entrySituation !== undefined) onEntrySituationChange(values.entrySituation)
    if (values.riskReward !== undefined) onRiskRewardChange(values.riskReward)
    if (values.confidenceLevel) {
      const n = Number(values.confidenceLevel)
      onConfidenceChange(n > 0 ? [n * 10 - 10, n * 10] : null)
    }
    if (values.tags !== undefined) onTagsChange(values.tags.split(',').map(s => s.trim()).filter(Boolean))
    if (values.mistakes !== undefined) onMistakesChange(values.mistakes.split(',').map(s => s.trim()).filter(Boolean))
    if (values.takeAgain !== undefined) onTakeAgainChange(values.takeAgain as 'yes' | 'no' | 'maybe' | '')
    onClearError('strategy')
  }

  const commitPreset = () => {
    if (!presetName.trim()) {
      setNamingPreset(false)
      setPresetName('')
      return
    }
    savePreset(presetName, currentPresetValues())
    const saved = presetName.trim()
    setPresetName('')
    setNamingPreset(false)
    toast.addToast({ title: 'Preset saved', description: `“${saved}” is available on every Manual Entry`, variant: 'success' })
  }

  const handleFiles = async (files: FileList | null) => {
    if (!files) return
    const next = [...images]
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) {
        toast.addToast({ title: 'Skipped file', description: `'${file.name}' is not an image`, variant: 'warning' })
        continue
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.addToast({ title: 'Skipped file', description: `'${file.name}' exceeds 5 MB`, variant: 'warning' })
        continue
      }
      try {
        const ref = await putTradeImageFile(file, tradeId ?? 'pending')
        const dataUrl = await getTradeImageDataUrl(ref.id)
        next.push({ name: ref.name, url: dataUrl || '', id: ref.id, mime: ref.mime, size: ref.size })
      } catch {
        toast.addToast({ title: 'Image save failed', description: `'${file.name}' could not be saved. Please try again.`, variant: 'error' })
      }
    }
    if (next.length !== images.length) onImagesChange(next)
    if (fileRef.current) fileRef.current.value = ''
  }

  const timeframeOptions = useMemo(() => {
    const list = TIMEFRAMES.includes(timeframe) ? TIMEFRAMES : [...TIMEFRAMES, timeframe]
    return list.map(t => ({ value: t, label: t }))
  }, [timeframe])

  return (
    <div className="space-y-4">
      {/* §8 — preset selector. Apply only fills the form; it never submits. */}
      {presets.length > 0 && (
        <section aria-label="Saved presets" className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-elevated px-3 py-2">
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

      <section aria-label="Trade" className={sectionClass}>
        <h2 className={sectionTitleClass}>Trade</h2>
        {headingDivider}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <InstrumentPicker
              value={symbol}
              onChange={v => {
                onSymbolChange(v)
                onClearError('symbol')
              }}
              journalSymbols={symbolSuggestions}
              error={symbolError}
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
                  aria-checked={side === d}
                  onClick={() => onSideChange(d)}
                  className={[
                    'rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                    side === d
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
              <label htmlFor="tf-date" className="mb-1.5 block text-sm font-medium text-gray-700">Date</label>
              <input id="tf-date" type="date" value={dateValue} onChange={e => pickDate(e.target.value)} className={inputClass} />
              {errors.date && <p className="mt-1 text-xs text-red-500">{errors.date}</p>}
            </div>
            <div>
              <label htmlFor="tf-time" className="mb-1.5 block text-sm font-medium text-gray-700">Time</label>
              <input id="tf-time" type="time" value={timeValue} onChange={e => pickTime(e.target.value)} className={inputClass} />
            </div>
          </div>
          <Input
            label="Entry"
            type="number" min="0" step="any" placeholder="0.00"
            value={entryValue}
            onChange={e => { patchFirstEntryPrice(e.target.value); onClearError('entry'); onClearError('entryPrice') }}
            error={errors.entry}
          />
          <Input
            label="Exit (optional)"
            type="number" min="0" step="any" placeholder="Leave empty for open"
            value={exitValue}
            onChange={e => { patchFirstClosePrice(e.target.value); onClearError('exit') }}
            error={errors.exit}
          />
          <div ref={portfolioRef} className="relative">
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Portfolio</label>
            <button
              type="button"
              onClick={() => setPortfolioOpen(o => !o)}
              aria-haspopup="listbox"
              aria-expanded={portfolioOpen}
              className="flex w-full items-center justify-between rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              <span className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: portfolioColor(portfolio) }} />
                {portfolio}
              </span>
              <ChevronDown className={`h-4 w-4 text-gray-500 transition-transform ${portfolioOpen ? 'rotate-180' : ''}`} />
            </button>
            {portfolioOpen && (
              <div role="listbox" className="absolute left-0 right-0 z-20 mt-1 overflow-hidden rounded-lg border border-line bg-elevated shadow-lg">
                {portfolioNames.map(p => (
                  <button
                    key={p}
                    type="button"
                    role="option"
                    aria-selected={p === portfolio}
                    onClick={() => {
                      onPortfolioChange(p)
                      setPortfolioOpen(false)
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-900 hover:bg-gray-100 hover:text-primary-400"
                  >
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: portfolioColor(p) }} />
                    {p}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Input
            label="Fee"
            placeholder="Optional"
            inputMode="decimal"
            value={fee}
            onChange={e => onFeeChange(e.target.value)}
            aria-label="Fee"
          />
        </div>
      </section>

      <section aria-label="Risk" className={sectionClass}>
        <h2 className={sectionTitleClass}>Risk</h2>
        {headingDivider}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Position Size"
            type="number" min="0" step="any" placeholder="0"
            value={quantityValue}
            onChange={e => { patchFirstEntryAmount(e.target.value); onClearError('quantity'); onClearError('entryAmount') }}
            error={errors.quantity}
          />
          <Input
            label="Stop Loss (optional)"
            type="number" min="0" step="any" placeholder="0.00"
            value={stopLossValue}
            onChange={e => { onStopLossChange({ ...stopLoss, price: e.target.value }); onClearError('stopLoss') }}
            error={errors.stopLoss}
          />
          <Input
            label="Take Profit (optional)"
            type="number" min="0" step="any" placeholder="0.00"
            value={takeProfitValue}
            onChange={e => { patchFirstTargetPrice(e.target.value); onClearError('takeProfit') }}
            error={errors.takeProfit}
          />
          <Input
            label="Planned R:R"
            type="number" min="0" step="any" placeholder="e.g. 2"
            value={riskReward}
            onChange={e => onRiskRewardChange(e.target.value)}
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

      <section aria-label="Multiple orders" className={sectionClass}>
        <h2 className={sectionTitleClass}>Multiple orders</h2>
        {headingDivider}
        <p className="mb-4 text-xs text-gray-500">
          Rows mirror Entry, Position Size, Take Profit and Stop Loss above — use them for
          scaled entries, partial targets and manual closes.
        </p>
        <OrdersTab
          entries={entries}
          onEntriesChange={onEntriesChange}
          targets={targets}
          onTargetsChange={onTargetsChange}
          stopLoss={stopLoss}
          onStopLossChange={onStopLossChange}
          closes={closes}
          onClosesChange={onClosesChange}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          errors={errors}
        />
      </section>

      <section aria-label="Setup" className={sectionClass}>
        <h2 className={sectionTitleClass}>Setup</h2>
        {headingDivider}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Input label="Bias Situation" placeholder="e.g. Bullish Structure" value={bias} onChange={e => onBiasChange(e.target.value)} />
            <Suggest values={biasSuggestions} onPick={onBiasChange} />
          </div>
          <div>
            <Input label="Entry Situation" placeholder="e.g. FVG Fill" value={entrySituation} onChange={e => onEntrySituationChange(e.target.value)} />
            <Suggest values={entrySuggestions} onPick={onEntrySituationChange} />
          </div>
          <div className="sm:col-span-2">
            <Input
              label="Strategy / Setup"
              placeholder="e.g. Momentum"
              value={strategy}
              onChange={e => { onStrategyChange(e.target.value); onClearError('strategy') }}
              error={errors.strategy}
            />
            <Suggest values={strategySuggestions} onPick={v => { onStrategyChange(v); onClearError('strategy') }} />
          </div>
          <div>
            <label htmlFor="tf-timeframe" className="mb-1.5 block text-sm font-medium text-gray-700">Timeframe</label>
            <Select id="tf-timeframe" value={timeframe} onChange={e => onTimeframeChange(e.target.value)} options={timeframeOptions} />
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
                  onClick={() => onTakeAgainChange(takeAgain === v ? '' : v)}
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
            <ConfidenceDots value={confidence} onChange={onConfidenceChange} />
          </div>
          <div>
            <TokenInput label="Tags" hint="" placeholder="Type to search tags..." values={tags} onChange={onTagsChange} suggestions={tagSuggestions} lowercase />
          </div>
          <div>
            <TokenInput label="Mistakes" hint="" placeholder="Type to search mistakes..." values={mistakes} onChange={onMistakesChange} suggestions={mistakeSuggestions} />
          </div>
          <BehaviorInputs
            mood={mood}
            onMoodChange={onMoodChange}
            planFollowed={planFollowed}
            onPlanFollowedChange={onPlanFollowedChange}
            planChecks={planChecks}
            onPlanChecksChange={onPlanChecksChange}
          />
        </div>
      </section>

      <section aria-label="Review" className={sectionClass}>
        <h2 className={sectionTitleClass}>Review</h2>
        {headingDivider}
        <NotesEditor onChange={onNotesChange} resetKey={resetKey} value={notes} />
        <div className="mt-4">
          <p className="mb-1.5 text-sm font-medium text-gray-700">Screenshots</p>
          {images.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {images.map((img, idx) => (
                <span key={img.id ?? img.url ?? `img-${idx}`} className="relative overflow-hidden rounded-lg border border-line">
                  <TradeEditorImageThumb img={img} />
                  <button
                    type="button"
                    onClick={() => onImagesChange(images.filter((x, i) => (img.id ? x.id !== img.id : i !== idx)))}
                    aria-label={`Remove ${img.name}`}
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
          Review: {symbol.trim() ? symbol.trim().toUpperCase() : '—'} · {side === 'buy' ? 'Long' : 'Short'} · {strategy.trim() || '—'}
          {closed && (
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
              <Button variant="primary" size="sm" type="button" onClick={commitPreset}>Save preset</Button>
              <Button variant="default" size="sm" type="button" onClick={() => { setNamingPreset(false); setPresetName('') }}>Cancel</Button>
            </div>
          ) : (
            <Button
              variant="default"
              size="sm"
              type="button"
              leftIcon={<BookmarkPlus className="h-4 w-4" />}
              onClick={() => setNamingPreset(true)}
            >
              Save as preset
            </Button>
          )}
        </div>
      </section>
    </div>
  )
}

export default OrdersEditor
