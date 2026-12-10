import React, { useState, useCallback, useEffect } from 'react'
import { X, Loader2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useToast } from '../ui/Toast'
import { useTradeStore } from '../../store/useTradeStore'
import type { Trade } from '../../data/trades'
import type { ExecutionCriterionId, PlanFollowed } from '../../data/executionCriteria'
import OrdersEditor from './OrdersEditor'
import JournalTab from './JournalTab'
import { TradeTab, OrderRow, ImageItem, uid, num, round2 } from './types'
import { resolvePortfolioAccount } from '../../store/shellFilters'
import { cleanPrice } from '../../lib/pnl'
import { composeTradeEntryAt, parseTradeEntryAt } from '../../lib/edge/validation'
import { recordDiagnosticEvent } from '../../lib/sync/diagnosticEvents'
import { trackEvent } from '../../lib/analytics/track'
import { classifyLegacyImageUrl, getTradeImageDataUrl, isTradeImageRef, safeDeleteUnreferencedTradeImages, updateTradeImageTradeId } from '../../lib/tradeImages'
import type { TradeImageRef } from '../../lib/tradeImages'

export type TradeFormMode = 'create' | 'edit'

interface TradeFormModalProps {
  mode: TradeFormMode
  /** Required in edit mode — the trade being edited. */
  initialTrade?: Trade
  onClose: () => void
}

const tabs: { id: TradeTab; label: string }[] = [
  { id: 'orders', label: 'Orders' },
  { id: 'journal', label: 'Journal' },
]

const DIAG_PREFIX = '[MONOVISE-TRADE-IMAGE-DIAG]'
const recordTradeImageDiag = (event: string, details: Record<string, unknown>) => {
  try { console.log(`${DIAG_PREFIX} ${event}`, JSON.stringify(details)) } catch { /* ignore */ }
  recordDiagnosticEvent(event, details)
}
const diagTradeError = (err: unknown): string => {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  if (err && typeof err === 'object' && typeof (err as any).message === 'string') return (err as any).message
  return 'Unknown error'
}

const blankEntry = (): OrderRow => ({
  id: uid(),
  price: '0',
  amount: '0',
  live: true,
  at: new Date().toISOString(),
})

const blankRow = (): OrderRow => ({ id: uid(), price: '', amount: '', live: false })

const TradeFormModal: React.FC<TradeFormModalProps> = ({ mode, initialTrade, onClose }) => {
  const navigate = useNavigate()
  const { addTrade, updateTrade, addNotification, settings, journalEntryOpen, portfolios } = useApp()
  const toast = useToast()
  const isEdit = mode === 'edit'

  const [tab, setTab] = useState<TradeTab>('orders')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [resetKey, setResetKey] = useState(0)
  /** True while the Journal tab's delete-confirm dialog is open. */
  const [nestedDialogOpen, setNestedDialogOpen] = useState(false)

  const [symbol, setSymbol] = useState(initialTrade?.symbol ?? '')
  const [portfolio, setPortfolio] = useState(initialTrade?.portfolio ?? 'Default Portfolio')
  const [side, setSide] = useState<'buy' | 'sell'>(initialTrade?.side ?? 'buy')
  const [fee, setFee] = useState(initialTrade?.fee != null ? String(initialTrade.fee) : '')

  const [entries, setEntries] = useState<OrderRow[]>(() =>
    initialTrade
      ? [
          {
            id: uid(),
            price: String(initialTrade.entryPrice),
            amount: String(initialTrade.quantity),
            live: true,
            at: composeTradeEntryAt(initialTrade.date, initialTrade.time) ?? (initialTrade.date ?? ''),
          },
        ]
      : [blankEntry()]
  )
  const [targets, setTargets] = useState<OrderRow[]>(() =>
    initialTrade?.targets && initialTrade.targets.length > 0
      ? initialTrade.targets.map(p => ({ id: uid(), price: String(p), amount: '', live: false }) as OrderRow)
      : [blankRow()]
  )
  const [stopLoss, setStopLoss] = useState<OrderRow>(() =>
    initialTrade?.stopLoss != null
      ? { id: uid(), price: String(initialTrade.stopLoss), amount: '', live: false }
      : blankRow()
  )
  const [closes, setCloses] = useState<OrderRow[]>(() =>
    initialTrade && initialTrade.status === 'closed' && initialTrade.exitPrice > 0
      ? [
          {
            id: uid(),
            price: String(initialTrade.exitPrice),
            amount: String(initialTrade.quantity),
            live: false,
          },
        ]
      : [blankRow()]
  )
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  const [strategy, setStrategy] = useState(initialTrade?.strategy ?? '')
  const [bias, setBias] = useState(initialTrade?.biasSituation ?? '')
  const [entrySituation, setEntrySituation] = useState(initialTrade?.entrySituation ?? '')
  const [timeframe, setTimeframe] = useState(initialTrade?.timeframe ?? 'H1')
  const [takeAgain, setTakeAgain] = useState<'yes' | 'no' | 'maybe' | ''>(initialTrade?.takeAgain ?? '')
  const [riskReward, setRiskReward] = useState(
    initialTrade?.riskReward != null ? String(initialTrade.riskReward) : ''
  )
  // Phase 4 behavior context — all optional; absent stays absent.
  const [mood, setMood] = useState(initialTrade?.mood ?? '')
  const [planFollowed, setPlanFollowed] = useState<PlanFollowed | ''>(initialTrade?.planFollowed ?? '')
  const [planChecks, setPlanChecks] = useState<Partial<Record<ExecutionCriterionId, boolean>>>(
    initialTrade?.planChecks ?? {}
  )
  const [notes, setNotes] = useState(initialTrade?.notes ?? '')
  const [tags, setTags] = useState<string[]>(initialTrade?.tags ?? [])
  const [mistakes, setMistakes] = useState<string[]>(initialTrade?.mistakes ?? [])
  const [confidence, setConfidence] = useState<[number, number] | null>(initialTrade?.confidence ?? null)
  const toImageItems = (imgs: Trade['images'] | undefined): ImageItem[] =>
    (imgs ?? []).map((img, i) => {
      if (isTradeImageRef(img)) {
        return { name: img.name || `trade-image-${i + 1}.png`, url: '', id: img.id, mime: img.mime, size: img.size }
      }
      const url = typeof img === 'string' ? img : ''
      const kind = classifyLegacyImageUrl(url)
      return { name: `trade-image-${i + 1}.png`, url, isLegacy: kind !== 'http' }
    })

  const [images, setImages] = useState<ImageItem[]>(() => toImageItems(initialTrade?.images))

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // A nested dialog (journal editor, delete confirm) owns Escape while it
      // is open — never navigate away from under it. This is deliberately
      // state-based, not a DOM dialog count: the nested dialog can unmount
      // synchronously between document listeners, so counting dialogs at
      // handler time races and wrongly closes this modal.
      if (journalEntryOpen || nestedDialogOpen) return
      onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = ''
    }
  }, [onClose, journalEntryOpen, nestedDialogOpen])

  // Nested dialogs clear the body scroll lock when they close; restore it on
  // every render while this modal is still mounted.
  useEffect(() => {
    if (document.body.style.overflow !== 'hidden') document.body.style.overflow = 'hidden'
  })

  useEffect(() => {
    let cancelled = false
    const missing = images.filter(img => img.id && !img.url)
    if (missing.length === 0) return
    void (async () => {
      const resolved = await Promise.all(missing.map(async (img) => ({ id: img.id as string, url: await getTradeImageDataUrl(img.id as string) })))
      if (cancelled) return
      setImages(prev => prev.map(img => {
        if (!img.id || img.url) return img
        const hit = resolved.find(r => r.id === img.id)
        if (hit?.url) return { ...img, url: hit.url }
        return img
      }))
    })()
    return () => { cancelled = true }
  }, [images])

  const validate = useCallback((): TradeTab | null => {
    const errs: Record<string, string> = {}
    const first = entries[0]
    const dateStr = first?.at ? first.at.slice(0, 10) : ''
    const exitRaw = (closes[0]?.price ?? '').trim()
    const slRaw = stopLoss.price.trim()
    const tpRaw = (targets[0]?.price ?? '').trim()
    const failField = (field: string, rule: string, state: string) => {
      recordTradeImageDiag('trade_form_validation_detail', { field, rule, pass: false, state })
    }

    if (!symbol.trim()) { failField('symbol', 'required', 'missing'); errs.symbol = 'Symbol is required' }
    if (!first || !(num(first.price) > 0)) {
      failField('entry_price', 'greater_than_zero', !first ? 'missing_row' : 'out_of_range')
      errs.entry = 'Entry must be greater than 0'
      errs.entryPrice = 'Entry price must be greater than 0'
    }
    if (!first || !(num(first.amount) > 0)) {
      failField('quantity', 'greater_than_zero', !first ? 'missing_row' : 'out_of_range')
      errs.quantity = 'Position size must be greater than 0'
      errs.entryAmount = 'Entry amount must be greater than 0'
    }
    if (!first?.at) { failField('date', 'required', 'missing'); errs.date = 'Date is required' }
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !parseTradeEntryAt(first.at)) { failField('date', 'invalid_timestamp', 'malformed'); errs.date = 'Date is invalid' }
    if (exitRaw !== '' && !(num(exitRaw) >= 0)) { failField('exit_price', 'non_negative', 'out_of_range'); errs.exit = 'Exit must be a valid number' }
    if (slRaw !== '' && !(num(slRaw) > 0)) { failField('stop_loss', 'greater_than_zero', 'out_of_range'); errs.stopLoss = 'Must be greater than 0' }
    if (tpRaw !== '' && !(num(tpRaw) > 0)) { failField('take_profit', 'greater_than_zero', 'out_of_range'); errs.takeProfit = 'Must be greater than 0' }
    if (!strategy.trim()) { failField('strategy', 'required', 'missing'); errs.strategy = 'Strategy is required' }
    setErrors(errs)
    // Every validated field now lives on the Orders tab.
    return Object.keys(errs).length > 0 ? 'orders' : null
  }, [symbol, entries, closes, stopLoss, targets, strategy])

  const resetForm = useCallback(() => {
    if (isEdit && initialTrade) {
      // Edit mode: restore the trade's saved values.
      setSymbol(initialTrade.symbol)
      setPortfolio(initialTrade.portfolio ?? 'Default Portfolio')
      setSide(initialTrade.side)
      setFee(initialTrade.fee != null ? String(initialTrade.fee) : '')
      setEntries([
        {
          id: uid(),
          price: String(initialTrade.entryPrice),
          amount: String(initialTrade.quantity),
          live: true,
          at: composeTradeEntryAt(initialTrade.date, initialTrade.time) ?? (initialTrade.date ?? ''),
        },
      ])
      setTargets(
        initialTrade.targets && initialTrade.targets.length > 0
          ? initialTrade.targets.map(p => ({ id: uid(), price: String(p), amount: '', live: false }) as OrderRow)
          : [blankRow()]
      )
      setStopLoss(
        initialTrade.stopLoss != null
          ? { id: uid(), price: String(initialTrade.stopLoss), amount: '', live: false }
          : blankRow()
      )
      setCloses(
        initialTrade.status === 'closed' && initialTrade.exitPrice > 0
          ? [{ id: uid(), price: String(initialTrade.exitPrice), amount: String(initialTrade.quantity), live: false }]
          : [blankRow()]
      )
      setCollapsed({})
      setStrategy(initialTrade.strategy)
      setBias(initialTrade.biasSituation ?? '')
      setEntrySituation(initialTrade.entrySituation ?? '')
      setTimeframe(initialTrade.timeframe ?? 'H1')
      setTakeAgain(initialTrade.takeAgain ?? '')
      setRiskReward(initialTrade.riskReward != null ? String(initialTrade.riskReward) : '')
      setMood(initialTrade.mood ?? '')
      setPlanFollowed(initialTrade.planFollowed ?? '')
      setPlanChecks(initialTrade.planChecks ?? {})
      setNotes(initialTrade.notes)
      setTags(initialTrade.tags)
      setMistakes(initialTrade.mistakes)
      setConfidence(initialTrade.confidence ?? null)
      setImages(toImageItems(initialTrade.images))
    } else {
      setSymbol('')
      setPortfolio('Default Portfolio')
      setSide('buy')
      setFee('')
      setEntries([blankEntry()])
      setTargets([blankRow()])
      setStopLoss(blankRow())
      setCloses([blankRow()])
      setCollapsed({})
      setStrategy('')
      setBias('')
      setEntrySituation('')
      setTimeframe('H1')
      setTakeAgain('')
      setRiskReward('')
      setMood('')
      setPlanFollowed('')
      setPlanChecks({})
      setNotes('')
      setTags([])
      setMistakes([])
      setConfidence(null)
      setImages([])
    }
    setErrors({})
    setResetKey(k => k + 1)
  }, [isEdit, initialTrade])

  const handleSubmit = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault()
      const formMode = isEdit ? 'edit' : 'create'
      recordTradeImageDiag('trade_form_save_clicked', { mode: formMode })
      const failedTab = validate()
      recordTradeImageDiag('trade_form_validation_result', { mode: formMode, failedTab })
      if (failedTab) {
        setTab(failedTab)
        recordTradeImageDiag('trade_form_validation_blocked', { mode: formMode, failedTab })
        return
      }
      recordTradeImageDiag('trade_form_submit_started', { mode: formMode })
      setSubmitting(true)
      const submitTrade = async (): Promise<void> => {
        try {
        const validEntries = entries
          .map(r => ({ price: num(r.price), amount: num(r.amount) }))
          .filter(r => r.price > 0 && r.amount > 0)
        const quantity = validEntries.reduce((s, r) => s + r.amount, 0)
        const entryPrice = validEntries.reduce((s, r) => s + r.price * r.amount, 0) / quantity

        const closePrice = num(closes[0]?.price ?? '')
        const isClosed = closePrice > 0
        const diff = side === 'buy' ? closePrice - entryPrice : entryPrice - closePrice
        const pnl = isClosed ? diff * quantity : 0
        const pnlPercent = isClosed && entryPrice > 0 ? (diff / entryPrice) * 100 : 0

        const entryAt = entries[0]?.at ? new Date(entries[0].at) : new Date()
        const date = entryAt.toISOString().slice(0, 10)
        const time = entries[0]?.at ? entries[0].at.slice(11, 16) : undefined

        const feeValue = num(fee)
        const stopLossValue = num(stopLoss.price)
        const targetPrices = targets.map(t => num(t.price)).filter(v => v > 0)
        const rrValue = num(riskReward)
        const upper = symbol.trim().toUpperCase()
        // Resolved against the live registry at submit time: the dropdown
        // only offers live names, and an unresolvable value preserves the
        // trade's existing association instead of silently changing it.
        const portfolioAccount = resolvePortfolioAccount(portfolios, portfolio)

        const payload: Omit<Trade, 'id'> = {
          date,
          symbol: upper,
          side,
          quantity,
          entryPrice: cleanPrice(entryPrice),
          exitPrice: isClosed ? cleanPrice(closePrice) : 0,
          pnl: round2(pnl),
          pnlPercent: round2(pnlPercent),
          strategy: strategy.trim(),
          notes,
          status: isClosed ? 'closed' : 'open',
          tags,
          mistakes,
          portfolio: portfolioAccount ? portfolioAccount.name : portfolio,
          ...(portfolioAccount?.id ? { portfolioId: portfolioAccount.id } : {}),
          // Explicit `undefined` clears the field through the store's merge
          // update — an omitted key would keep the stale value.
          fee: feeValue > 0 ? feeValue : undefined,
          stopLoss: stopLossValue > 0 ? stopLossValue : undefined,
          targets: targetPrices.length > 0 ? targetPrices : undefined,
          confidence: confidence ?? undefined,
          images: images.length > 0 ? images.map((i): TradeImageRef | string => {
            if (i.id) return { id: i.id, name: i.name, mime: i.mime || 'image/png', size: i.size || 0 }
            return i.url
          }).filter(Boolean) : undefined,
          time,
          biasSituation: bias.trim() || undefined,
          entrySituation: entrySituation.trim() || undefined,
          timeframe: timeframe || undefined,
          takeAgain: takeAgain || undefined,
          riskReward: rrValue > 0 ? cleanPrice(rrValue) : undefined,
          // Behavior context clears the same explicit-undefined way so a
          // removed mood/answer/checkbox does not linger after save.
          mood: mood.trim() || undefined,
          planFollowed: planFollowed || undefined,
          planChecks: Object.keys(planChecks).length > 0 ? planChecks : undefined,
        }

        let tradeIdForImages = initialTrade?.id
        let saveSucceeded = false
        if (isEdit && initialTrade) {
          recordTradeImageDiag('trade_form_updateTrade_invoked', { mode: 'edit' })
          updateTrade(initialTrade.id, payload)
          const saved = useTradeStore.getState().trades.find(t => t.id === initialTrade.id)
          const expectedImages = Array.isArray(payload.images) ? payload.images : []
          const savedImages = Array.isArray(saved?.images) ? saved!.images : []
          const sameImageRef = (a: any, b: any) => {
            if (a && b && typeof a === 'object' && typeof b === 'object') return a.id === b.id
            return a === b
          }
          saveSucceeded = !!saved && expectedImages.length === savedImages.length && expectedImages.every((img, i) => sameImageRef(img, savedImages[i]))
          if (!saveSucceeded) {
            toast.addToast({
              title: 'Trade not saved',
              description: 'This trade could not be saved in the current account state.',
              variant: 'error',
            })
            setSubmitting(false)
            return
          }
          // Phase 4: a deliberate user edit of one trade. NOT tracked at the
          // store level: bulk flows (auto-tagging) also call updateTrade and
          // would turn the metric into machine noise.
          trackEvent('trade_updated')
          if (settings.notifyTrades) {
            addNotification({
              title: 'Trade updated',
              description: `${upper} changes saved to your journal`,
              type: 'success',
              read: false,
              timestamp: new Date().toISOString(),
            })
          }
          toast.addToast({
            title: 'Trade updated',
            description: `${upper} changes saved to your journal`,
            variant: 'success',
          })
        } else {
          recordTradeImageDiag('trade_form_addTrade_invoked', { mode: 'create' })
          const newId = addTrade(payload)
          tradeIdForImages = newId || undefined
          if (!newId) {
            toast.addToast({
              title: 'Trade not saved',
              description: 'This trade could not be saved in the current account state.',
              variant: 'error',
            })
            setSubmitting(false)
            return
          }
          if (settings.notifyTrades) {
            addNotification({
              title: 'Trade added',
              description: `${upper} saved to your journal`,
              type: 'success',
              read: false,
              timestamp: new Date().toISOString(),
            })
          }
          toast.addToast({
            title: 'Trade added',
            description: `${upper} saved to your journal`,
            variant: 'success',
          })
          saveSucceeded = true
        }

        // Durable image refs: update tradeId metadata and cleanup removed refs only after
        // the trade update/add succeeded and only when no other trade in scope references them.
        try {
          const state = useTradeStore.getState()
          const savedTrade = tradeIdForImages ? state.trades.find(t => t.id === tradeIdForImages) : undefined
          const currentDurableIds = new Set(images.filter(i => i.id).map(i => i.id as string))

          if (saveSucceeded && tradeIdForImages) {
            for (const iid of currentDurableIds) {
              void updateTradeImageTradeId(iid, tradeIdForImages).catch(() => {})
            }
          }

          if (saveSucceeded && isEdit && initialTrade) {
            const initialDurableIds = (initialTrade.images ?? []).filter(isTradeImageRef).map(i => i.id)
            const removed = initialDurableIds.filter(rid => !currentDurableIds.has(rid))
            if (removed.length > 0) {
              // Exclude current trade by id: saved state already reflects the update.
              const cleanup = await safeDeleteUnreferencedTradeImages(removed, useTradeStore.getState().trades, initialTrade.id)
              if (cleanup.skippedMissing.length > 0) {
                console.warn('[tradeImages] Detached image records missing from storage during cleanup; references preserved for audit/migration reporting.', {
                  tradeId: initialTrade.id,
                  skippedMissing: cleanup.skippedMissing,
                })
                toast.addToast({
                  title: 'Trade saved, image cleanup incomplete',
                  description: 'Some removed image records were missing from local storage. Your trade was saved and missing references remain reportable.',
                  variant: 'warning',
                })
              }
            }
          }
        } catch { /* non-fatal; missing refs reported by inventory/UI */ }

        setSubmitting(false)
        if (isEdit && initialTrade) navigate(`/trade/${initialTrade.id}`)
        else navigate('/journal')
        } catch (err) {
          recordTradeImageDiag('trade_form_submit_error', { mode: formMode, error: diagTradeError(err) })
        }
      }
      window.setTimeout(submitTrade, 600)
    },
    [validate, entries, closes, side, fee, stopLoss, targets, riskReward, symbol, strategy, bias, entrySituation, timeframe, takeAgain, mood, planFollowed, planChecks, notes, tags, mistakes, portfolio, confidence, images, isEdit, initialTrade, addTrade, updateTrade, addNotification, settings.notifyTrades, toast, navigate]
  )

  const clearError = (key: string) => setErrors(prev => (prev[key] ? { ...prev, [key]: '' } : prev))

  const title = isEdit ? 'Edit Trade' : 'Add Trade'

  const panel = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trade-form-title"
      className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-panel shadow-2xl animate-[scaleIn_200ms_ease-out]"
      onClick={e => e.stopPropagation()}
    >
      <div className="flex items-center justify-between px-6 pt-5 pb-3">
        <h2 id="trade-form-title" className="text-xl font-semibold text-gray-900">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={isEdit ? 'Close edit trade' : 'Close add trade'}
          className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-6">
        <div className="flex w-fit items-center gap-1 rounded-lg bg-elevated p-1" role="tablist" aria-label="Trade sections">
          {tabs.map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={[
                'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
                tab === t.id ? 'bg-primary-600/40 text-primary-400' : 'text-gray-600 hover:text-gray-900',
              ].join(' ')}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {tab === 'orders' && (
            <OrdersEditor
              symbol={symbol}
              onSymbolChange={setSymbol}
              symbolError={errors.symbol}
              portfolio={portfolio}
              onPortfolioChange={setPortfolio}
              side={side}
              onSideChange={setSide}
              fee={fee}
              onFeeChange={setFee}
              entries={entries}
              onEntriesChange={setEntries}
              targets={targets}
              onTargetsChange={setTargets}
              stopLoss={stopLoss}
              onStopLossChange={setStopLoss}
              closes={closes}
              onClosesChange={setCloses}
              collapsed={collapsed}
              onToggleCollapse={key => setCollapsed(c => ({ ...c, [key]: !c[key] }))}
              riskReward={riskReward}
              onRiskRewardChange={setRiskReward}
              errors={errors}
              onClearError={clearError}
              strategy={strategy}
              onStrategyChange={setStrategy}
              bias={bias}
              onBiasChange={setBias}
              entrySituation={entrySituation}
              onEntrySituationChange={setEntrySituation}
              timeframe={timeframe}
              onTimeframeChange={setTimeframe}
              takeAgain={takeAgain}
              onTakeAgainChange={setTakeAgain}
              confidence={confidence}
              onConfidenceChange={setConfidence}
              tags={tags}
              onTagsChange={setTags}
              mistakes={mistakes}
              onMistakesChange={setMistakes}
              mood={mood}
              onMoodChange={setMood}
              planFollowed={planFollowed}
              onPlanFollowedChange={setPlanFollowed}
              planChecks={planChecks}
              onPlanChecksChange={setPlanChecks}
              notes={notes}
              onNotesChange={setNotes}
              resetKey={resetKey}
              images={images}
              onImagesChange={setImages}
              tradeId={initialTrade?.id}
            />
          )}
          {tab === 'journal' && (
            <JournalTab tradeId={initialTrade?.id} onNestedDialogChange={setNestedDialogOpen} />
          )}
        </div>

        <div className="bg-panel px-6 pt-2 pb-4">
          <button
            type="submit"
            disabled={submitting}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary-600 text-sm font-semibold text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? 'Submitting...' : 'Submit'}
          </button>
          <button
            type="button"
            onClick={resetForm}
            disabled={submitting}
            className="mt-3 h-11 w-full rounded-md border border-line bg-elevated text-sm font-semibold text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 disabled:opacity-60"
          >
            Reset Form
          </button>
        </div>
      </form>
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-white/5 backdrop-blur-[2px] animate-[fadeIn_200ms_ease-out]" />
      {panel}
    </div>
  )
}

export default TradeFormModal
