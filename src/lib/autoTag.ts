import type { Trade } from '../data/trades'
import { INSTRUMENTS } from '../data/instruments'
import { computeTradeRisk, pnlFor } from './pnl'

/**
 * Auto-tag (Phase 4 §7).
 *
 * There was NO tagging engine anywhere in this project — every tag was typed by
 * hand. So this is built from scratch, but deliberately as *deterministic rules
 * over data the trade already has*. There is no model, no network call, no
 * randomness: the same trade always produces the same tags, and every rule is
 * inspectable below.
 */

export type Market = 'FOREX' | 'METALS' | 'INDICES' | 'CRYPTO' | 'FUTURES' | 'SYNTHETIC' | 'OTHER'

const CATEGORY_MARKET: Record<string, Market> = {
  'Currency Pairs': 'FOREX',
  Metals: 'METALS',
  Indices: 'INDICES',
  Crypto: 'CRYPTO',
  Futures: 'FUTURES',
  'Deriv Synthetic Indices': 'SYNTHETIC',
}

const CATALOG = new Map<string, Market>(
  INSTRUMENTS.map(i => [i.symbol.toUpperCase(), CATEGORY_MARKET[i.category] ?? 'OTHER']),
)

/**
 * Futures roots are not in the shared catalog (that catalog serves the manual
 * entry picker), so recognise the well-known contract roots directly.
 */
const FUTURES_ROOTS = ['ES', 'NQ', 'YM', 'RTY', 'MNQ', 'MES', 'MYM', 'M2K', 'CL', 'NG', 'GC', 'SI', 'HG', 'ZB', 'ZN', 'ZF', '6E', '6B', '6J', '6A', '6C']

export const marketOf = (symbol: string): Market => {
  const s = (symbol || '').toUpperCase().trim()
  if (!s) return 'OTHER'
  const known = CATALOG.get(s)
  if (known) return known
  const root = s.replace(/[0-9]+$/, '').replace(/[-_].*$/, '')
  if (FUTURES_ROOTS.includes(root)) return 'FUTURES'
  if (CATALOG.get(root)) return CATALOG.get(root)!
  // 6-letter pairs that are not in the catalog are still currency pairs.
  if (/^[A-Z]{6}$/.test(s)) return 'FOREX'
  return 'OTHER'
}

const slug = (value: string): string =>
  value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const MARKET_TAG: Record<Market, string> = {
  FOREX: 'forex',
  METALS: 'metals',
  INDICES: 'indices',
  CRYPTO: 'crypto',
  FUTURES: 'futures',
  SYNTHETIC: 'synthetic',
  OTHER: 'other',
}

/** Session bucket from the entry time, when the trade carries one. */
const sessionOf = (time?: string): string | null => {
  if (!time || !/^\d{1,2}:\d{2}$/.test(time)) return null
  const h = parseInt(time.split(':')[0], 10)
  if (h < 6) return 'asian'
  if (h < 12) return 'london'
  if (h < 17) return 'new-york'
  return 'overnight'
}

/** True when the trade's loss is at least as large as its stop distance. */
const hitStop = (t: Trade): boolean => {
  if (t.stopLoss == null || t.status !== 'closed') return false
  // Phase 3: compare currency P&L against currency risk (instrument-aware),
  // not price distance × quantity — the units differ per asset class.
  const risk = computeTradeRisk(t)
  if (risk == null || risk <= 0) return false
  return pnlFor(t) <= -risk * 0.9
}

/** True when the trade reached its first recorded target. */
const reachedTarget = (t: Trade): boolean => {
  if (!t.targets?.length || t.status !== 'closed') return false
  const target = t.targets[0]
  const dir = t.side === 'buy' ? 1 : -1
  const moved = (t.exitPrice - t.entryPrice) * dir
  return moved >= Math.abs(target - t.entryPrice) * 0.95
}

/**
 * The tags this trade warrants.
 *
 * Rules, in order (all deterministic):
 *   1. market            — from the instrument catalog / futures roots
 *   2. strategy          — slug of the strategy name (FTJ does `#scalping`)
 *   3. outcome           — winning-trade / losing-trade / scratch-trade
 *   4. provenance        — how the trade was logged
 *   5. take-again        — `would-not-retake` when the trader said no
 *   6. low-confidence    — self-rated confidence below 3
 *   7. hit-stop          — loss reached the stop distance
 *   8. reached-target    — first target was met
 *   9. session           — Asian / London / New York / overnight
 *  10. leverage band     — 1x / 5x / 10x / 20x+ / 50x+
 */
export const deriveTags = (t: Trade): string[] => {
  const out: string[] = []
  const push = (tag?: string | null) => {
    if (tag && !out.includes(tag)) out.push(tag)
  }

  push(MARKET_TAG[marketOf(t.symbol)])

  if (t.strategy) push(slug(t.strategy))

  if (t.status === 'closed') {
    if (t.pnl > 0) push('winning-trade')
    else if (t.pnl < 0) push('losing-trade')
    else push('scratch-trade')
  } else {
    push('open-trade')
  }

  if (t.source) push(`via-${t.source}`)
  if (t.takeAgain === 'no') push('would-not-retake')
  if (Array.isArray(t.confidence) && typeof t.confidence[0] === 'number' && t.confidence[0] < 3) {
    push('low-confidence')
  }
  if (hitStop(t)) push('hit-stop')
  if (reachedTarget(t)) push('reached-target')

  push(sessionOf(t.time))

  if (typeof t.leverage === 'number' && t.leverage > 0) {
    const l = t.leverage
    push(l === 1 ? '1x' : l < 5 ? 'low-leverage' : l < 10 ? '5x' : l < 20 ? '10x' : l < 50 ? '20x' : '50x+')
  }

  return out
}

export interface AutoTagResult {
  updated: number
  /** Tags actually added (not already present). */
  added: string[]
}

/**
 * Apply the derived tags to the given trades.
 *
 * `updateTrade` is passed in by the caller so this module stays free of store
 * coupling and is trivially testable. Existing hand-written tags are preserved;
 * only missing tags are added.
 */
export const applyAutoTag = (
  trades: Trade[],
  updateTrade: (id: string, updates: Partial<Trade>) => void,
): AutoTagResult => {
  let updated = 0
  const allAdded = new Set<string>()

  for (const t of trades) {
    const derived = deriveTags(t)
    const existing = new Set(t.tags ?? [])
    const missing = derived.filter(tag => !existing.has(tag))
    if (missing.length === 0) continue
    updateTrade(t.id, { tags: [...(t.tags ?? []), ...missing] })
    missing.forEach(tag => allAdded.add(tag))
    updated += 1
  }

  return { updated, added: Array.from(allAdded).sort() }
}