/**
 * Journal entries (Phase 3).
 *
 * Historically nativJournal had no journal entity at all — a "journal entry"
 * was simply a `Trade` whose `notes` field was non-empty, and the Journal page
 * was a read-only list of those. Phase 3 rebuilds the Journal to match
 * FreeTradeJournal, which needs a real entry: its own title, content, date,
 * section, tags and optional link to a trade.
 *
 * Migration rule (§6 — never lose existing entries):
 *   - Existing `Trade.notes` are NEVER modified or deleted. They remain the
 *     trade's own notes and keep working everywhere they already did
 *     (Trade Details, exports, screenshot/CSV flows).
 *   - On first load, every trade with non-empty notes produces exactly one
 *     JournalEntry, linked back to that trade, so the rebuilt Journal shows the
 *     user's existing writing instead of an empty page.
 *   - The migration is idempotent and keyed per trade, so it cannot duplicate
 *     entries across reloads.
 */

export type JournalSection = 'pre-trade' | 'post-trade'

export interface JournalEntry {
  id: string
  section: JournalSection
  /** Headline shown on the entry card. */
  title: string
  /** Rich content as HTML, matching the existing `Trade.notes` convention. */
  content: string
  /** ISO date (YYYY-MM-DD) the entry belongs to. */
  date: string
  /** Optional link to the trade this entry analyses. */
  tradeId?: string
  tags: string[]
  /** ISO timestamps. */
  createdAt: string
  updatedAt: string
  /** True for entries produced by the trade-notes migration. */
  migratedFromTrade?: boolean
  /**
   * Phase 2 §2 — attached images. Only lightweight references live here; the
   * bytes are in IndexedDB (see `lib/journalImages.ts`) so the localStorage
   * envelope cannot overflow and take the user's trades with it.
   *
   * Optional and additive: entries written before Phase 2 have no such field.
   */
  images?: import('../lib/journalImages').ImageRef[]
  /** Phase 2 §3 — id of the template used, when one was applied. */
  templateId?: string
}

export const JOURNAL_SECTIONS: {
  id: JournalSection
  label: string
  /** Shown in the section switcher, so the difference is obvious. */
  blurb: string
}[] = [
  {
    id: 'pre-trade',
    label: 'Pre-Trade',
    blurb: 'Write your plan before you enter — setup, levels and the reason for the trade.',
  },
  {
    id: 'post-trade',
    label: 'Post-Trade',
    blurb: 'Review what actually happened — what you saw, what you felt and what you learned.',
  },
]

export const sectionLabel = (id: JournalSection): string =>
  JOURNAL_SECTIONS.find(s => s.id === id)?.label ?? 'Journal'

/** Stable id per source trade so the migration stays idempotent. */
export const migratedEntryId = (tradeId: string): string => `je-migrated-${tradeId}`

const stripTags = (html: string): string =>
  html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6])>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export const journalPlainText = (content: string): string => stripTags(content)

/** First sentence-ish chunk of the entry, used as a fallback title. */
export const deriveTitle = (content: string, fallback = 'Journal entry'): string => {
  const text = stripTags(content)
  if (!text) return fallback
  const firstLine = text.split(/(?<=[.!?])\s/)[0] ?? text
  return firstLine.length > 72 ? `${firstLine.slice(0, 71)}…` : firstLine
}