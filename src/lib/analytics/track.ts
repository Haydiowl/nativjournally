/**
 * Minimal, consistent product-event tracking (Phase 4 §4).
 *
 * Wiring principle: call `trackEvent` at ONE choke point per real behaviour
 * (currently the trade/journal/goal store actions and the app shell), so the
 * stream of events stays an honest, small, uniform set. Server owns the
 * timestamp; the client only declares WHAT happened.
 *
 * Privacy by construction (PRD §8 / data minimisation):
 * - The device id is an anonymous random UUID persisted in localStorage —
 *   NOT an account id; this build has no accounts. It is never attached to
 *   any name, email, IP or user agent, and never cleared by sign-out (the
 *   server purely counts moments).
 * - Payloads carry: event type, server-stamped moment, the anonymous id,
 *   one optional small integer (`n`, e.g. onboarding step) and an idempotency
 *   key (eventId) so retries never double-count. NO journal text, trade
 *   details, PII or financial data ever leaves the app state.
 * - Dispatch is fire-and-forget: any failure is silently swallowed —
 *   analytics must never break or degrade a user action.
 */

const DEVICE_KEY = 'nativjournal:analyticsDevice'

/** Event names MUST stay in sync with the server whitelist
 *  (server-admin/productMetrics.mjs PRODUCT_EVENT_TYPES). */
export type ProductEventType =
  | 'app_opened'
  | 'trade_created'
  | 'trade_updated'
  | 'trade_deleted'
  | 'journal_entry_created'
  | 'journal_entry_updated'
  | 'goal_created'
  | 'goal_updated'

const device = (): string => {
  try {
    const existing = localStorage.getItem(DEVICE_KEY)
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing
    const fresh = (crypto.randomUUID?.() ?? `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`)
    localStorage.setItem(DEVICE_KEY, fresh)
    return fresh
  } catch {
    // Storage blocked (private mode) — still count the moment per action
    // with a session-scoped id; it is simply a device that never clarified.
    try {
      const memory = (trackEvent as unknown as { __memDev?: string })
      if (!memory.__memDev) memory.__memDev = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2))
      return memory.__memDev!
    } catch {
      return 'fallback-0000'
    }
  }
}

const randomId = (): string => {
  try {
    return crypto.randomUUID()
  } catch {
    return `${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`
  }
}

/**
 * Post one product event to /api/analytics/ingest. Fire-and-forget with a
 * bounded payload; keepalive covers page-unload beacon semantics.
 */
export const trackEvent = (type: ProductEventType, n?: number): void => {
  try {
    void fetch('/api/analytics/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: randomId(),
        localId: device(),
        type,
        ...(n === undefined ? {} : { n }),
      }),
      keepalive: true,
    }).catch(() => { /* analytics never surfaces errors to the user */ })
  } catch {
    // Swallowed — see header.
  }
}

/**
 * One event per browser session, e.g. `app_opened` on app mount. Uses its
 * own sessionStorage key so store resets / sign-outs never re-fire it.
 */
export const trackEventOncePerSession = (type: ProductEventType): void => {
  try {
    const key = `nativjournal:tracked-session:${type}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
    trackEvent(type)
  } catch {
    // No session storage: fire (each load counts) — still honest data.
    trackEvent(type)
  }
}
