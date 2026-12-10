/**
 * Temporary diagnostic event buffer for the trade image sync lifecycle.
 *
 * Development-only instrumentation (task: MONOVISE DAY 4 TRADE IMAGE DIAGNOSTICS).
 * Events are retained in memory for the current page session and exposed to the
 * dev-only diagnostic panel. Console logging is preserved by the emitting
 * helpers; this module only retains structured, redacted events.
 *
 * Security contract: never retain or display image bytes / data URLs, passwords,
 * auth tokens, API keys, environment variables, or full private user records.
 * Sensitive keys are dropped and token-like strings are redacted before storage.
 */

export interface DiagnosticEvent {
  id: string
  name: string
  at: string
  details: Record<string, unknown>
}

const MAX_EVENTS = 200
const events: DiagnosticEvent[] = []
const listeners = new Set<() => void>()

const SENSITIVE_KEY_RE = /(token|secret|password|api[_-]?key|authorization|credential|env|session)/i

const redactString = (value: string): string =>
  value.replace(/bearer\s+\S+/gi, 'Bearer [redacted]').replace(/\bsb_[A-Za-z0-9_-]+/g, 'sb_[redacted]')

const redactValue = (value: unknown): unknown => {
  if (typeof value === 'string') return redactString(value)
  if (Array.isArray(value)) return value.map(redactValue)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(key)) continue
      out[key] = redactValue(val)
    }
    return out
  }
  return value
}

export const recordDiagnosticEvent = (name: string, details?: Record<string, unknown>): void => {
  try {
    events.push({
      id: `${Date.now()}-${events.length}`,
      name,
      at: new Date().toISOString(),
      details: (redactValue(details ?? {}) ?? {}) as Record<string, unknown>,
    })
    if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS)
    listeners.forEach((fn) => fn())
  } catch {
    // Diagnostics must never throw.
  }
}

export const getDiagnosticEvents = (): DiagnosticEvent[] => events

export const clearDiagnosticEvents = (): void => {
  events.length = 0
  listeners.forEach((fn) => fn())
}

export const subscribeDiagnosticEvents = (fn: () => void): (() => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
