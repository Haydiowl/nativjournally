/**
 * Price-alert crossing engine (Phase 5 §6).
 *
 * This module is deliberately PURE: no React, no store, no DOM, no timers. It
 * takes numbers and alert records and returns decisions. That is what makes it
 * unit-testable against the real source (Node 24 imports these `.ts` files
 * directly) and keeps the "does the crossing logic actually work?" question
 * answerable without a browser.
 *
 * Crossing model — the brief's exact semantics:
 *
 *   previousPrice < target  &&  currentPrice >= target  ->  crossed ABOVE
 *   previousPrice > target  &&  currentPrice <= target  ->  crossed BELOW
 *   otherwise                                           ->  no crossing
 *
 * Note this is a CROSSING test, not an inequality test. An alert at 1.1003 with
 * a price already sitting at 1.1005 has not "crossed" anything, so it must stay
 * quiet until the price actually moves through the level. Comparing `current >=
 * target` alone (as the previous implementation did) re-fires on every single
 * update once the condition is met.
 */

export type CrossDirection = 'above' | 'below' | null

/** Lifecycle of an alert. Persisted (§8). */
export type AlertStatus = 'active' | 'triggered' | 'disabled'

/**
 * The subset of an alert this module needs. Kept structural so the store's
 * `PriceAlert` satisfies it without importing the store (and so tests can pass
 * plain literals).
 */
export interface EvaluableAlert {
  id: string
  pair: string
  /** Direction the user configured. */
  condition: 'above' | 'below'
  price: number
  status: AlertStatus
  /**
   * Last price observed for this alert's pair. Persisted so a crossing can be
   * detected across reloads, and seeded on creation from the current price.
   */
  lastPrice?: number
  triggeredAt?: string
}

/** Compare a price move against an alert level. Returns null when nothing crossed. */
export const detectCrossing = (
  previousPrice: number,
  currentPrice: number,
  target: number,
): CrossDirection => {
  if (!Number.isFinite(previousPrice) || !Number.isFinite(currentPrice) || !Number.isFinite(target)) {
    return null
  }
  if (previousPrice < target && currentPrice >= target) return 'above'
  if (previousPrice > target && currentPrice <= target) return 'below'
  return null
}

/**
 * Did THIS tick fire THIS alert?
 *
 * Returns the direction that fired, or null. An alert only fires on a crossing
 * in the direction the user actually configured, and never while it is
 * triggered or disabled — that is what stops a triggered alert from firing
 * again on every subsequent price update (§6/§8).
 */
export const evaluateAlert = (
  alert: EvaluableAlert,
  currentPrice: number,
): CrossDirection => {
  if (alert.status !== 'active') return null
  if (!Number.isFinite(alert.lastPrice)) return null
  const crossing = detectCrossing(alert.lastPrice, currentPrice, alert.price)
  if (crossing === null) return null
  // Only fire when the crossing matches the configured condition.
  return crossing === alert.condition ? crossing : null
}

export interface TriggeredAlert {
  alertId: string
  pair: string
  condition: 'above' | 'below'
  target: number
  price: number
  at: string
}

/**
 * Evaluate a batch of alerts against a new price for one symbol.
 *
 * Returns the alerts that fired on this tick plus the alerts that should have
 * their `lastPrice` advanced. Advancing `lastPrice` on every evaluated alert is
 * what makes the next tick able to detect the NEXT crossing rather than
 * re-detecting the last one.
 */
export const evaluatePriceTick = (
  alerts: EvaluableAlert[],
  symbol: string,
  currentPrice: number,
  at: string,
): { fired: TriggeredAlert[]; updates: { id: string; lastPrice: number }[] } => {
  const fired: TriggeredAlert[] = []
  const updates: { id: string; lastPrice: number }[] = []
  if (!Number.isFinite(currentPrice)) return { fired, updates }

  const target = symbol.trim().toUpperCase()

  for (const alert of alerts) {
    if (alert.pair.trim().toUpperCase() !== target) continue

    const direction = evaluateAlert(alert, currentPrice)
    if (direction) {
      fired.push({
        alertId: alert.id,
        pair: alert.pair,
        condition: alert.condition,
        target: alert.price,
        price: currentPrice,
        at,
      })
      // A fired alert keeps its lastPrice so re-arming later starts from here.
      updates.push({ id: alert.id, lastPrice: currentPrice })
      continue
    }

    // Disabled / triggered alerts still track the price so that re-arming them
    // resumes from the true current level instead of a stale one.
    updates.push({ id: alert.id, lastPrice: currentPrice })
  }

  return { fired, updates }
}

/**
 * Simulate a sequence of prices against one alert, returning the ticks at which
 * it fired. Used by the unit tests to prove repeated updates do not re-fire.
 */
export const simulateTicks = (
  alert: EvaluableAlert,
  prices: number[],
): { firedAt: number[]; finalLast: number } => {
  const state: EvaluableAlert = { ...alert }
  const firedAt: number[] = []
  prices.forEach((price, i) => {
    const { fired, updates } = evaluatePriceTick([state], alert.pair, price, `t${i}`)
    const self = updates.find(u => u.id === state.id)
    if (self) state.lastPrice = self.lastPrice
    // Mirror the real state transition so a second crossing can be detected.
    for (const f of fired) {
      firedAt.push(price)
      state.status = 'triggered'
      state.triggeredAt = `t${i}`
      void f
    }
  })
  return { firedAt, finalLast: state.lastPrice ?? Number.NaN }
}