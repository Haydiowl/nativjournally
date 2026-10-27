/**
 * Admin date-range resolution (PRD Phase 1 §5).
 *
 * Conventions (documented in ADMIN_PANEL.md and enforced server-side too):
 * - Everything is anchored to UTC. "Today" means the current UTC day.
 * - A range is the half-open window [from, to): an event belongs to the
 *   window when its timestamp satisfies `ts >= from && ts < to`.
 * - Presets cover the last N days INCLUDING the running day, so 7d spans
 *   exactly 7 UTC days ending at the end of today.
 * - The comparison window is the immediately preceding interval of identical
 *   length, ending exactly at `from` — no overlap, no double-counting.
 * - The functions are pure in `now` so tests can freeze time deterministically.
 */

export type AdminRangePreset = '7d' | '30d' | '90d' | 'custom'

/** 'YYYY-MM-DD' entries from the custom-range inputs. */
export interface AdminCustomRange {
  from: string
  to: string
}

export interface AdminRange {
  /** Inclusive window start (epoch ms). */
  fromMs: number
  /** Exclusive window end (epoch ms). */
  toMs: number
  /** Previous equivalent window for period-over-period comparison. */
  prevFromMs: number
  /** Exclusive end of the previous window (= fromMs, no overlap). */
  prevToMs: number
  /** Whole days in the window. */
  spanDays: number
  /** Human label for headers and tooltips. */
  label: string
}

/** Result shape: when `ok` is false, `error` carries the message and
 *  `range` is null. (A plain shape — no discriminated-union narrowing — so
 *  every consumer site stays simple and TS-7-proof.) */
export interface ResolvedAdminRange {
  ok: boolean
  range: AdminRange | null
  error: string | null
}

const DAY_MS = 86_400_000
export const ADMIN_MAX_SPAN_DAYS = 366

const dayStart = (ms: number): number => Math.floor(ms / DAY_MS) * DAY_MS

const startOfTodayUtc = (now: Date): number => dayStart(now.getTime())

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/** Parse a 'YYYY-MM-DD' input as UTC midnight epoch ms, or null when invalid. */
export const parseUtcDay = (day: string): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const ms = Date.parse(`${day}T00:00:00.000Z`)
  return Number.isFinite(ms) ? ms : null
}

const utcFromIso = (ms: number): string => new Date(ms).toISOString()

const fixed = (fromMs: number, toMs: number, label: string): AdminRange => {
  const spanDays = Math.round((toMs - fromMs) / DAY_MS)
  const prevToMs = fromMs
  const prevFromMs = fromMs - (toMs - fromMs)
  return { fromMs, toMs, prevFromMs, prevToMs, spanDays, label }
}

/**
 * Resolve a preset or custom selection to concrete UTC windows.
 * Must be kept consistent with the server's identical validation.
 */
export const resolveAdminRange = (
  preset: AdminRangePreset,
  custom: AdminCustomRange | null,
  now: Date = new Date(),
): ResolvedAdminRange => {
  const todayStart = startOfTodayUtc(now)
  const endOfToday = todayStart + DAY_MS

  switch (preset) {
    case '7d':
      return { ok: true, range: fixed(todayStart - 6 * DAY_MS, endOfToday, 'Last 7 days'), error: null }
    case '30d':
      return { ok: true, range: fixed(todayStart - 29 * DAY_MS, endOfToday, 'Last 30 days'), error: null }
    case '90d':
      return { ok: true, range: fixed(todayStart - 89 * DAY_MS, endOfToday, 'Last 90 days'), error: null }
    case 'custom': {
      if (!custom || !custom.from || !custom.to) {
        return { ok: false, range: null, error: 'Choose a start and end date for the custom range.' }
      }
      const from = parseUtcDay(custom.from)
      const to = parseUtcDay(custom.to)
      if (from == null || to == null) {
        return { ok: false, range: null, error: 'Enter two valid dates.' }
      }
      if (to < from) {
        return { ok: false, range: null, error: 'The end date cannot be before the start date.' }
      }
      const spanDays = Math.round((to + DAY_MS - from) / DAY_MS)
      if (spanDays > ADMIN_MAX_SPAN_DAYS) {
        return { ok: false, range: null, error: `Custom ranges are limited to ${ADMIN_MAX_SPAN_DAYS} days.` }
      }
      const range = fixed(from, to + DAY_MS, `${custom.from} – ${custom.to}`)
      return { ok: true, range, error: null }
    }
  }
}

/** Query-string payload for /api/admin/overview (client and server agree on ISO). */
export const rangeQuery = (range: AdminRange): { from: string; to: string; prevFrom: string; prevTo: string } => ({
  from: utcFromIso(range.fromMs),
  to: utcFromIso(range.toMs),
  prevFrom: utcFromIso(range.prevFromMs),
  prevTo: utcFromIso(range.prevToMs),
})

/** Stable dependency key for fetch effects. */
export const rangeKey = (range: AdminRange): string => `${range.fromMs}-${range.toMs}`

export const formatAdminDay = (isoDayString: string): string =>
  new Date(`${isoDayString}T12:00:00.000Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export { isoDay }
