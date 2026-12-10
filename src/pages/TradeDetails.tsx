import React, { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Edit2, Trash2, SearchX, ChevronLeft, ChevronRight, Tags, AlertTriangle, ImageOff } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useToast } from '../components/ui/Toast'
import PageHeader from '../components/PageHeader'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import Modal from '../components/ui/Modal'
import EmptyState from '../components/ui/EmptyState'
import { stripHtml } from '../components/addtrade/types'
import { rMultipleFor } from '../lib/pnl'
import { EXECUTION_CRITERIA } from '../data/executionCriteria'
import { classifyLegacyImageUrl, getTradeImageDataUrl, isTradeImageRef } from '../lib/tradeImages'
import type { TradeImageRef } from '../lib/tradeImages'

const money = (v: number, signed = false): string =>
  `${signed && v >= 0 ? '+' : ''}$${v.toFixed(2)}`

type TradeImageValue = TradeImageRef | string

const useResolvedTradeImageSrc = (image: TradeImageValue): { src: string | null; missing: boolean; legacy: boolean } => {
  const [src, setSrc] = useState<string | null>(typeof image === 'string' ? image : null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let cancelled = false
    if (typeof image === 'string') {
      const kind = classifyLegacyImageUrl(image)
      setSrc(image)
      setMissing(kind === 'blob') // blob URLs are typically unrecoverable after reload
      return () => { cancelled = true }
    }
    setSrc(null)
    setMissing(false)
    void getTradeImageDataUrl(image.id).then((dataUrl) => {
      if (cancelled) return
      if (dataUrl) { setSrc(dataUrl); setMissing(false) }
      else { setSrc(null); setMissing(true) }
    }).catch(() => { if (!cancelled) { setSrc(null); setMissing(true) } })
    return () => { cancelled = true }
  }, [image])
  return { src, missing, legacy: typeof image === 'string' }
}

const TradeImageThumb: React.FC<{ image: TradeImageValue; alt: string; className?: string; imgClassName?: string }> = ({ image, alt, className, imgClassName }) => {
  const { src, missing } = useResolvedTradeImageSrc(image)
  if (missing || !src) {
    return (
      <div className={className ?? 'flex h-32 w-full items-center justify-center bg-elevated text-gray-500'}>
        <div className="flex flex-col items-center gap-1 px-2 text-center">
          <ImageOff className="h-5 w-5" />
          <span className="text-[11px]">Image unavailable</span>
        </div>
      </div>
    )
  }
  return <img src={src} alt={alt} className={imgClassName ?? 'h-32 w-full object-cover'} />
}

const TradeLightboxImage: React.FC<{ image: TradeImageValue; alt: string }> = ({ image, alt }) => {
  const { src, missing } = useResolvedTradeImageSrc(image)
  if (missing || !src) {
    return (
      <div className="flex h-64 w-full items-center justify-center rounded-lg bg-elevated text-gray-500">
        <div className="flex flex-col items-center gap-2 text-center">
          <ImageOff className="h-8 w-8" />
          <span className="text-sm">Image unavailable or unrecoverable</span>
        </div>
      </div>
    )
  }
  return <img src={src} alt={alt} className="max-h-[70vh] w-full rounded-lg object-contain" />
}

const TradeDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { trades, deleteTrade, addNotification, settings } = useApp()
  const toast = useToast()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [lightbox, setLightbox] = useState<number | null>(null)

  const trade = trades.find(t => t.id === id)

  if (!trade) {
    return (
      <div>
        <button
          onClick={() => navigate('/journal')}
          className="mb-4 flex items-center gap-2 text-sm text-gray-600 transition-colors hover:text-gray-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Journal
        </button>
        <div className="rounded-xl border border-gray-200 bg-panel">
          <EmptyState
            icon={<SearchX className="h-8 w-8" />}
            title="Trade not found"
            description="This trade doesn't exist or may have been deleted."
            action={{ label: 'Back to Journal', onClick: () => navigate('/journal') }}
          />
        </div>
      </div>
    )
  }

  const isBuy = trade.side === 'buy'
  const isClosed = trade.status === 'closed'
  const outcome = !isClosed ? 'open' : trade.pnl > 0 ? 'win' : trade.pnl < 0 ? 'loss' : 'breakeven'
  // Phase 3: R uses the central P&L service's currency-denominated maths
  // (stop distance × instrument value), not the raw price distance — the old
  // `pnl / |entry−SL|` mixed dollars with price units.
  const rMultiple = rMultipleFor(trade)
  const hasNotes = stripHtml(trade.notes).trim().length > 0
  const images: TradeImageValue[] = (trade.images ?? []) as TradeImageValue[]

  const goJournalFiltered = (kind: 'tag' | 'strategy' | 'mistake', value: string) =>
    navigate('/journal', { state: { [kind]: value } })

  const handleDeleteConfirm = () => {
    deleteTrade(trade.id)
    if (settings.notifyTrades) {
      addNotification({
        title: 'Trade deleted',
        description: `${trade.symbol} on ${trade.date} removed from your journal`,
        type: 'warning',
        read: false,
        timestamp: new Date().toISOString(),
      })
    }
    toast.addToast({
      title: 'Trade deleted',
      description: `${trade.symbol} on ${trade.date} removed from your journal`,
      variant: 'warning',
    })
    setConfirmDelete(false)
    navigate('/journal')
  }

  const infoFields: { label: string; value: React.ReactNode }[] = [
    { label: 'Symbol', value: <span className="font-semibold">{trade.symbol}</span> },
    {
      label: 'Side',
      value: (
        <Badge variant={isBuy ? 'success' : 'danger'} dot>
          {isBuy ? 'Buy (Long)' : 'Sell (Short)'}
        </Badge>
      ),
    },
    {
      label: 'Status',
      value: <Badge variant={isClosed ? 'default' : 'info'} dot>{isClosed ? 'Closed' : 'Open'}</Badge>,
    },
    { label: 'Date', value: trade.date },
    { label: 'Time', value: trade.time ?? '—' },
    { label: 'Portfolio', value: trade.portfolio ?? 'Default Portfolio' },
    { label: 'Quantity', value: trade.quantity.toString() },
    { label: 'Entry Price', value: money(trade.entryPrice) },
    { label: 'Exit Price', value: isClosed ? money(trade.exitPrice) : '—' },
    { label: 'Fee', value: trade.fee != null ? money(trade.fee) : '—' },
    { label: 'Stop Loss', value: trade.stopLoss != null ? money(trade.stopLoss) : '—' },
    {
      label: 'Targets',
      value: trade.targets && trade.targets.length > 0 ? trade.targets.map(t => money(t)).join(', ') : '—',
    },
    { label: 'Source', value: trade.source ? trade.source.charAt(0).toUpperCase() + trade.source.slice(1) : '—' },
    { label: 'Bias', value: trade.biasSituation ?? '—' },
    { label: 'Entry Setup', value: trade.entrySituation ?? '—' },
    { label: 'Timeframe', value: trade.timeframe ?? '—' },
    { label: 'Take Again', value: trade.takeAgain ? trade.takeAgain.charAt(0).toUpperCase() + trade.takeAgain.slice(1) : '—' },
  ]

  return (
    <div>
      <button
        onClick={() => navigate('/journal')}
        className="mb-4 flex items-center gap-2 text-sm text-gray-600 transition-colors hover:text-gray-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Journal
      </button>

      <PageHeader
        title={`${trade.symbol} Trade`}
        subtitle={`${trade.date}${trade.time ? ` at ${trade.time}` : ''} · ${trade.portfolio ?? 'Default Portfolio'}`}
        actions={
          <>
            <Button variant="default" size="sm" leftIcon={<Edit2 className="h-4 w-4" />} onClick={() => navigate(`/trade/${trade.id}/edit`)}>
              Edit
            </Button>
            <Button variant="danger" size="sm" leftIcon={<Trash2 className="h-4 w-4" />} onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section aria-label="Trade information" className="rounded-xl border border-gray-200 bg-panel p-6">
            <h2 className="text-lg font-semibold text-gray-900">Trade Information</h2>
            <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
              {infoFields.map(item => (
                <div key={item.label}>
                  <dt className="text-xs text-gray-500">{item.label}</dt>
                  <dd className="mt-1 text-sm font-medium text-gray-900">{item.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-label="Trade notes" className="rounded-xl border border-gray-200 bg-panel p-6">
            <h2 className="text-lg font-semibold text-gray-900">Notes</h2>
            <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />
            {hasNotes ? (
              <div
                className="trade-notes text-sm leading-relaxed text-gray-700"
                dangerouslySetInnerHTML={{ __html: trade.notes }}
              />
            ) : (
              <p className="text-sm text-gray-500">No notes recorded for this trade.</p>
            )}
          </section>

          {images.length > 0 && (
            <section aria-label="Trade screenshots" className="rounded-xl border border-gray-200 bg-panel p-6">
              <h2 className="text-lg font-semibold text-gray-900">
                Screenshots <span className="ml-1 text-sm font-normal text-gray-500">({images.length})</span>
              </h2>
              <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {images.map((img, i) => (
                  <button
                    key={isTradeImageRef(img) ? img.id : `legacy-${i}-${String(img).slice(0, 24)}`}
                    type="button"
                    onClick={() => setLightbox(i)}
                    aria-label={`Open screenshot ${i + 1}`}
                    className="group overflow-hidden rounded-lg border border-line bg-elevated"
                  >
                    <TradeImageThumb
                      image={img}
                      alt={`${trade.symbol} screenshot ${i + 1}`}
                      className="flex h-32 w-full items-center justify-center bg-elevated text-gray-500"
                      imgClassName="h-32 w-full object-cover transition-transform group-hover:scale-105"
                    />
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        <div className="space-y-6">
          <section aria-label="Trade performance" className="rounded-xl border border-gray-200 bg-panel p-6">
            <h2 className="text-lg font-semibold text-gray-900">Performance</h2>
            <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />
            <p className={`text-3xl font-bold ${trade.pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {money(trade.pnl, true)}
            </p>
            <div className="mt-4 space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Return %</span>
                <span className={`font-medium ${trade.pnlPercent >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {trade.pnlPercent >= 0 ? '+' : ''}{trade.pnlPercent.toFixed(2)}%
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">R-Multiple</span>
                <span className="font-medium text-gray-900">
                  {rMultiple != null ? `${rMultiple >= 0 ? '+' : ''}${rMultiple.toFixed(2)}R` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-500">Outcome</span>
                {outcome === 'win' && <Badge variant="success">Win</Badge>}
                {outcome === 'loss' && <Badge variant="danger">Loss</Badge>}
                {outcome === 'breakeven' && <Badge variant="warning">Breakeven</Badge>}
                {outcome === 'open' && <Badge variant="info">Open</Badge>}
              </div>
            </div>
          </section>

          <section aria-label="Strategy and setup" className="rounded-xl border border-gray-200 bg-panel p-6">
            <h2 className="text-lg font-semibold text-gray-900">Strategy &amp; Setup</h2>
            <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />
            <p className="text-xs text-gray-500">Strategy</p>
            <button
              type="button"
              onClick={() => goJournalFiltered('strategy', trade.strategy)}
              title={`Show all ${trade.strategy} trades`}
              className="mt-1 rounded-md text-sm font-semibold text-primary-400 transition-colors hover:text-primary-300 hover:underline"
            >
              {trade.strategy}
            </button>
            {trade.confidence && (
              <div className="mt-4">
                <p className="text-xs text-gray-500">Confidence</p>
                <p className="mt-1 text-sm font-medium text-gray-900">
                  {trade.confidence[0]} – {trade.confidence[1]}
                  <span className="ml-1 font-normal text-gray-500">(Very low – Very high)</span>
                </p>
              </div>
            )}
            <div className="mt-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs text-gray-500">
                <Tags className="h-3.5 w-3.5" /> Tags
              </p>
              {trade.tags.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {trade.tags.map(tag => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => goJournalFiltered('tag', tag)}
                      title={`Show all trades tagged ${tag}`}
                      className="rounded-full bg-primary-600/40 px-2.5 py-1 text-xs font-medium text-primary-400 transition-colors hover:bg-primary-600/60"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500">No tags.</p>
              )}
            </div>
            <div className="mt-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs text-gray-500">
                <AlertTriangle className="h-3.5 w-3.5" /> Mistakes
              </p>
              {trade.mistakes.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {trade.mistakes.map(mistake => (
                    <button
                      key={mistake}
                      type="button"
                      onClick={() => goJournalFiltered('mistake', mistake)}
                      title={`Show all trades with mistake ${mistake}`}
                      className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-200"
                    >
                      {mistake}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500">No mistakes logged.</p>
              )}
            </div>
          </section>

          {(trade.mood || trade.planFollowed || (trade.planChecks && Object.keys(trade.planChecks).length > 0)) && (
            <section aria-label="Behavior and execution" className="rounded-xl border border-gray-200 bg-panel p-6">
              <h2 className="text-lg font-semibold text-gray-900">Behavior &amp; Execution</h2>
              <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />
              <dl className="space-y-3 text-sm">
                {trade.mood && (
                  <div>
                    <dt className="text-xs text-gray-500">Pre-trade mood</dt>
                    <dd className="mt-0.5 font-medium text-gray-900">{trade.mood}</dd>
                  </div>
                )}
                {trade.planFollowed && (
                  <div>
                    <dt className="text-xs text-gray-500">Followed plan</dt>
                    <dd className="mt-0.5 font-medium text-gray-900">
                      {trade.planFollowed === 'yes' ? 'Yes' : trade.planFollowed === 'no' ? 'No' : 'Partially'}
                    </dd>
                  </div>
                )}
                {trade.planChecks && Object.keys(trade.planChecks).length > 0 && (
                  <div>
                    <dt className="mb-1.5 text-xs text-gray-500">Execution checklist</dt>
                    <dd>
                      <ul className="space-y-1.5">
                        {EXECUTION_CRITERIA.map(c => {
                          const v = trade.planChecks?.[c.id]
                          return (
                            <li key={c.id} className="flex items-center justify-between gap-2">
                              <span className="text-gray-800" title={c.description}>{c.label}</span>
                              {v === true && <Badge variant="success">Yes</Badge>}
                              {v === false && <Badge variant="danger">No</Badge>}
                              {v === undefined && <Badge variant="default">Unanswered</Badge>}
                            </li>
                          )
                        })}
                      </ul>
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          )}
        </div>
      </div>

      <Modal
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete trade?"
        description={`${trade.symbol} on ${trade.date} will be permanently removed from your journal. This action cannot be undone.`}
        size="sm"
        footer={
          <>
            <Button variant="default" size="sm" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" leftIcon={<Trash2 className="h-4 w-4" />} onClick={handleDeleteConfirm}>
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          Analytics, calendar entries and portfolio numbers will update immediately.
        </p>
      </Modal>

      <Modal
        isOpen={lightbox !== null}
        onClose={() => setLightbox(null)}
        title={lightbox !== null ? `Screenshot ${lightbox + 1} of ${images.length}` : undefined}
        size="xl"
        footer={
          images.length > 1 ? (
            <>
              <Button
                variant="default"
                size="sm"
                leftIcon={<ChevronLeft className="h-4 w-4" />}
                onClick={() => setLightbox(i => (i !== null ? (i - 1 + images.length) % images.length : i))}
              >
                Previous
              </Button>
              <Button
                variant="default"
                size="sm"
                leftIcon={<ChevronRight className="h-4 w-4" />}
                onClick={() => setLightbox(i => (i !== null ? (i + 1) % images.length : i))}
              >
                Next
              </Button>
            </>
          ) : undefined
        }
      >
        {lightbox !== null && images[lightbox] && (
          <TradeLightboxImage image={images[lightbox]} alt={`${trade.symbol} screenshot ${lightbox + 1}`} />
        )}
      </Modal>
    </div>
  )
}

export default TradeDetails
