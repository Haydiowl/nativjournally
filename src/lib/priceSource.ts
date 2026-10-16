import { REFERENCE_RATES } from './positionCalculator/rates'

/**
 * Price source for the alert engine (Phase 5 §7).
 *
 * IMPORTANT, and deliberately explicit: this application has NO live market data
 * provider. A full-repo audit found no WebSocket, no SSE, no polling, no quote
 * endpoint, and no market-data dependency. The only price sources that exist
 * are:
 *
 *   1. Prices the trader themselves logs (a trade's entry/exit price), which is
 *      a real observation inside the app but is not a market feed.
 *   2. Static reference rates (see `positionCalculator/rates.ts`), used for
 *      position sizing, explicitly labelled as a fallback.
 *
 * So this module does NOT pretend to be a live feed. It defines the seam a real
 * provider would plug into, and it labels the provenance of every price so the
 * UI can never imply "live" when it is not. `LIVE_FEED_AVAILABLE` is false, and
 * the Alerts page says so plainly.
 */

export type PriceProvenance =
  /** A price the trader logged themselves (trade entry/exit). Real, but not a feed. */
  | 'trade-observation'
  /** A real external market feed, if one is ever wired in. */
  | 'live-feed'
  /** A static midpoint from the calculator's rate table. Fallback only. */
  | 'reference-rate'
  /** Nothing is known about this symbol. */
  | 'unavailable'

/** True only when a genuine external feed is connected. It is not, today. */
export const LIVE_FEED_AVAILABLE = false

export const PROVENANCE_LABEL: Record<PriceProvenance, string> = {
  'trade-observation': 'From your logged trades',
  'live-feed': 'Live market feed',
  'reference-rate': 'Reference rate (not live)',
  unavailable: 'No price source',
}

export interface PriceTick {
  symbol: string
  price: number
  /** ISO timestamp of the observation. */
  at: string
  provenance: PriceProvenance
}

type Listener = (ticks: PriceTick[]) => void

export interface PriceFeed {
  readonly id: string
  readonly label: string
  readonly isLive: boolean
  /** Record an observation. */
  observe: (tick: PriceTick) => void
  /** Most recent price for a symbol, or undefined. */
  last: (symbol: string) => PriceTick | undefined
  /** Subscribe to the full history (for display). Returns an unsubscribe function. */
  subscribe: (fn: Listener) => () => void
  /**
   * Subscribe to NEW observations only, delivered as they happen.
   *
   * The alert engine must use this, not `subscribe`: re-evaluating the whole
   * history on every notification would replay old prices and fire alerts
   * against crossings that already happened.
   */
  onTick: (fn: (tick: PriceTick) => void) => () => void
  /** Every tick currently held, newest last. */
  history: () => PriceTick[]
}

/**
 * A minimal in-memory feed.
 *
 * This is the single place prices enter the alert engine. Wiring a real provider
 * later means calling `observe()` from a websocket/poll handler — nothing in the
 * engine or the UI needs to change.
 */
export const createPriceFeed = (id = 'local', label = 'Local price feed'): PriceFeed => {
  const bySymbol = new Map<string, PriceTick>()
  let ticks: PriceTick[] = []
  const listeners = new Set<Listener>()
  const tickListeners = new Set<(tick: PriceTick) => void>()

  const notify = () => {
    const snapshot = [...ticks]
    listeners.forEach(fn => fn(snapshot))
  }

  return {
    id,
    label,
    isLive: LIVE_FEED_AVAILABLE,
    observe: tick => {
      if (!Number.isFinite(tick.price) || tick.price <= 0) return
      const key = tick.symbol.trim().toUpperCase()
      const next: PriceTick = { ...tick, symbol: key }
      bySymbol.set(key, next)
      // Keep a bounded history so a long session cannot grow without limit.
      ticks = [...ticks.filter(t => t.symbol !== key), next]
      notify()
      // Only the new observation reaches the engine.
      tickListeners.forEach(fn => fn(next))
    },
    last: symbol => bySymbol.get(symbol.trim().toUpperCase()),
    subscribe: fn => {
      listeners.add(fn)
      fn([...ticks])
      return () => { listeners.delete(fn) }
    },
    onTick: fn => {
      tickListeners.add(fn)
      return () => { tickListeners.delete(fn) }
    },
    history: () => [...ticks],
  }
}

/**
 * Derive an indicative price for a symbol from the static rate table.
 *
 * Returns `undefined` when the symbol cannot be resolved, so callers can show an
 * honest "unknown" state instead of a made-up number.
 */
export const indicativePrice = (symbol: string): number | undefined => {
  const s = symbol.trim().toUpperCase()
  if (s.length !== 6) return undefined
  const base = s.slice(0, 3)
  const quote = s.slice(3)
  const usdPerBase = REFERENCE_RATES[base as keyof typeof REFERENCE_RATES]
  const usdPerQuote = REFERENCE_RATES[quote as keyof typeof REFERENCE_RATES]
  if (!usdPerBase || !usdPerQuote) return undefined
  // REFERENCE_RATES are USD per one unit of the currency. A pair is worth
  // (USD per base) / (USD per quote) units of quote.
  return usdPerBase / usdPerQuote
}