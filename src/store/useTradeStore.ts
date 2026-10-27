import { create } from 'zustand'
import { initialTrades, type Trade } from '../data/trades'
import { deriveTitle, migratedEntryId, journalPlainText, type JournalEntry, type JournalSection } from '../data/journal'
import { defaultShellFilters, loadDatePrefs, type ShellFilters } from './shellFilters'
import { withDerivedPnl } from '../lib/pnl'
import { trackEvent } from '../lib/analytics/track'
import type { CurrencyCode } from '../lib/positionCalculator/types'
import {
  canTransition as canTransitionExperiment,
  nextEdgeId,
  type Experiment,
  type ExperimentInput,
  type ExperimentStatus,
  type WeeklyReview,
  type WeeklyReviewInput,
} from '../data/experiments'

export interface Notification {
  id: string
  title: string
  description?: string
  type: 'info' | 'success' | 'warning' | 'error'
  read: boolean
  timestamp: string
}

export interface UserProfile {
  name: string
  email: string
  role: string
  avatar?: string
}

export interface AppSettings {
  weekStartsOn: 0 | 1
  defaultPortfolio: string
  pageSize: number
  notifyTrades: boolean
  notifyAlerts: boolean
}

const SETTINGS_KEY = 'nativjournal:settings'
const USER_KEY = 'nativjournal:user'

const defaultSettings: AppSettings = {
  weekStartsOn: 1,
  defaultPortfolio: 'Default Portfolio',
  pageSize: 10,
  notifyTrades: true,
  notifyAlerts: true,
}

const defaultUser: UserProfile = {
  name: 'Alex Trader',
  email: 'alex@monovies.com',
  role: 'Premium',
}

const loadStored = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return { ...fallback, ...(JSON.parse(raw) as Partial<T>) }
  } catch {
    return fallback
  }
}

const persist = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage unavailable — settings simply won't persist.
  }
}

export interface PortfolioAccount {
  id: string
  name: string
  color: string
  createdAt: string
  startingBalance: number
  /**
   * Phase 2 (preferred currency): the currency this portfolio's numbers are
   * presented in. Absent on older records, which read as USD — the
   * denomination every stored amount already uses — so nothing changes for
   * existing portfolios until the user picks otherwise. The stored numbers
   * themselves are never rewritten by a currency change.
   */
  currency?: CurrencyCode
}

/** Initial default balance for newly created portfolios (Correction Phase 4).
 *  Applied only when the user doesn't enter a balance, and as the
 *  backward-compatible fallback for stored portfolios that predate the field.
 *  Never overwrites a portfolio that already has a saved balance. */
export const DEFAULT_STARTING_BALANCE = 100000

/** Upper bound for a portfolio account balance — guards against typos such
 *  as an extra zero while still allowing realistically large accounts. */
export const MAX_PORTFOLIO_BALANCE = 1_000_000_000_000

/** Returns the balance when it is a valid positive amount within bounds,
 *  otherwise null. Used by the portfolio forms and store writes so a bad
 *  value can never replace a saved balance. */
export const normalizeStartingBalance = (v: unknown): number | null => {
  const n =
    typeof v === 'number'
      ? v
      : typeof v === 'string' && v.trim() !== ''
        ? Number(v)
        : NaN
  if (!Number.isFinite(n) || n <= 0 || n > MAX_PORTFOLIO_BALANCE) return null
  return n
}

export type GoalStatus = 'active' | 'completed' | 'archived'

export type GoalType = 'fiat' | 'percent'

export interface ProfitGoal {
  id: string
  title: string
  type: GoalType
  /** Fiat amount, or percentage points when `type` is `percent`. */
  target: number
  startBalance: number
  status: GoalStatus
  /** ISO date (yyyy-mm-dd). */
  startDate: string
  /** ISO date or null for an open-ended goal. */
  endDate: string | null
  createdAt: string
  completedAt: string | null
}

export type NewProfitGoal = Omit<ProfitGoal, 'id' | 'createdAt' | 'completedAt' | 'status'> & {
  status?: GoalStatus
}

export const isoToday = (): string => new Date().toISOString().slice(0, 10)

/** Target expressed as a money amount for either goal type. */
export const goalTargetAmount = (goal: ProfitGoal): number =>
  goal.type === 'fiat' ? goal.target : (Math.abs(goal.startBalance) * goal.target) / 100

export const goalTargetLabel = (goal: ProfitGoal): string =>
  goal.type === 'fiat'
    ? `$${goal.target.toFixed(goal.target % 1 === 0 ? 0 : 2)}`
    : `${goal.target}% target`

/** Progress 0..1 of `pnl` toward the goal target (clamped, never negative). */
export const goalProgress = (goal: ProfitGoal, pnl: number): number => {
  const target = goalTargetAmount(goal)
  if (target <= 0) return 0
  return Math.min(1, Math.max(0, pnl / target))
}

export const selectActiveGoal = (goals: ProfitGoal[]): ProfitGoal | null =>
  goals.find(g => g.status === 'active') ?? null

let goalIdCounter = 0
export const nextGoalId = (): string =>
  `${Date.now().toString(36)}-${(goalIdCounter++).toString(36)}-${Math.floor(Math.random() * 1296).toString(36)}`

export interface ReminderItem {
  id: string
  text: string
  done: boolean
}

export interface ReminderList {
  id: string
  name: string
  items: ReminderItem[]
}

export const DEFAULT_PORTFOLIO_ID = 'default'

export type AlertTrigger = 'above' | 'below'
export type AlertFrequency = 'once' | 'everytime'

export interface PriceAlert {
  id: string
  pair: string
  trigger: AlertTrigger
  price: number
  frequency: AlertFrequency
  notes: string
  active: boolean
  createdAt: string
  /** Phase 5 §8 — explicit lifecycle. `active` above is mirrored from this. */
  status?: import('../lib/alertEngine').AlertStatus
  /** Last price observed for this pair; persisted so crossings survive reloads. */
  lastPrice?: number
  /** ISO timestamp of the moment the alert fired. */
  triggeredAt?: string
  updatedAt?: string
}

const initialPortfolios: PortfolioAccount[] = [
  { id: DEFAULT_PORTFOLIO_ID, name: 'Default Portfolio', color: '#3B82F6', createdAt: '2024-01-01T00:00:00.000Z', startingBalance: DEFAULT_STARTING_BALANCE },
]

const initialReminderLists: ReminderList[] = [
  {
    id: 'default',
    name: 'default',
    items: [
      { id: 'r1', text: "Don't risk more than 1% per trade", done: false },
      { id: 'r2', text: 'Follow all your rules, otherwise do not take the trade', done: false },
    ],
  },
]

interface TradeStore {
  trades: Trade[]
  /** Phase 3 — the rebuilt Journal's own entries. */
  journalEntries: JournalEntry[]
  addJournalEntry: (entry: Omit<JournalEntry, 'id' | 'createdAt' | 'updatedAt'>) => JournalEntry
  updateJournalEntry: (id: string, updates: Partial<Omit<JournalEntry, 'id' | 'createdAt'>>) => void
  deleteJournalEntry: (id: string) => void
  addTrade: (trade: Omit<Trade, 'id'>) => void
  updateTrade: (id: string, updates: Partial<Trade>) => void
  deleteTrade: (id: string) => void
  selectedTrade: Trade | null
  setSelectedTrade: (trade: Trade | null) => void
  filter: string
  setFilter: (filter: string) => void
  searchQuery: string
  setSearchQuery: (query: string) => void
  shellFilters: ShellFilters
  setShellFilters: (patch: Partial<ShellFilters>) => void
  resetShellFilters: () => void
  portfolios: PortfolioAccount[]
  addPortfolio: (name: string, color: string, startingBalance?: number, currency?: CurrencyCode) => PortfolioAccount | null
  renamePortfolio: (id: string, name: string, color: string, startingBalance?: number, currency?: CurrencyCode) => boolean
  deletePortfolio: (id: string) => number
  updatePortfolio: (id: string, updates: Partial<PortfolioAccount>) => void
  goals: ProfitGoal[]
  addGoal: (goal: NewProfitGoal) => ProfitGoal | null
  updateGoal: (id: string, updates: Partial<Omit<ProfitGoal, 'id' | 'createdAt'>>) => boolean
  deleteGoal: (id: string) => boolean
  setGoalStatus: (id: string, status: GoalStatus) => boolean
  /** Phase 5 (My Edge) — improvement experiments. History is append-only. */
  experiments: Experiment[]
  addExperiment: (input: ExperimentInput, baseline: Experiment['baseline']) => Experiment
  updateExperiment: (id: string, updates: Partial<Omit<Experiment, 'id' | 'createdAt' | 'history' | 'status'>>) => boolean
  /** Status changes go through here so every transition is recorded. */
  setExperimentStatus: (id: string, to: ExperimentStatus, note?: string) => boolean
  deleteExperiment: (id: string) => boolean
  /** Phase 5 (My Edge) — saved weekly reviews (frozen snapshots). */
  reviews: WeeklyReview[]
  saveReview: (input: WeeklyReviewInput) => WeeklyReview
  updateReview: (id: string, updates: Partial<Pick<WeeklyReview, 'notes' | 'journalEntryId'>>) => boolean
  deleteReview: (id: string) => boolean
  reminderLists: ReminderList[]
  addReminderList: (name: string) => ReminderList | null
  addReminder: (listId: string, text: string) => void
  deleteReminder: (listId: string, itemId: string) => void
  toggleReminder: (listId: string, itemId: string) => void
  editReminder: (listId: string, itemId: string, text: string) => void
  moveReminder: (listId: string, itemId: string, toIndex: number) => void
  alerts: PriceAlert[]
  addAlert: (alert: Omit<PriceAlert, 'id' | 'createdAt' | 'active'>) => void
  updateAlert: (id: string, updates: Partial<PriceAlert>) => void
  deleteAlert: (id: string) => void
  toggleAlert: (id: string) => void
  /** Phase 5 §8 — re-arm a triggered/disabled alert so it can fire again. */
  resetAlert: (id: string) => void
  /** Apply engine results: advance lastPrice, mark fired alerts triggered. */
  applyAlertTick: (updates: { id: string; lastPrice: number }[], firedIds: string[], at: string) => void
  notifications: Notification[]
  addNotification: (notification: Omit<Notification, 'id'>) => void
  markNotificationRead: (id: string) => void
  markAllNotificationsRead: () => void
  clearNotifications: () => void
  user: UserProfile
  setUser: (user: UserProfile) => void
  settings: AppSettings
  updateSettings: (patch: Partial<AppSettings>) => void
  sidebarCollapsed: boolean
  setSidebarCollapsed: (collapsed: boolean) => void
  mobileMenuOpen: boolean
  setMobileMenuOpen: (open: boolean) => void
  /** Part 17: Log Trade is an overlay over the active screen, not a route. */
  /** Phase 1 §1 — the single Journal entry dialog, openable from any screen. */
  journalEntryOpen: boolean
  journalEntrySection: JournalSection
  /** Entry being edited, or null when composing a new one. */
  journalEntryTarget: JournalEntry | null
  /** Trade a NEW entry should link to (Edit Trade → Journal). */
  journalEntryTradeId: string | null
  openJournalEntry: (
    section?: JournalSection,
    entry?: JournalEntry | null,
    tradeId?: string
  ) => void
  closeJournalEntry: () => void

  logTradeOpen: boolean
  logTradeTab: LogTradeTab
  openLogTrade: (tab?: LogTradeTab) => void
  closeLogTrade: () => void
  setLogTradeTab: (tab: LogTradeTab) => void
  /** Part 16: persistent Manual Entry presets (multiple). */
  presets: ManualPreset[]
  savePreset: (name: string, values: Record<string, string>) => void
  deletePreset: (id: string) => void
}

const initialNotifications: Notification[] = [
  {
    id: 'n1',
    title: 'Trade Closed',
    description: 'AAPL position closed with +$680.00 profit',
    type: 'success',
    read: false,
    timestamp: '2024-01-15T10:30:00Z',
  },
  {
    id: 'n2',
    title: 'New Trade Added',
    description: 'TSLA sell order executed',
    type: 'info',
    read: false,
    timestamp: '2024-01-14T09:15:00Z',
  },
  {
    id: 'n3',
    title: 'Strategy Alert',
    description: 'Momentum strategy win rate dropped below 50%',
    type: 'warning',
    read: true,
    timestamp: '2024-01-13T14:00:00Z',
  },
]

/**
 * Effective status of an alert. Alerts written before Phase 5 have no `status`,
 * so `active` is the fallback — a legacy inactive alert reads as `disabled`.
 */
export const alertStatus = (a: PriceAlert): import('../lib/alertEngine').AlertStatus => {
  if (a.status) return a.status
  return a.active ? 'active' : 'disabled'
}

const DATA_KEY = 'nativjournal:data:v1'

/** Part 16: a saved Manual Entry preset holds the reusable setup fields only. */
export interface ManualPreset {
  id: string
  name: string
  values: Record<string, string>
}

const PRESETS_KEY = 'nativjournal:manualPresets'

const loadPresets = (): ManualPreset[] => {
  try {
    const raw = localStorage.getItem(PRESETS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string' && p.values && typeof p.values === 'object')
  } catch {
    return []
  }
}

const persistPresets = (presets: ManualPreset[]): void => {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets))
  } catch {
    // Storage unavailable — presets stay for this session only.
  }
}

/** Part 18: the three top-level Log Trade tabs. */
export type LogTradeTab = 'manual' | 'imports' | 'broker'

/** Sub-flows available under the Imports tab (Part 19). */
export type LogTradeImportTab = 'csv' | 'screenshot'

/** Legacy single-goal snapshot (`profitGoal`) predates the goals list. It is
 *  carried forward as one active goal so no user loses a saved target. */
type LegacyPersistedData = Partial<PersistedData> & {
  profitGoal?: {
    type?: GoalType
    target?: number
    startBalance?: number
    createdAt?: string
  } | null
}

const migrateGoals = (parsed: LegacyPersistedData): ProfitGoal[] => {
  const today = isoToday()
  if (Array.isArray(parsed.goals)) {
    return parsed.goals
      .filter(g => g && typeof g.target === 'number' && Number.isFinite(g.target))
      .map((g, i) => ({
        id: typeof g.id === 'string' && g.id ? g.id : `legacy-${i}`,
        title: typeof g.title === 'string' && g.title.trim() ? g.title : 'Profit goal',
        type: g.type === 'percent' ? 'percent' : 'fiat',
        target: g.target,
        startBalance: typeof g.startBalance === 'number' ? g.startBalance : 0,
        status: g.status === 'completed' || g.status === 'archived' ? g.status : 'active',
        startDate: typeof g.startDate === 'string' && g.startDate ? g.startDate : today,
        endDate: typeof g.endDate === 'string' && g.endDate ? g.endDate : null,
        createdAt: typeof g.createdAt === 'string' ? g.createdAt : new Date().toISOString(),
        completedAt: typeof g.completedAt === 'string' ? g.completedAt : null,
      }))
  }
  const legacy = parsed.profitGoal
  if (!legacy || typeof legacy.target !== 'number' || !Number.isFinite(legacy.target)) return []
  return [{
    id: nextGoalId(),
    title: legacy.type === 'percent' ? 'Percentage profit goal' : 'Profit goal',
    type: legacy.type === 'percent' ? 'percent' : 'fiat',
    target: legacy.target,
    startBalance: typeof legacy.startBalance === 'number' ? legacy.startBalance : 0,
    status: 'active',
    startDate: today,
    endDate: null,
    createdAt: legacy.createdAt ?? new Date().toISOString(),
    completedAt: null,
  }]
}

interface PersistedData {
  trades: Trade[]
  portfolios: PortfolioAccount[]
  alerts: PriceAlert[]
  notifications: Notification[]
  goals: ProfitGoal[]
  reminderLists: ReminderList[]
  /** Phase 3 — absent in snapshots written before the Journal rebuild. */
  journalEntries: JournalEntry[]
  /** Phase 5 (My Edge) — absent before experiments/reviews existed. */
  experiments: Experiment[]
  reviews: WeeklyReview[]
}

/** Shape guard: malformed records are dropped, valid ones pass through. */
const sanitiseExperiments = (raw: unknown): Experiment[] => {
  if (!Array.isArray(raw)) return []
  const STATUSES: ExperimentStatus[] = ['planned', 'active', 'paused', 'completed', 'abandoned']
  return raw.filter((e): e is Experiment =>
    !!e && typeof e === 'object' &&
    typeof (e as Experiment).id === 'string' &&
    typeof (e as Experiment).name === 'string').map(e => ({
    ...e,
    status: STATUSES.includes(e.status) ? e.status : 'planned',
    history: Array.isArray(e.history) ? e.history : [],
  }))
}

const sanitiseReviews = (raw: unknown): WeeklyReview[] => {
  if (!Array.isArray(raw)) return []
  return raw.filter((e): e is WeeklyReview =>
    !!e && typeof e === 'object' &&
    typeof (e as WeeklyReview).id === 'string' &&
    typeof (e as WeeklyReview).weekStart === 'string')
}

/**
 * Phase 3 §6 — carry existing trade notes into the rebuilt Journal.
 *
 * Runs on load and is idempotent: entries are keyed by their source trade id, so
 * re-running it never duplicates anything. Trade notes themselves are left
 * untouched.
 */
const migrateJournalEntries = (
  existing: JournalEntry[],
  trades: Trade[],
): JournalEntry[] => {
  const byId = new Map(existing.map(e => [e.id, e]))
  for (const trade of trades) {
    const content = trade.notes ?? ''
    if (journalPlainText(content).length === 0) continue
    const id = migratedEntryId(trade.id)
    if (byId.has(id)) continue
    const stamp = `${trade.date}T00:00:00.000Z`
    byId.set(id, {
      id,
      section: 'post-trade',
      title: `${trade.symbol} · ${trade.date}${trade.strategy ? ` · ${trade.strategy}` : ''}`,
      content,
      date: trade.date,
      tradeId: trade.id,
      tags: Array.isArray(trade.tags) ? trade.tags : [],
      createdAt: stamp,
      updatedAt: stamp,
      migratedFromTrade: true,
      images: [],
    })
  }
  return Array.from(byId.values())
}

/** Shape guard so one malformed entry can't discard the rest of the journal. */
const sanitiseJournalEntries = (raw: unknown): JournalEntry[] => {
  if (!Array.isArray(raw)) return []
  return raw.filter((e): e is JournalEntry =>
    !!e && typeof e === 'object' &&
    typeof (e as JournalEntry).id === 'string' &&
    typeof (e as JournalEntry).content === 'string')
    .map(e => ({
      ...e,
      section: e.section === 'pre-trade' ? 'pre-trade' : 'post-trade',
      title: typeof e.title === 'string' && e.title.trim() ? e.title : deriveTitle(e.content),
      date: typeof e.date === 'string' && e.date ? e.date : new Date().toISOString().slice(0, 10),
      tags: Array.isArray(e.tags) ? e.tags : [],
      createdAt: e.createdAt ?? new Date().toISOString(),
      updatedAt: e.updatedAt ?? e.createdAt ?? new Date().toISOString(),
      // Phase 2: both fields are optional. Entries without them stay valid —
      // default to an empty list only if the key exists but is malformed.
      images: Array.isArray(e.images)
        ? e.images.filter(i => i && typeof i.id === 'string')
        : [],
      templateId: typeof e.templateId === 'string' ? e.templateId : undefined,
    }))
}

/** Snapshot persisted to localStorage. Screenshot blob URLs die with the
 *  session, so images are stripped — everything else round-trips exactly. */
const loadPersistedData = (): PersistedData | null => {
  try {
    const raw = localStorage.getItem(DATA_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PersistedData>
    if (
      !Array.isArray(parsed.trades) ||
      !Array.isArray(parsed.portfolios) ||
      !Array.isArray(parsed.alerts) ||
      !Array.isArray(parsed.notifications)
    ) return null
    if (parsed.portfolios.length === 0) return null
    const portfolios = parsed.portfolios.map(p => ({
      ...p,
      // Backward-compatible hydration (Correction Phase 4): stored balances are
      // kept as-is; only portfolios missing/invalid in the field fall back to
      // the default. Never rewrites a saved balance.
      startingBalance: normalizeStartingBalance(p.startingBalance) ?? DEFAULT_STARTING_BALANCE,
    }))
    const lists = Array.isArray(parsed.reminderLists) ? parsed.reminderLists : []
    return {
      trades: parsed.trades,
      portfolios,
      alerts: parsed.alerts,
      notifications: parsed.notifications.slice(0, 50),
      goals: migrateGoals(parsed),
      journalEntries: migrateJournalEntries(
        sanitiseJournalEntries((parsed as { journalEntries?: unknown }).journalEntries),
        parsed.trades,
      ),
      experiments: sanitiseExperiments((parsed as { experiments?: unknown }).experiments),
      reviews: sanitiseReviews((parsed as { reviews?: unknown }).reviews),
      reminderLists: lists.length > 0
        ? lists.map(l => ({
            ...l,
            items: (Array.isArray(l.items) ? l.items : []).map(i => ({ ...i, done: i.done === true })),
          }))
        : initialReminderLists,
    }
  } catch {
    return null
  }
}

const persistedData = typeof localStorage !== 'undefined' ? loadPersistedData() : null

/** Monotonic suffix so bulk imports in the same millisecond still get unique ids. */
let tradeIdCounter = 0
export const nextTradeId = (): string =>
  `${Date.now().toString()}-${(tradeIdCounter++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`

export const useTradeStore = create<TradeStore>((set, get) => ({
  // Correction Phase 3: every trade entering the store — persisted, seeded, or
  // newly created — has its derived pnl/pnlPercent recomputed by the central
  // P&L service (`src/lib/pnl.ts`). Input fields are never modified. This
  // corrects historically mis-computed figures (e.g. forex trades calculated
  // with the unit-blind share formula) without touching entry/exit/size data.
  trades: (persistedData?.trades ?? initialTrades).map(withDerivedPnl),
  journalEntries: persistedData?.journalEntries ?? migrateJournalEntries([], initialTrades),
  addJournalEntry: (entry) => {
    const now = new Date().toISOString()
    const next: JournalEntry = { ...entry, id: nextTradeId(), createdAt: now, updatedAt: now }
    set((state) => ({ journalEntries: [next, ...state.journalEntries] }))
    trackEvent('journal_entry_created')
    return next
  },
  updateJournalEntry: (id, updates) => set((state) => ({
    journalEntries: state.journalEntries.map(e =>
      e.id === id ? { ...e, ...updates, updatedAt: new Date().toISOString() } : e),
  })),
  deleteJournalEntry: (id) => set((state) => ({
    journalEntries: state.journalEntries.filter(e => e.id !== id),
  })),
  addTrade: (trade) => {
    // Phase 5 §6: alert evaluation moved out of addTrade into the crossing
    // engine (`src/lib/alertEngine.ts`), driven by `useAlertEngine`. The old
    // code here compared `entryPrice >= alert.price`, which is an inequality
    // test, not a crossing test — it re-fired on every trade once the level was
    // met. Firing here as well would also double-notify alongside the engine,
    // so alerts are untouched here and the trade is simply added.
    // Phase 3: the central service owns pnl/pnlPercent; flow-level formulas
    // are advisory previews only and never the stored truth.
    const newTrade = withDerivedPnl({ ...trade, id: nextTradeId() })
    set((state) => ({ trades: [newTrade, ...state.trades] }))
    // Phase 4: one product event per real trade creation (manual, CSV,
    // broker-sync or screenshot — all are honestly "a trade was created").
    trackEvent('trade_created')
  },
  updateTrade: (id, updates) => set((state) => ({
    trades: state.trades.map((t) => (t.id === id ? withDerivedPnl({ ...t, ...updates }) : t)),
  })),
  deleteTrade: (id) => {
    set((state) => ({
      trades: state.trades.filter((t) => t.id !== id),
      selectedTrade: null,
    }))
    trackEvent('trade_deleted')
  },
  selectedTrade: null,
  setSelectedTrade: (trade) => set({ selectedTrade: trade }),
  filter: 'all',
  setFilter: (filter) => set({ filter }),
  searchQuery: '',
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  shellFilters: {
    ...defaultShellFilters,
    portfolio: loadStored<AppSettings>(SETTINGS_KEY, defaultSettings).defaultPortfolio,
    ...loadDatePrefs(),
  },
  setShellFilters: (patch) => set((state) => ({
    shellFilters: { ...state.shellFilters, ...patch },
  })),
  resetShellFilters: () => set((state) => ({
    shellFilters: { ...defaultShellFilters, portfolio: state.settings.defaultPortfolio },
  })),
  portfolios: persistedData?.portfolios ?? initialPortfolios,  addPortfolio: (name, color, startingBalance, currency) => {
    const trimmed = name.trim()
    if (!trimmed) return null
    let created: PortfolioAccount | null = null
    set((state) => {
      if (state.portfolios.some(p => p.name.toLowerCase() === trimmed.toLowerCase())) return state
      created = {
        id: Date.now().toString(),
        name: trimmed,
        color,
        createdAt: new Date().toISOString(),
        // Correction Phase 4: use the entered balance when valid; otherwise the
        // $100,000 default. Never leaves the field unset.
        startingBalance: normalizeStartingBalance(startingBalance) ?? DEFAULT_STARTING_BALANCE,
        // Phase 2: account display currency; absent reads as USD.
        ...(currency ? { currency } : {}),
      }
      return { portfolios: [...state.portfolios, created] }
    })
    return created
  },
  renamePortfolio: (id, name, color, startingBalance, currency) => {
    const trimmed = name.trim()
    if (!trimmed) return false
    let ok = false
    set((state) => {
      const account = state.portfolios.find(p => p.id === id)
      if (!account) return state
      if (
        state.portfolios.some(p => p.id !== id && p.name.toLowerCase() === trimmed.toLowerCase())
      ) return state
      ok = true
      const oldName = account.name
      // Correction Phase 4: a valid supplied balance replaces the stored one;
      // an omitted/invalid value keeps the existing balance untouched.
      const nextBalance =
        normalizeStartingBalance(startingBalance) ?? account.startingBalance
      // Phase 3: the default-portfolio setting names an account, so it goes
      // stale on rename exactly like trades and filters do — fix it here and
      // persist it, or new trades and shell defaults would point at a ghost.
      const nextSettings =
        state.settings.defaultPortfolio === oldName
          ? { ...state.settings, defaultPortfolio: trimmed }
          : state.settings
      if (nextSettings !== state.settings) persist(SETTINGS_KEY, nextSettings)
      return {
        portfolios: state.portfolios.map(p => (p.id === id
          ? {
              ...p,
              name: trimmed,
              color,
              startingBalance: nextBalance,
              // Phase 2: an explicit currency replaces the stored one; an
              // omitted value keeps whatever the account already had (USD
              // when never set). Stored numbers are never rewritten.
              ...(currency !== undefined ? { currency } : {}),
            }
          : p)),
        trades: state.trades.map(t =>
          (t.portfolio ?? 'Default Portfolio') === oldName ? { ...t, portfolio: trimmed } : t
        ),
        shellFilters:
          state.shellFilters.portfolio === oldName
            ? { ...state.shellFilters, portfolio: trimmed }
            : state.shellFilters,
        settings: nextSettings,
      }
    })
    return ok
  },
  deletePortfolio: (id) => {
    if (id === DEFAULT_PORTFOLIO_ID) return 0
    let moved = 0
    set((state) => {
      const account = state.portfolios.find(p => p.id === id)
      if (!account) return state
      moved = state.trades.filter(t => (t.portfolio ?? 'Default Portfolio') === account.name).length
      // Phase 3: a deleted default-portfolio setting would ghost the shell
      // and new-trade defaults — point it back at Default Portfolio.
      const nextSettings =
        state.settings.defaultPortfolio === account.name
          ? { ...state.settings, defaultPortfolio: 'Default Portfolio' }
          : state.settings
      if (nextSettings !== state.settings) persist(SETTINGS_KEY, nextSettings)
      return {
        portfolios: state.portfolios.filter(p => p.id !== id),
        trades: state.trades.map(t =>
          (t.portfolio ?? 'Default Portfolio') === account.name
            // Both linkage fields move together so name and id never disagree.
            ? { ...t, portfolio: 'Default Portfolio', portfolioId: DEFAULT_PORTFOLIO_ID }
            : t
        ),
        shellFilters:
          state.shellFilters.portfolio === account.name
            ? { ...state.shellFilters, portfolio: 'Default Portfolio' }
            : state.shellFilters,
        settings: nextSettings,
      }
    })
    return moved
  },
  updatePortfolio: (id, updates) => set((state) => ({
    portfolios: state.portfolios.map((p) => (p.id === id ? { ...p, ...updates } : p)),
  })),
  goals: persistedData?.goals ?? [],
  addGoal: (goal) => {
    if (!Number.isFinite(goal.target) || goal.target <= 0) return null
    const created: ProfitGoal = {
      ...goal,
      id: nextGoalId(),
      status: goal.status ?? 'active',
      endDate: goal.endDate ?? null,
      createdAt: new Date().toISOString(),
      completedAt: null,
    }
    set((state) => ({
      // Only one goal is active at a time; the previous one is kept (archived)
      // so the Goals page still shows its full history.
      goals: [
        ...state.goals.map(g => (g.status === 'active' ? { ...g, status: 'archived' as GoalStatus } : g)),
        created,
      ],
    }))
    trackEvent('goal_created')
    return created
  },
  updateGoal: (id, updates) => {
    let ok = false
    set((state) => ({
      goals: state.goals.map(g => {
        if (g.id !== id) return g
        ok = true
        return { ...g, ...updates }
      }),
    }))
    if (ok) trackEvent('goal_updated')
    return ok
  },
  deleteGoal: (id) => {
    const exists = get().goals.some(g => g.id === id)
    if (!exists) return false
    set((state) => ({ goals: state.goals.filter(g => g.id !== id) }))
    return true
  },
  setGoalStatus: (id, status) => {
    if (!get().goals.some(g => g.id === id)) return false
    set((state) => ({
      goals: state.goals.map(g => {
        if (g.id === id) {
          return {
            ...g,
            status,
            completedAt: status === 'completed' ? (g.completedAt ?? new Date().toISOString()) : null,
          }
        }
        // Re-activating a goal demotes the previously active one to archived.
        if (status === 'active' && g.status === 'active') return { ...g, status: 'archived' as GoalStatus }
        return g
      }),
    }))
    return true
  },
  experiments: persistedData?.experiments ?? [],
  addExperiment: (input, baseline) => {
    const now = new Date().toISOString()
    const created: Experiment = {
      ...input,
      id: nextEdgeId('exp'),
      description: input.description ?? '',
      targetTrades: input.targetTrades ?? null,
      targetEndDate: input.targetEndDate && input.targetEndDate !== '' ? input.targetEndDate : null,
      endDate: input.endDate && input.endDate !== '' ? input.endDate : null,
      status: 'planned',
      portfolio: input.portfolio ?? 'all',
      baseline,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      evaluationNotes: '',
      conclusion: '',
      history: [{ at: now, from: 'planned', to: 'planned' }],
    }
    set((state) => ({ experiments: [created, ...state.experiments] }))
    return created
  },
  updateExperiment: (id, updates) => {
    let ok = false
    set((state) => ({
      experiments: state.experiments.map(e => {
        if (e.id !== id) return e
        ok = true
        return { ...e, ...updates, updatedAt: new Date().toISOString() }
      }),
    }))
    return ok
  },
  setExperimentStatus: (id, to, note) => {
    const exp = get().experiments.find(e => e.id === id)
    if (!exp || !canTransitionExperiment(exp.status, to)) return false
    const now = new Date().toISOString()
    set((state) => ({
      experiments: state.experiments.map(e => {
        if (e.id !== id) return e
        const next: Experiment = {
          ...e,
          status: to,
          updatedAt: now,
          // Freezing the window on completion keeps later views stable.
          endDate: to === 'completed' ? (e.endDate ?? now.slice(0, 10)) : e.endDate,
          completedAt: to === 'completed' ? (e.completedAt ?? now) : e.completedAt,
          history: [...e.history, { at: now, from: e.status, to, ...(note ? { note } : {}) }],
        }
        return next
      }),
    }))
    return true
  },
  deleteExperiment: (id) => {
    const exists = get().experiments.some(e => e.id === id)
    if (!exists) return false
    set((state) => ({ experiments: state.experiments.filter(e => e.id !== id) }))
    return true
  },
  reviews: persistedData?.reviews ?? [],
  saveReview: (input) => {
    const now = new Date().toISOString()
    const created: WeeklyReview = {
      ...input,
      id: nextEdgeId('rev'),
      notes: input.notes ?? '',
      createdAt: now,
      updatedAt: now,
    }
    set((state) => ({ reviews: [created, ...state.reviews] }))
    return created
  },
  updateReview: (id, updates) => {
    let ok = false
    set((state) => ({
      reviews: state.reviews.map(r => {
        if (r.id !== id) return r
        ok = true
        return { ...r, ...updates, updatedAt: new Date().toISOString() }
      }),
    }))
    return ok
  },
  deleteReview: (id) => {
    const exists = get().reviews.some(r => r.id === id)
    if (!exists) return false
    set((state) => ({ reviews: state.reviews.filter(r => r.id !== id) }))
    return true
  },
  reminderLists: persistedData?.reminderLists ?? initialReminderLists,
  addReminderList: (name) => {
    const trimmed = name.trim()
    if (!trimmed) return null
    let created: ReminderList | null = null
    set((state) => {
      if (state.reminderLists.some(l => l.name.toLowerCase() === trimmed.toLowerCase())) return state
      created = { id: Date.now().toString(), name: trimmed, items: [] }
      return { reminderLists: [...state.reminderLists, created] }
    })
    return created
  },
  addReminder: (listId, text) => {
    const trimmed = text.trim()
    if (!trimmed) return
    set((state) => ({
      reminderLists: state.reminderLists.map((l) =>
        l.id === listId
          ? { ...l, items: [...l.items, { id: Date.now().toString(), text: trimmed, done: false }] }
          : l
      ),
    }))
  },
  deleteReminder: (listId, itemId) => set((state) => ({
    reminderLists: state.reminderLists.map((l) =>
      l.id === listId ? { ...l, items: l.items.filter((i) => i.id !== itemId) } : l
    ),
  })),
  toggleReminder: (listId, itemId) => set((state) => ({
    reminderLists: state.reminderLists.map((l) =>
      l.id === listId
        ? { ...l, items: l.items.map((i) => (i.id === itemId ? { ...i, done: !i.done } : i)) }
        : l
    ),
  })),
  editReminder: (listId, itemId, text) => {
    const trimmed = text.trim()
    if (!trimmed) return
    set((state) => ({
      reminderLists: state.reminderLists.map((l) =>
        l.id === listId
          ? { ...l, items: l.items.map((i) => (i.id === itemId ? { ...i, text: trimmed } : i)) }
          : l
      ),
    }))
  },
  moveReminder: (listId, itemId, toIndex) => set((state) => ({
    reminderLists: state.reminderLists.map((l) => {
      if (l.id !== listId) return l
      const from = l.items.findIndex((i) => i.id === itemId)
      if (from < 0) return l
      const clamped = Math.min(Math.max(0, toIndex), l.items.length - 1)
      if (clamped === from) return l
      const items = [...l.items]
      const [moved] = items.splice(from, 1)
      items.splice(clamped, 0, moved)
      return { ...l, items }
    }),
  })),
  alerts: persistedData?.alerts ?? [],  addAlert: (alert) => set((state) => ({
    alerts: [
      ...state.alerts,
      {
        ...alert,
        id: Date.now().toString(),
        createdAt: new Date().toISOString(),
        active: true,
        status: 'active',
        lastPrice: alert.lastPrice,
        updatedAt: new Date().toISOString(),
      },
    ],
  })),
  updateAlert: (id, updates) => set((state) => ({
    alerts: state.alerts.map((a) => (a.id === id ? { ...a, ...updates } : a)),
  })),
  deleteAlert: (id) => set((state) => ({
    alerts: state.alerts.filter((a) => a.id !== id),
  })),
  toggleAlert: (id) => set((state) => ({
    // Pausing and resuming move between `active` and `disabled`; a triggered
    // alert stays triggered until it is explicitly reset.
    alerts: state.alerts.map((a) => {
      if (a.id !== id) return a
      const status = alertStatus(a)
      const next = status === 'active' ? 'disabled' : 'active'
      return { ...a, status: next, active: next === 'active', updatedAt: new Date().toISOString() }
    }),
  })),
  resetAlert: (id) => set((state) => ({
    alerts: state.alerts.map((a) =>
      a.id === id
        ? { ...a, status: 'active', active: true, triggeredAt: undefined, updatedAt: new Date().toISOString() }
        : a),
  })),
  applyAlertTick: (updates, firedIds, at) => set((state) => {
    if (updates.length === 0 && firedIds.length === 0) return state
    const fired = new Set(firedIds)
    const byId = new Map(updates.map(u => [u.id, u.lastPrice]))
    return {
      alerts: state.alerts.map(a => {
        const lastPrice = byId.get(a.id)
        if (a.id === undefined) return a
        if (fired.has(a.id)) {
          // Mark triggered; keep the crossed price as the new baseline.
          return {
            ...a,
            status: 'triggered',
            active: a.frequency === 'everytime',
            triggeredAt: at,
            lastPrice: lastPrice ?? a.lastPrice,
            updatedAt: at,
          }
        }
        return lastPrice === undefined ? a : { ...a, lastPrice }
      }),
    }
  }),
  notifications: persistedData?.notifications ?? initialNotifications,
  addNotification: (notification) => set((state) => ({
    notifications: [{ ...notification, id: Date.now().toString() }, ...state.notifications],
  })),
  markNotificationRead: (id) => set((state) => ({
    notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
  })),
  markAllNotificationsRead: () => set((state) => ({
    notifications: state.notifications.map((n) => ({ ...n, read: true })),
  })),
  clearNotifications: () => set({ notifications: [] }),
  user: loadStored<UserProfile>(USER_KEY, defaultUser),
  setUser: (user) => {
    persist(USER_KEY, user)
    set({ user })
  },
  settings: loadStored<AppSettings>(SETTINGS_KEY, defaultSettings),
  updateSettings: (patch) => set((state) => {
    const settings = { ...state.settings, ...patch }
    persist(SETTINGS_KEY, settings)
    return { settings }
  }),
  sidebarCollapsed: false,
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  mobileMenuOpen: false,
  setMobileMenuOpen: (open) => set({ mobileMenuOpen: open }),
  journalEntryOpen: false,
  journalEntrySection: 'post-trade',
  journalEntryTarget: null,
  journalEntryTradeId: null,
  openJournalEntry: (section, entry, tradeId) =>
    set({
      journalEntryOpen: true,
      journalEntrySection: section ?? 'post-trade',
      journalEntryTarget: entry ?? null,
      journalEntryTradeId: tradeId ?? null,
    }),
  closeJournalEntry: () =>
    set({ journalEntryOpen: false, journalEntryTarget: null, journalEntryTradeId: null }),

  logTradeOpen: false,
  logTradeTab: 'manual',
  openLogTrade: (tab) => set(tab ? { logTradeOpen: true, logTradeTab: tab } : { logTradeOpen: true }),
  closeLogTrade: () => set({ logTradeOpen: false }),
  setLogTradeTab: (tab) => set({ logTradeTab: tab }),
  presets: loadPresets(),
  savePreset: (name, values) => set(state => {
    const trimmed = name.trim()
    if (!trimmed) return state
    const preset: ManualPreset = { id: `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, name: trimmed, values }
    const next = [...state.presets, preset]
    persistPresets(next)
    return { presets: next }
  }),
  deletePreset: (id) => set(state => {
    const next = state.presets.filter(p => p.id !== id)
    persistPresets(next)
    return { presets: next }
  }),
}))

// Mirror the single source of truth to localStorage on every relevant change.
// Images are session blob URLs and are stripped; notifications are capped.
let lastSnapshot = ''
useTradeStore.subscribe((state) => {
  const snapshot = JSON.stringify({
    trades: state.trades.map(t => (t.images && t.images.length > 0 ? { ...t, images: [] } : t)),
    portfolios: state.portfolios,
    alerts: state.alerts,
    notifications: state.notifications.slice(0, 50),
    goals: state.goals,
    reminderLists: state.reminderLists,
    journalEntries: state.journalEntries,
    experiments: state.experiments,
    reviews: state.reviews,
  })
  if (snapshot === lastSnapshot) return
  lastSnapshot = snapshot
  try {
    localStorage.setItem(DATA_KEY, snapshot)
  } catch {
    // Storage full or unavailable — the in-memory store keeps working.
  }
})