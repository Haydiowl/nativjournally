import React, { useEffect, useState } from 'react'
import { Pencil, Trash2, Link2 } from 'lucide-react'
import { getImageDataUrl } from '../../lib/journalImages'
import type { JournalEntry } from '../../data/journal'
import { sectionLabel } from '../../data/journal'
import type { Trade } from '../../data/trades'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

const formatDate = (iso: string): string => {
  const d = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
}

interface EntryCardProps {
  entry: JournalEntry
  trade?: Trade
  onEdit: (entry: JournalEntry) => void
  onDelete: (entry: JournalEntry) => void
}

/**
 * FreeTradeJournal-style entry card: title, badges, then the rich content.
 *
 * Phase 2 §5 — `images` is optional. Entries saved before Phase 2 have no such
 * field and render exactly as they always did.
 */
const EntryCard: React.FC<EntryCardProps> = ({ entry, trade, onEdit, onDelete }) => {
  const refs = Array.isArray(entry.images) ? entry.images : []
  const [previews, setPreviews] = useState<Record<string, string>>({})

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const next: Record<string, string> = {}
      for (const r of refs) {
        const url = await getImageDataUrl(r.id)
        if (url) next[r.id] = url
      }
      if (!cancelled) setPreviews(next)
    })()
    return () => { cancelled = true }
  }, [refs])

  return (
    <article
      aria-label={`${sectionLabel(entry.section)} entry: ${entry.title}`}
      data-section={entry.section}
      data-entry-id={entry.id}
      className="overflow-hidden rounded-lg border border-line bg-panel transition-colors hover:border-gray-400/40"
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-3.5">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-gray-900">{entry.title}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-gray-500">{formatDate(entry.date)}</span>
            <span className="rounded bg-elevated px-1.5 py-0.5 text-[11px] font-medium text-gray-400">
              {sectionLabel(entry.section)}
            </span>
            {trade && (
              <span
                data-testid="entry-linked-trade"
                className="inline-flex items-center gap-1 rounded bg-elevated px-1.5 py-0.5 text-[11px] font-medium text-gray-600"
              >
                <Link2 className="h-3 w-3" aria-hidden="true" />
                {trade.symbol}
                <span className={trade.pnl >= 0 ? 'text-green-600' : 'text-red-600'}>
                  {money(trade.pnl, true)}
                </span>
                <span className="text-gray-500">{trade.status === 'open' ? 'Open Trade' : 'Sent Trade'}</span>
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => onEdit(entry)}
            aria-label={`Edit entry: ${entry.title}`}
            className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-elevated hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(entry)}
            aria-label={`Delete entry: ${entry.title}`}
            className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-red-500/10 hover:text-red-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Content is the same HTML convention as Trade.notes, so migrated entries
          render byte-identically to how they always did. */}
      <div
        className="prose-invert px-4 py-3 text-[13px] leading-relaxed text-gray-800 [&_a]:text-primary-400 [&_h2]:mb-1.5 [&_h2]:mt-3 [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-gray-900 [&_h3]:mb-1.5 [&_h3]:mt-2.5 [&_h3]:text-[13px] [&_h3]:font-semibold [&_h3]:text-gray-900 [&_li]:ml-4 [&_li]:list-disc [&_ol_li]:list-decimal [&_p]:mb-2 [&_p]:last:mb-0 [&_strong]:font-semibold [&_strong]:text-gray-900"
        dangerouslySetInnerHTML={{ __html: entry.content }}
      />

      {trade && (
        <div className="mx-4 mb-3 grid grid-cols-2 gap-2 rounded-md border border-line bg-elevated px-3 py-2 sm:grid-cols-4">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-gray-500">Side</p>
            <p className="text-xs font-semibold text-gray-900">{trade.side.toUpperCase()}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-gray-500">Entry</p>
            <p className="text-xs font-semibold text-gray-900">{trade.entryPrice}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-gray-500">Exit</p>
            <p className="text-xs font-semibold text-gray-900">{trade.exitPrice}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-gray-500">P&amp;L</p>
            <p className={`text-xs font-semibold ${trade.pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {money(trade.pnl, true)}
            </p>
          </div>
        </div>
      )}

      {refs.length > 0 && (
        <div className="flex flex-wrap gap-2 px-4 pb-3">
          {refs.map(r => (
            <figure key={r.id} className="max-w-[12rem]">
              {previews[r.id]
                ? <img
                    src={previews[r.id]}
                    alt={r.name}
                    loading="lazy"
                    data-testid="entry-image"
                    className="w-full rounded-md border border-line object-cover"
                  />
                : <div className="flex h-16 w-full items-center justify-center rounded-md border border-line bg-elevated text-[10px] text-gray-500">Image unavailable</div>}
              <figcaption className="mt-1 truncate text-[10px] text-gray-500">{r.name}</figcaption>
            </figure>
          ))}
        </div>
      )}

      {entry.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-4 pb-3.5">
          {entry.tags.map(t => (
            <span key={t} className="rounded bg-elevated px-1.5 py-0.5 text-[11px] text-gray-400">
              {t}
            </span>
          ))}
        </div>
      )}
    </article>
  )
}

export default EntryCard