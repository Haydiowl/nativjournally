import type { Trade } from '../data/trades'

export type ShellDateMode = 'closed' | 'opened'
export type ShellCloseType = 'all' | 'open' | 'closed'

export interface ShellFilters {
  portfolio: string
  symbolsInclude: string[]
  symbolsExclude: string[]
  sides: Array<'buy' | 'sell'>
  closeType: ShellCloseType
  leverageMin: string
  leverageMax: string
  leverageExMin: string
  leverageExMax: string
  years: number[]
  months: number[]
  weekdays: number[]
  timeFrom: string
  timeTo: string
  strategiesInclude: string[]
  strategiesExclude: string[]
  tagsInclude: string[]
  tagsExclude: string[]
  mistakesInclude: string[]
  mistakesExclude: string[]
  dateFrom: string
  dateTo: string
  dateMode: ShellDateMode
}

export const DEFAULT_PORTFOLIO = 'Default Portfolio'
export const ALL_PORTFOLIOS = 'all'

export const defaultShellFilters: ShellFilters = {
  portfolio: DEFAULT_PORTFOLIO,
  symbolsInclude: [],
  symbolsExclude: [],
  sides: [],
  closeType: 'all',
  leverageMin: '',
  leverageMax: '',
  leverageExMin: '',
  leverageExMax: '',
  years: [],
  months: [],
  weekdays: [],
  timeFrom: '',
  timeTo: '',
  strategiesInclude: [],
  strategiesExclude: [],
  tagsInclude: [],
  tagsExclude: [],
  mistakesInclude: [],
  mistakesExclude: [],
  dateFrom: '',
  dateTo: '',
  dateMode: 'closed',
}

/** Portfolio a trade belongs to — trades without one live in the default portfolio. */
export const tradePortfolio = (t: Trade): string => t.portfolio ?? DEFAULT_PORTFOLIO

/** Minimal registry shape (avoids a store import cycle). */
export interface PortfolioRef {
  id: string
  name: string
}

/**
 * Phase 3 — resolve a user-selected portfolio name against the LIVE registry
 * by stable id-bearing record. Returns null when the name matches nothing,
 * so callers must handle invalid/deleted portfolios explicitly instead of
 * silently falling back to another portfolio.
 */
export const resolvePortfolioAccount = (
  portfolios: PortfolioRef[],
  name: string
): PortfolioRef | null =>
  portfolios.find(p => p.name === name) ?? null

/**
 * Stable identifier for a trade's portfolio: the persisted id when present,
 * otherwise resolved by name against the live registry, otherwise the
 * default portfolio id. Never guesses — unknown names yield null.
 */
export const resolveTradePortfolioId = (
  t: Trade,
  portfolios: PortfolioRef[],
  defaultId = 'default'
): string | null => {
  if (t.portfolioId) return t.portfolioId
  if (!t.portfolio) return defaultId
  return resolvePortfolioAccount(portfolios, t.portfolio)?.id ?? null
}

/**
 * Phase 3 — initial portfolio for logging flows. Prefers the active shell
 * portfolio when it names a live account, then the user's default portfolio
 * setting, then the Default Portfolio account. Never returns a name that
 * isn't in the registry (unless the registry itself is empty).
 */
export const defaultLogPortfolio = (
  portfolios: PortfolioRef[],
  shellPortfolio: string,
  settingsDefault: string
): string => {
  if (shellPortfolio !== ALL_PORTFOLIOS && portfolios.some(p => p.name === shellPortfolio)) {
    return shellPortfolio
  }
  if (portfolios.some(p => p.name === settingsDefault)) return settingsDefault
  return portfolios.find(p => p.name === DEFAULT_PORTFOLIO)?.name ?? portfolios[0]?.name ?? DEFAULT_PORTFOLIO
}

export const portfolioOptions = (
  trades: Trade[],
  accounts?: { name: string; color?: string }[]
): { value: string; label: string; count: number }[] => {
  const counts = new Map<string, number>()
  for (const t of trades) {
    const p = tradePortfolio(t)
    counts.set(p, (counts.get(p) ?? 0) + 1)
  }
  // Include accounts that have no trades yet so empty portfolios stay selectable.
  for (const a of accounts ?? []) {
    if (!counts.has(a.name)) counts.set(a.name, 0)
  }
  const options = Array.from(counts.entries())
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
  return [{ value: ALL_PORTFOLIOS, label: 'All portfolios', count: trades.length }, ...options]
}

const num = (v: string): number => {
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : NaN
}

const inTimeRange = (time: string, from: string, to: string): boolean => {
  if (!from && !to) return true
  const lo = from || '00:00'
  const hi = to || '23:59'
  if (lo <= hi) return time >= lo && time <= hi
  // Overnight window, e.g. 22:00 -> 04:00
  return time >= lo || time <= hi
}

/**
 * Shell-level (global) predicate. Facets the trade model does not carry
 * (leverage, intraday time on legacy trades) never exclude the trade —
 * they only constrain trades that actually have the attribute.
 */
export const matchesShellFilters = (t: Trade, f: ShellFilters): boolean => {
  if (f.portfolio !== ALL_PORTFOLIOS && tradePortfolio(t) !== f.portfolio) return false

  const sym = t.symbol.toUpperCase()
  if (f.symbolsInclude.length > 0 && !f.symbolsInclude.some(s => s.toUpperCase() === sym)) return false
  if (f.symbolsExclude.length > 0 && f.symbolsExclude.some(s => s.toUpperCase() === sym)) return false

  if (f.sides.length > 0 && !f.sides.includes(t.side)) return false

  if (f.closeType === 'open' && t.status !== 'open') return false
  if (f.closeType === 'closed' && t.status !== 'closed') return false

  if (t.leverage != null) {
    const min = num(f.leverageMin)
    const max = num(f.leverageMax)
    if (!Number.isNaN(min) && t.leverage < min) return false
    if (!Number.isNaN(max) && t.leverage > max) return false
    const exMin = num(f.leverageExMin)
    const exMax = num(f.leverageExMax)
    if (!Number.isNaN(exMin) || !Number.isNaN(exMax)) {
      const lo = Number.isNaN(exMin) ? -Infinity : exMin
      const hi = Number.isNaN(exMax) ? Infinity : exMax
      if (t.leverage >= lo && t.leverage <= hi) return false
    }
  }

  const d = new Date(`${t.date}T12:00:00`)
  if (f.years.length > 0 && !f.years.includes(d.getFullYear())) return false
  if (f.months.length > 0 && !f.months.includes(d.getMonth())) return false
  if (f.weekdays.length > 0 && !f.weekdays.includes(d.getDay())) return false

  if ((f.timeFrom || f.timeTo) && t.time && !inTimeRange(t.time, f.timeFrom, f.timeTo)) return false

  if (f.strategiesInclude.length > 0 && !f.strategiesInclude.includes(t.strategy)) return false
  if (f.strategiesExclude.length > 0 && f.strategiesExclude.includes(t.strategy)) return false

  if (f.tagsInclude.length > 0 && !f.tagsInclude.some(tag => t.tags.includes(tag))) return false
  if (f.tagsExclude.length > 0 && f.tagsExclude.some(tag => t.tags.includes(tag))) return false

  if (f.mistakesInclude.length > 0 && !f.mistakesInclude.some(m => t.mistakes.includes(m))) return false
  if (f.mistakesExclude.length > 0 && f.mistakesExclude.some(m => t.mistakes.includes(m))) return false

  if (f.dateFrom || f.dateTo) {
    if (f.dateMode === 'closed' && t.status !== 'closed') return false
    if (f.dateFrom && t.date < f.dateFrom) return false
    if (f.dateTo && t.date > f.dateTo) return false
  }

  return true
}

export const applyShellFilters = (trades: Trade[], f: ShellFilters): Trade[] =>
  trades.filter(t => matchesShellFilters(t, f))

/** Number of active shell filter groups — shown as the badge on the Filter button. */
export const countShellFilters = (f: ShellFilters, defaultPortfolio = DEFAULT_PORTFOLIO): number => {
  let n = 0
  if (f.portfolio !== defaultPortfolio) n += 1
  if (f.symbolsInclude.length > 0 || f.symbolsExclude.length > 0) n += 1
  if (f.sides.length > 0) n += 1
  if (f.closeType !== 'all') n += 1
  if (f.leverageMin || f.leverageMax || f.leverageExMin || f.leverageExMax) n += 1
  if (f.years.length > 0 || f.months.length > 0 || f.weekdays.length > 0 || f.timeFrom || f.timeTo) n += 1
  if (
    f.strategiesInclude.length > 0 || f.strategiesExclude.length > 0 ||
    f.tagsInclude.length > 0 || f.tagsExclude.length > 0 ||
    f.mistakesInclude.length > 0 || f.mistakesExclude.length > 0
  ) n += 1
  if (f.dateFrom || f.dateTo) n += 1
  return n
}

export interface DatePreset {
  id: string
  label: string
}

export const DATE_PRESETS: DatePreset[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'last30', label: 'Last 30 days' },
  { id: 'lastMonth', label: 'Last Month' },
  { id: 'quarter', label: 'This Quarter' },
  { id: 'ytd', label: 'Year to Date' },
]

const iso = (d: Date): string => d.toISOString().slice(0, 10)

export const presetRange = (id: string, now = new Date()): { from: string; to: string } => {
  const today = iso(now)
  const startOfWeek = new Date(now)
  startOfWeek.setDate(now.getDate() - ((now.getDay() + 6) % 7))
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const last30 = new Date(now)
  last30.setDate(now.getDate() - 29)
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0)
  const quarterStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1)
  const yearStart = new Date(now.getFullYear(), 0, 1)
  switch (id) {
    case 'today': return { from: today, to: today }
    case 'week': return { from: iso(startOfWeek), to: today }
    case 'month': return { from: iso(startOfMonth), to: today }
    case 'last30': return { from: iso(last30), to: today }
    case 'lastMonth': return { from: iso(lastMonthStart), to: iso(lastMonthEnd) }
    case 'quarter': return { from: iso(quarterStart), to: today }
    case 'ytd': return { from: iso(yearStart), to: today }
    default: return { from: '', to: '' }
  }
}

const DATE_PREFS_KEY = 'nativjournal:shellDatePrefs'

export const loadDatePrefs = (): Partial<Pick<ShellFilters, 'dateFrom' | 'dateTo' | 'dateMode'>> => {
  try {
    const raw = localStorage.getItem(DATE_PREFS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Partial<Pick<ShellFilters, 'dateFrom' | 'dateTo' | 'dateMode'>>
    return {
      ...(typeof parsed.dateFrom === 'string' ? { dateFrom: parsed.dateFrom } : {}),
      ...(typeof parsed.dateTo === 'string' ? { dateTo: parsed.dateTo } : {}),
      ...(parsed.dateMode === 'closed' || parsed.dateMode === 'opened' ? { dateMode: parsed.dateMode } : {}),
    }
  } catch {
    return {}
  }
}

export const saveDatePrefs = (prefs: Pick<ShellFilters, 'dateFrom' | 'dateTo' | 'dateMode'>): void => {
  try {
    localStorage.setItem(DATE_PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // Storage unavailable — preferences simply won't persist.
  }
}
