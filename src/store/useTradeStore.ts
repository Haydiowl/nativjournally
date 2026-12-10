import { create } from 'zustand'
import { initialTrades, type Trade } from '../data/trades'
import { getAuthSession, getSession, subscribeSession } from '../lib/session'
import { isEmailVerified } from '../lib/auth/helpers'
import { getStorageScope, scopeEq, scopeKey, type StorageScope } from '../lib/storageScope'
import { deriveTitle, migratedEntryId, journalPlainText, type JournalEntry, type JournalSection } from '../data/journal'
import { defaultShellFilters, loadDatePrefs, type ShellFilters } from './shellFilters'
import { withDerivedPnl } from '../lib/pnl'
import { trackEvent } from '../lib/analytics/track'
import type { CurrencyCode } from '../lib/positionCalculator/types'
import { isStagingWriteTarget } from '../lib/sync/guards'
import { syncUserSettingsFromRemote } from '../lib/sync/userSettingsSync'
import { recordDiagnosticEvent } from '../lib/sync/diagnosticEvents'
import { mergeRemotePortfoliosIntoLocal, pullRemotePortfolios } from '../lib/sync/portfolioSync'
import { mergeRemoteTradesIntoLocal, pullRemoteTrades } from '../lib/sync/tradeSync'
import { mergeRemoteJournalEntriesIntoLocal, pullRemoteJournalEntries } from '../lib/sync/journalSync'
import { pullRemoteGoals, pullRemoteReminderLists, pullRemoteReminderItems, pullRemoteExperiments, pullRemoteWeeklyReviews, pullRemoteNotifications, mergeBySourceLocalId } from '../lib/sync/remainingEntitySync'
// All remote mutations now run through tracked wrappers: observable sync status + bounded retry.
import { pushLocalUserSettings, deleteRemotePortfolio, pushPortfolio, deleteRemoteTrade, pushTrade, deleteRemoteJournalEntry, pushJournalEntry, pushGoal, deleteRemoteGoal, pushReminderList, deleteRemoteReminderList, pushReminderItem, deleteRemoteReminderItem, pushExperiment, deleteRemoteExperiment, pushWeeklyReview, deleteRemoteWeeklyReview, pushNotification, deleteRemoteNotification } from '../lib/sync/trackedSync'
import { clearSyncRecordsExceptUser } from '../lib/sync/syncStatus'
import { replayOutboxForUser } from '../lib/sync/trackedSync'
import { registerImageReferenceChecker, getImageReferences, registerImageDeletionHook } from '../lib/sync/imageDeletionHooks'
import { registerImageDeletionIntegration } from '../lib/sync/imageSync'
import { syncImagesForEntry, pushTrackedImageDelete } from '../lib/sync/imageSync'
import { checkSyncConflict, getConflictResolvers, recordConflict, registerConflictResolvers, resolveConflictRecord, type ConflictRecord } from '../lib/sync/conflictStore'
import { markResolved } from '../lib/sync/syncStatus'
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
  email: 'alex@monovise.com',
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

const DIAG_PREFIX = '[MONOVISE-TRADE-IMAGE-DIAG]'
const recordTradeImageDiag = (event: string, details: Record<string, unknown>) => {
  try { console.log(`${DIAG_PREFIX} ${event}`, JSON.stringify(details)) } catch { /* ignore */ }
  recordDiagnosticEvent(event, details)
}

const persist = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage unavailable — settings simply won't persist.
  }
}

const diagTradeError = (err: unknown): string => {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  if (err && typeof err === 'object' && typeof (err as any).message === 'string') return (err as any).message
  return 'Unknown error'
}

/** D1 (B3): unverified authenticated users are read-only at UI/store level. */
const allowWrite = (): boolean => {
  if (getSession() !== 'active') return true
  return isEmailVerified(getAuthSession())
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
  addTrade: (trade: Omit<Trade, 'id'> & { id?: string }) => string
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
  deleteReminderList: (listId: string) => void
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
  /** B5: active local-storage identity scope for persisted user data. */
  storageScope: StorageScope
  /** B5: true once store state has been hydrated for the active scope. */
  storageReady: boolean
  /** B5: scope-generation token to prevent stale async/hydration races. */
  storageScopeGeneration: number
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

const loadPresets = (key: string = PRESETS_KEY): ManualPreset[] => {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string' && p.values && typeof p.values === 'object')
  } catch {
    return []
  }
}

const persistPresets = (key: string, presets: ManualPreset[]): void => {
  try {
    localStorage.setItem(key, JSON.stringify(presets))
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
const loadPersistedData = (key: string = DATA_KEY): PersistedData | null => {
  try {
    const raw = localStorage.getItem(key)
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
    const sanitiseTradeImages = (imgs: unknown): Trade['images'] | undefined => {
      if (!Array.isArray(imgs)) return undefined
      const out: Array<any> = []
      for (const img of imgs) {
        if (img && typeof img === 'object' && typeof (img as any).id === 'string') {
          out.push({
            id: (img as any).id,
            name: typeof (img as any).name === 'string' ? (img as any).name : 'image',
            mime: typeof (img as any).mime === 'string' ? (img as any).mime : 'application/octet-stream',
            size: typeof (img as any).size === 'number' && Number.isFinite((img as any).size) ? (img as any).size : 0,
          })
        } else if (typeof img === 'string' && img) {
          // Keep legacy URL references (including unrecoverable blob/data) — do not silently discard.
          out.push(img)
        }
      }
      return out.length > 0 ? out : undefined
    }
    const trades = (parsed.trades as Trade[]).map(t => ({ ...t, images: sanitiseTradeImages((t as any).images) }))
    const lists = Array.isArray(parsed.reminderLists) ? parsed.reminderLists : []
    return {
      trades,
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

const initialScope: StorageScope = typeof window === 'undefined' ? { kind: 'anonymous' } : getStorageScope()
const persistedData = typeof localStorage !== 'undefined' ? loadPersistedData(scopeKey(DATA_KEY, initialScope)) : null
let activeScope: StorageScope = initialScope
let scopeGeneration = 0
let hydrating = false
const scopedKeys = (scope: StorageScope) => ({
  data: scopeKey(DATA_KEY, scope),
  user: scopeKey(USER_KEY, scope),
  settings: scopeKey(SETTINGS_KEY, scope),
  presets: scopeKey(PRESETS_KEY, scope),
})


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
    if (!allowWrite()) { const now = new Date().toISOString(); return { ...entry, id: '', title: entry.title || '', content: entry.content, tags: entry.tags || [], section: entry.section, images: entry.images || [], createdAt: now, updatedAt: now } as JournalEntry }
    const now = new Date().toISOString()
    const next: JournalEntry = { ...entry, id: nextTradeId(), createdAt: now, updatedAt: now }
    set((state) => ({ journalEntries: [next, ...state.journalEntries] }))
    trackEvent('journal_entry_created')
    if (activeScope.kind === 'user' && isStagingWriteTarget()) { void pushJournalEntry(next as any).then((res: any) => { if (res?.ok) { void syncImagesForEntry('journal', next.id, next.images ?? []) } }).catch(() => {}) }
    return next
  },
  updateJournalEntry: (id, updates) => { if (!allowWrite()) return; set((state) => ({
    journalEntries: state.journalEntries.map(e =>
      e.id === id ? { ...e, ...updates, updatedAt: new Date().toISOString() } : e),
  }));
    if (activeScope.kind === 'user' && isStagingWriteTarget()) { const e = useTradeStore.getState().journalEntries.find(x => x.id === id); if (e) { void pushJournalEntry(e as any).then((res: any) => { if (res?.ok) { void syncImagesForEntry('journal', e.id, e.images ?? []) } }).catch(() => {}) } }
  },
  deleteJournalEntry: (id) => { if (!allowWrite()) return; set((state) => ({
    journalEntries: state.journalEntries.filter(e => e.id !== id),
  }));
    if (activeScope.kind === 'user' && isStagingWriteTarget()) void deleteRemoteJournalEntry(id).catch(() => {})
  },
  addTrade: (trade) => {
    if (!allowWrite()) return ''
    // Phase 5 §6: alert evaluation moved out of addTrade into the crossing
    // engine (`src/lib/alertEngine.ts`), driven by `useAlertEngine`. The old
    // code here compared `entryPrice >= alert.price`, which is an inequality
    // test, not a crossing test — it re-fired on every trade once the level was
    // met. Firing here as well would also double-notify alongside the engine,
    // so alerts are untouched here and the trade is simply added.
    // Phase 3: the central service owns pnl/pnlPercent; flow-level formulas
    // are advisory previews only and never the stored truth.
    const newTrade = withDerivedPnl({ ...trade, id: trade.id ?? nextTradeId() })
    set((state) => ({ trades: [newTrade, ...state.trades] }))
    // Phase 4: one product event per real trade creation (manual, CSV,
    // broker-sync or screenshot — all are honestly "a trade was created").
    trackEvent('trade_created')
    recordTradeImageDiag('addTrade_called', { tradeId: newTrade.id, imageCount: (newTrade.images ?? []).length, scopeKind: activeScope.kind })
    if (activeScope.kind === 'user' && isStagingWriteTarget()) {
      void pushTrade(newTrade as any).then((res: any) => {
        recordTradeImageDiag('pushTrade_result', { tradeId: newTrade.id, ok: !!res?.ok, action: res?.action, error: res?.error ?? null, remoteId: res?.remoteId ?? null })
        if (res?.ok) { void syncImagesForEntry('trade', newTrade.id, newTrade.images ?? []) }
      }).catch((err: any) => {
        recordTradeImageDiag('pushTrade_exception', { tradeId: newTrade.id, error: diagTradeError(err) })
      })
    } else {
      recordTradeImageDiag('addTrade_sync_skipped', { tradeId: newTrade.id, reason: activeScope.kind !== 'user' ? 'not_user_scope' : 'not_staging_target' })
    }
    return newTrade.id
  },
  updateTrade: (id, updates) => { if (!allowWrite()) return; set((state) => ({
    trades: state.trades.map((t) => (t.id === id ? withDerivedPnl({ ...t, ...updates }) : t)),
  }));
    if (activeScope.kind === 'user' && isStagingWriteTarget()) {
      const t = useTradeStore.getState().trades.find(x => x.id === id)
      if (t) { void pushTrade(t as any).then((res: any) => {
        recordTradeImageDiag('updateTrade_pushTrade_result', { tradeId: id, ok: !!res?.ok, action: res?.action, error: res?.error ?? null, remoteId: res?.remoteId ?? null })
        if (res?.ok) { void syncImagesForEntry('trade', t.id, t.images ?? []) }
      }).catch((err: any) => {
        recordTradeImageDiag('updateTrade_pushTrade_exception', { tradeId: id, error: diagTradeError(err) })
      }) }
    } else {
      recordTradeImageDiag('updateTrade_sync_skipped', { tradeId: id, reason: activeScope.kind !== 'user' ? 'not_user_scope' : 'not_staging_target' })
    }
  },
  deleteTrade: (id) => {
    if (!allowWrite()) return
    set((state) => ({
      trades: state.trades.filter((t) => t.id !== id),
      selectedTrade: null,
    }))
    trackEvent('trade_deleted')
    if (activeScope.kind === 'user' && isStagingWriteTarget()) {
      void deleteRemoteTrade(id).catch(() => {})
    }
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
    if (!allowWrite()) return null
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
    if (created && activeScope.kind === 'user' && isStagingWriteTarget()) {
      const isDefault = useTradeStore.getState().settings.defaultPortfolio === created.name
      void pushPortfolio(created, isDefault).catch(() => {})
    }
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
      if (nextSettings !== state.settings) persist(scopedKeys(activeScope).settings, nextSettings)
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
    if (ok && activeScope.kind === 'user' && isStagingWriteTarget()) {
      const s = useTradeStore.getState()
      const p = s.portfolios.find(x => x.id === id)
      if (p) void pushPortfolio(p, s.settings.defaultPortfolio === p.name).catch(() => {})
    }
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
      if (nextSettings !== state.settings) persist(scopedKeys(activeScope).settings, nextSettings)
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
    if (id !== DEFAULT_PORTFOLIO_ID && activeScope.kind === 'user' && isStagingWriteTarget()) {
      const exists = useTradeStore.getState().portfolios.some(p => p.id === id)
      if (!exists) void deleteRemotePortfolio(id).catch(() => {})
    }
    return moved
  },
  updatePortfolio: (id, updates) => { if (!allowWrite()) return; set((state) => ({
    portfolios: state.portfolios.map((p) => (p.id === id ? { ...p, ...updates } : p)),
  }));
    if (activeScope.kind === 'user' && isStagingWriteTarget()) {
      const s = useTradeStore.getState()
      const p = s.portfolios.find(x => x.id === id)
      if (p) void pushPortfolio(p, s.settings.defaultPortfolio === p.name).catch(() => {})
    }
  },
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
    if (activeScope.kind === 'user' && isStagingWriteTarget()) void pushGoal(created as any).catch(() => {})
    return created
  },
  updateGoal: (id, updates) => {
    if (!allowWrite()) return false
    let ok = false
    set((state) => ({
      goals: state.goals.map(g => {
        if (g.id !== id) return g
        ok = true
        return { ...g, ...updates }
      }),
    }))
    if (ok) trackEvent('goal_updated')
    if (ok && activeScope.kind === 'user' && isStagingWriteTarget()) { const g = useTradeStore.getState().goals.find(x=>x.id===id); if (g) void pushGoal(g as any).catch(()=>{}) }
    return ok
  },
  deleteGoal: (id) => {
    const exists = get().goals.some(g => g.id === id)
    if (!exists) return false
    set((state) => ({ goals: state.goals.filter(g => g.id !== id) }))
    if (activeScope.kind === 'user' && isStagingWriteTarget()) void deleteRemoteGoal(id).catch(()=>{})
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
    if (activeScope.kind === 'user' && isStagingWriteTarget()) void pushExperiment(created as any).catch(() => {})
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
    if (ok && activeScope.kind === 'user' && isStagingWriteTarget()) { const e = useTradeStore.getState().experiments.find(x=>x.id===id); if (e) void pushExperiment(e as any).catch(()=>{}) }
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
          endDate: to === 'completed' ? (e.endDate ?? now.slice(0, 10)) : e.endDate,
          completedAt: to === 'completed' ? (e.completedAt ?? now) : e.completedAt,
          history: [...e.history, { at: now, from: e.status, to, ...(note ? { note } : {}) }],
        }
        return next
      }),
    }))
    if (activeScope.kind === 'user' && isStagingWriteTarget()) { const e = useTradeStore.getState().experiments.find(x=>x.id===id); if (e) void pushExperiment(e as any).catch(()=>{}) }
    return true
  },
  deleteExperiment: (id) => {
    const exists = get().experiments.some(e => e.id === id)
    if (!exists) return false
    set((state) => ({ experiments: state.experiments.filter(e => e.id !== id) }))
    if (activeScope.kind === 'user' && isStagingWriteTarget()) void deleteRemoteExperiment(id).catch(()=>{})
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
    if (activeScope.kind === 'user' && isStagingWriteTarget()) void pushWeeklyReview(created as any).catch(() => {})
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
    if (ok && activeScope.kind === 'user' && isStagingWriteTarget()) { const r = useTradeStore.getState().reviews.find(x=>x.id===id); if (r) void pushWeeklyReview(r as any).catch(()=>{}) }
    return ok
  },
  deleteReview: (id) => {
    const exists = get().reviews.some(r => r.id === id)
    if (!exists) return false
    set((state) => ({ reviews: state.reviews.filter(r => r.id !== id) }))
    if (activeScope.kind === 'user' && isStagingWriteTarget()) void deleteRemoteWeeklyReview(id).catch(()=>{})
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
    if (created && activeScope.kind === 'user' && isStagingWriteTarget()) void pushReminderList(created as any).catch(() => {})
    return created
  },
  deleteReminderList: (listId) => {
    set((state) => ({ reminderLists: state.reminderLists.filter((l) => l.id !== listId) }))
    // Remote reminder_items cascade from their parent list; deleting the list is safe.
    if (activeScope.kind === 'user' && isStagingWriteTarget()) void deleteRemoteReminderList(listId).catch(() => {})
  },
  addReminder: (listId, text) => {
    const trimmed = text.trim()
    if (!trimmed) return
    let newItem: any = null
    set((state) => ({
      reminderLists: state.reminderLists.map((l) => {
        if (l.id !== listId) return l
        newItem = { id: Date.now().toString(), text: trimmed, done: false }
        return { ...l, items: [...l.items, newItem] }
      }),
    }))
    if (newItem && activeScope.kind === 'user' && isStagingWriteTarget()) { void pushReminderList(useTradeStore.getState().reminderLists.find(l=>l.id===listId) as any).catch(()=>{}); void pushReminderItem(newItem, listId).catch(()=>{}) }
  },
  deleteReminder: (listId, itemId) => set((state) => {
    if (activeScope.kind === 'user' && isStagingWriteTarget()) void deleteRemoteReminderItem(itemId).catch(()=>{})
    return {
      reminderLists: state.reminderLists.map((l) =>
        l.id === listId ? { ...l, items: l.items.filter((i) => i.id !== itemId) } : l
      ),
    }
  }),
  toggleReminder: (listId, itemId) => set((state) => {
    const next = {
      reminderLists: state.reminderLists.map((l) =>
        l.id === listId
          ? { ...l, items: l.items.map((i) => (i.id === itemId ? { ...i, done: !i.done } : i)) }
          : l
      ),
    }
    if (activeScope.kind === 'user' && isStagingWriteTarget()) { const item = next.reminderLists.find(l=>l.id===listId)?.items.find(i=>i.id===itemId); if (item) void pushReminderItem(item as any, listId).catch(()=>{}) }
    return next
  }),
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
    if (activeScope.kind === 'user' && isStagingWriteTarget()) { const item = useTradeStore.getState().reminderLists.find(l=>l.id===listId)?.items.find(i=>i.id===itemId); if (item) void pushReminderItem(item as any, listId).catch(()=>{}) }
  },
  moveReminder: (listId, itemId, toIndex) => set((state) => {
    const nextLists = state.reminderLists.map((l) => {
      if (l.id !== listId) return l
      const from = l.items.findIndex((i) => i.id === itemId)
      if (from < 0) return l
      const clamped = Math.min(Math.max(0, toIndex), l.items.length - 1)
      if (clamped === from) return l
      const items = [...l.items]
      const [moved] = items.splice(from, 1)
      items.splice(clamped, 0, moved)
      return { ...l, items }
    })
    if (activeScope.kind === 'user' && isStagingWriteTarget()) {
      const list = nextLists.find(l => l.id === listId)
      if (list) list.items.forEach((i, position) => void pushReminderItem({ ...i, position } as any, listId).catch(() => {}))
    }
    return { reminderLists: nextLists }
  }),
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
  addNotification: (notification) => set((state) => {
    const n = { ...notification, id: Date.now().toString() }
    if (activeScope.kind === 'user' && isStagingWriteTarget()) void pushNotification(n as any).catch(() => {})
    return { notifications: [n, ...state.notifications] }
  }),
  markNotificationRead: (id) => set((state) => {
    const notifications = state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n))
    if (activeScope.kind === 'user' && isStagingWriteTarget()) { const n = notifications.find(x=>x.id===id); if (n) void pushNotification(n as any).catch(()=>{}) }
    return { notifications }
  }),
  markAllNotificationsRead: () => set((state) => {
    const notifications = state.notifications.map((n) => ({ ...n, read: true }))
    if (activeScope.kind === 'user' && isStagingWriteTarget()) notifications.forEach((n) => void pushNotification(n as any).catch(() => {}))
    return { notifications }
  }),
  clearNotifications: () => {
    const ids = useTradeStore.getState().notifications.map((n) => n.id)
    set({ notifications: [] })
    if (activeScope.kind === 'user' && isStagingWriteTarget()) ids.forEach((id) => void deleteRemoteNotification(id).catch(() => {}))
  },
  user: loadStored<UserProfile>(scopeKey(USER_KEY, initialScope), defaultUser),
  setUser: (user) => {
    if (!allowWrite()) return
    persist(scopedKeys(activeScope).user, user)
    set({ user })
  },
  settings: loadStored<AppSettings>(scopeKey(SETTINGS_KEY, initialScope), defaultSettings),
  updateSettings: (patch) => { if (!allowWrite()) return; set((state) => {
    const settings = { ...state.settings, ...patch }
    persist(scopedKeys(activeScope).settings, settings)
    // Phase 11: best-effort staging remote sync for authenticated verified users.
    if (activeScope.kind === 'user' && isStagingWriteTarget()) {
      void pushLocalUserSettings(settings, undefined, useTradeStore.getState().presets).catch(() => { /* local remains source of truth */ })
    }
    return { settings }
  }); },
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
  presets: loadPresets(scopeKey(PRESETS_KEY, initialScope)),
  savePreset: (name, values) => set(state => {
    const trimmed = name.trim()
    if (!trimmed) return state
    const preset: ManualPreset = { id: `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, name: trimmed, values }
    const next = [...state.presets, preset]
    persistPresets(scopedKeys(activeScope).presets, next)
    if (activeScope.kind === 'user' && isStagingWriteTarget()) void pushLocalUserSettings(useTradeStore.getState().settings, undefined, next).catch(() => {})
    return { presets: next }
  }),
  deletePreset: (id) => { if (!allowWrite()) return; set(state => {
    const next = state.presets.filter(p => p.id !== id)
    persistPresets(scopedKeys(activeScope).presets, next)
    if (activeScope.kind === 'user' && isStagingWriteTarget()) void pushLocalUserSettings(useTradeStore.getState().settings, undefined, next).catch(() => {})
    return { presets: next }
  }); },
  storageScope: initialScope,
  storageReady: true,
  storageScopeGeneration: scopeGeneration,
}))

// Mirror the single source of truth to localStorage on every relevant change.
// Images are session blob URLs and are stripped; notifications are capped.
// B5: writes are scoped to the active storage identity and suppressed during hydration/scope switches.
let lastSnapshot = ''
let lastSnapshotScopeGen = -1
useTradeStore.subscribe((state) => {
  if (hydrating) return
  const snapshot = JSON.stringify({
    trades: state.trades.map(t => {
      if (!t.images || t.images.length === 0) return t
      const durable = t.images.filter((img: any) => {
        if (img && typeof img === 'object' && typeof img.id === 'string') return true
        if (typeof img === 'string') {
          if (img.startsWith('data:') || img.startsWith('blob:')) return false
          return true // keep http/other small URL references
        }
        return false
      })
      if (durable.length === t.images.length) return t
      return { ...t, images: durable.length > 0 ? durable : undefined }
    }),
    portfolios: state.portfolios,
    alerts: state.alerts,
    notifications: state.notifications.slice(0, 50),
    goals: state.goals,
    reminderLists: state.reminderLists,
    journalEntries: state.journalEntries,
    experiments: state.experiments,
    reviews: state.reviews,
  })
  if (snapshot === lastSnapshot && lastSnapshotScopeGen === scopeGeneration) return
  lastSnapshot = snapshot
  lastSnapshotScopeGen = scopeGeneration
  try {
    localStorage.setItem(scopedKeys(activeScope).data, snapshot)
  } catch {
    // Storage full or unavailable — the in-memory store keeps working.
  }
})
const scopeStateKey = (scope: StorageScope): string => scope.kind === 'anonymous' ? 'anon' : `user:${scope.userId}`

const emptyDataForNewScope = () => ({
  trades: [] as Trade[],
  journalEntries: [] as JournalEntry[],
  portfolios: initialPortfolios.map(p => ({ ...p })),
  alerts: [] as PriceAlert[],
  notifications: [] as Notification[],
  goals: [] as ProfitGoal[],
  reminderLists: initialReminderLists.map(l => ({ ...l, items: l.items.map(i => ({ ...i })) })),
  experiments: [] as Experiment[],
  reviews: [] as WeeklyReview[],
})

const loadStateForScope = (scope: StorageScope) => {
  const keys = scopedKeys(scope)
  const data = typeof localStorage !== 'undefined' ? loadPersistedData(keys.data) : null
  const base = emptyDataForNewScope()
  return {
    trades: (data?.trades ?? (scope.kind === 'anonymous' ? initialTrades : base.trades)).map(withDerivedPnl),
    journalEntries: data?.journalEntries ?? (scope.kind === 'anonymous' ? migrateJournalEntries([], initialTrades) : base.journalEntries),
    portfolios: data?.portfolios ?? base.portfolios,
    alerts: data?.alerts ?? base.alerts,
    notifications: data?.notifications ?? base.notifications,
    goals: data?.goals ?? base.goals,
    reminderLists: data?.reminderLists ?? base.reminderLists,
    experiments: data?.experiments ?? base.experiments,
    reviews: data?.reviews ?? base.reviews,
    user: loadStored<UserProfile>(keys.user, defaultUser),
    settings: loadStored<AppSettings>(keys.settings, defaultSettings),
    presets: loadPresets(keys.presets),
  }
}

const localStamp = (x: any): string | null => x?.updatedAt ?? x?.createdAt ?? x?.timestamp ?? null

/** Preserve both versions when local AND remote changed since the last sync. */
const preserveConflictedRemotes = (userId: string, entity: string, localList: any[], remoteRows: any[]): any[] => {
  const safe: any[] = []
  for (const r of remoteRows) {
    const local = (localList as any[]).find((l) => l.id === r.source_local_id)
    if (!local) { safe.push(r); continue }
    if (checkSyncConflict(userId, entity, r.source_local_id, localStamp(local), r.updated_at ?? null)) {
      const rec = recordConflict({ userId, entity, sourceLocalId: r.source_local_id, localUpdatedAt: localStamp(local), remoteUpdatedAt: r.updated_at ?? null, local, remote: r })
      registerConflictResolvers(rec.id, {
        applyLocal: () => { void pushConflictedLocal(entity, local) },
        applyRemote: () => applyRemoteVersion(entity, r),
        combine: () => applyCombinedVersion(entity, r, local),
      })
      continue
    }
    safe.push(r)
  }
  return safe
}

const pushConflictedLocal = (entity: string, item: any) => {
  switch (entity) {
    case 'portfolios': return pushPortfolio(item, false)
    case 'trades': return pushTrade(item)
    case 'journal': return pushJournalEntry(item)
    case 'goals': return pushGoal(item)
    case 'experiments': return pushExperiment(item)
    case 'weekly_reviews': return pushWeeklyReview(item)
    case 'notifications': return pushNotification(item)
    case 'reminder_lists': return pushReminderList(item)
    case 'reminder_items': return pushReminderItem(item, item.listId ?? '')
    default: return Promise.resolve({ ok: false })
  }
}

const applyRemoteVersion = (entity: string, remote: any) => {
  const st = useTradeStore.getState()
  const map = remoteMapFor(entity)
  if (!map) return
  const key = entityPluralKey(entity)
  const next = mergeBySourceLocalId((st as any)[key] ?? [], [remote], map)
  useTradeStore.setState({ [key]: next } as any)
}

const applyCombinedVersion = (entity: string, remote: any, local: any) => {
  const mapped = remoteMapFor(entity)?.(remote, local) ?? local
  const combined = { ...local, ...Object.fromEntries(Object.entries(mapped).filter(([, v]) => v !== undefined && v !== null && v !== '')) }
  const st = useTradeStore.getState()
  const key = entityPluralKey(entity)
  const next = ((st as any)[key] as any[]).map((x) => x.id === combined.id ? combined : x)
  useTradeStore.setState({ [key]: next } as any)
  void pushConflictedLocal(entity, combined)
}

const entityPluralKey = (entity: string): string => ({ portfolios: 'portfolios', trades: 'trades', journal: 'journalEntries', goals: 'goals', experiments: 'experiments', weekly_reviews: 'reviews', notifications: 'notifications', reminder_lists: 'reminderLists' } as Record<string, string>)[entity] ?? entity

/** UI entry point: works even after reload, when in-memory resolver closures are gone. */
export const resolveConflictFromUI = (c: ConflictRecord, choice: 'local' | 'remote' | 'combine') => {
  const handlers = getConflictResolvers(c.id)
  if (choice === 'local') (handlers?.applyLocal ?? (() => void pushConflictedLocal(c.entity, c.local)))()
  else if (choice === 'remote') (handlers?.applyRemote ?? (() => applyRemoteVersion(c.entity, c.remote)))()
  else (handlers?.combine ?? (() => applyCombinedVersion(c.entity, c.remote, c.local)))()
  resolveConflictRecord(c.userId, c.id, choice)
  markResolved(c.userId, c.entity, c.sourceLocalId)
}

const remoteMapFor = (entity: string): ((r: any, l?: any) => any) | null => {
  switch (entity) {
    case 'goals': return (r, l) => ({ ...(l||{}), id: r.source_local_id, title: r.title, type: r.type, target: Number(r.target), startBalance: Number(r.start_balance ?? 0), status: r.status, startDate: r.start_date, endDate: r.end_date, completedAt: r.completed_at, createdAt: l?.createdAt ?? r.created_at })
    case 'experiments': return (r, l) => { const c = r.baseline?._client ?? {}; return { ...(l||{}), id: r.source_local_id, name: r.name, description: r.description ?? '', hypothesis: c.hypothesis ?? l?.hypothesis ?? '', behaviorChange: c.behaviorChange ?? l?.behaviorChange ?? '', adherenceSignal: c.adherenceSignal ?? l?.adherenceSignal, baselineFrom: c.baselineFrom ?? l?.baselineFrom, baselineTo: c.baselineTo ?? l?.baselineTo, status: r.status ?? 'planned', portfolio: c.portfolio ?? 'all', targetTrades: r.target_trades, targetEndDate: r.target_end_date, startDate: r.start_date, endDate: r.end_date, completedAt: r.completed_at, createdAt: l?.createdAt ?? r.created_at, updatedAt: r.updated_at ?? l?.updatedAt, history: c.history?.length ? c.history : (l?.history ?? []), evaluationNotes: r.evaluation_notes ?? '', conclusion: r.conclusion ?? '' } }
    case 'weekly_reviews': return (r, l) => ({ ...(l||{}), id: r.source_local_id, ...(r.snapshot ? { snapshot: r.snapshot } : {}), weekStart: r.week_start, weekEnd: r.week_end, notes: r.notes ?? '', createdAt: l?.createdAt ?? r.created_at, updatedAt: r.updated_at ?? l?.updatedAt })
    case 'notifications': return (r, l) => ({ ...(l||{}), id: r.source_local_id, title: r.title, description: r.description ?? l?.description, type: r.type ?? 'info', read: Boolean(r.read), timestamp: r.event_at ?? r.created_at })
    case 'portfolios': return (r, l) => mergeRemotePortfoliosIntoLocal([l ?? {} as any], [r])[0]
    case 'trades': return (r, l) => mergeRemoteTradesIntoLocal([l ?? {} as any], [r])[0]
    case 'journal': return (r, l) => mergeRemoteJournalEntriesIntoLocal([l ?? {} as any], [r])[0]
    default: return null
  }
}

/**
 * B5: Switch persisted local storage identity and hydrate the matching state.
 * Anonymous legacy data remains under existing keys. Authenticated data is isolated by Supabase user id.
 * Prevents stale writes during hydration and resets in-memory state to avoid cross-account leakage.
 */
export const hydrateStorageScope = (scope: StorageScope): void => {
  if (scopeEq(activeScope, scope) && useTradeStore.getState().storageReady) return
  const gen = ++scopeGeneration
  hydrating = true
  // Account switch: drop other users' sync statuses and retry handlers before hydration.
  clearSyncRecordsExceptUser(scope.kind === 'user' ? scope.userId : null)
  try {
    // Clear snapshot guard so the first write for the new scope is allowed if needed.
    lastSnapshot = ''
    lastSnapshotScopeGen = -1
    const next = loadStateForScope(scope)
    activeScope = scope
    useTradeStore.setState({
      ...next,
      storageScope: scope,
      storageReady: true,
      storageScopeGeneration: gen,
      // reset transient UI state to avoid leaking cross-account context
      selectedTrade: null,
      filter: 'all',
      searchQuery: '',
      shellFilters: defaultShellFilters,
      sidebarCollapsed: false,
      mobileMenuOpen: false,
      journalEntryOpen: false,
      journalEntrySection: 'post-trade',
      journalEntryTarget: null,
      journalEntryTradeId: null,
      logTradeOpen: false,
      logTradeTab: 'manual',
    } as Partial<TradeStore>)
    // Phase 11/12: best-effort remote pull for authenticated user scope.
    if (scope.kind === 'user' && isStagingWriteTarget()) {
      // Wave 3: replay durable pending operations for this user only (safe after reload/reconnect).
      void replayOutboxForUser(scope.userId).catch(() => {})
      void (async () => {
        try {
          const current = useTradeStore.getState()
          if (scopeGeneration !== gen || !scopeEq(activeScope, scope)) return
          const res = await syncUserSettingsFromRemote(current.settings, undefined, current.presets)
          if (res.ok && res.action === 'pulled') {
            if (scopeGeneration !== gen || !scopeEq(activeScope, scope)) return
            const latest = useTradeStore.getState()
            if (JSON.stringify(latest.settings) === JSON.stringify(current.settings)) {
              persist(scopedKeys(activeScope).settings, res.settings)
              useTradeStore.setState({ settings: res.settings })
            }
            // User-created presets merge by stable id; system presets are never written remotely.
            const mergedPresets = res.presets
            if (JSON.stringify(mergedPresets) !== JSON.stringify(latest.presets)) {
              persistPresets(scopedKeys(activeScope).presets, mergedPresets)
              if (scopeGeneration === gen && scopeEq(activeScope, scope)) useTradeStore.setState({ presets: mergedPresets })
            }
          }
        } catch { /* Local remains source of truth. */ }
      })()
      void (async () => {
        try {
          if (scopeGeneration !== gen || !scopeEq(activeScope, scope)) return
          const pulled = await pullRemotePortfolios()
          if (!pulled.ok) return
          if (scopeGeneration !== gen || !scopeEq(activeScope, scope)) return
          const latest = useTradeStore.getState()
          const merged = mergeRemotePortfoliosIntoLocal(latest.portfolios, preserveConflictedRemotes(scope.userId, 'portfolios', latest.portfolios as any, pulled.rows as any) as any)
          if (JSON.stringify(merged) !== JSON.stringify(latest.portfolios)) {
            useTradeStore.setState({ portfolios: merged })
          }
          const remoteIds = new Set(pulled.rows.map(r => r.source_local_id).filter(Boolean))
          const finalPortfolios = useTradeStore.getState().portfolios
          for (const p of finalPortfolios) {
            if (remoteIds.has(p.id)) continue
            const isDefault = useTradeStore.getState().settings.defaultPortfolio === p.name
            void pushPortfolio(p, isDefault).catch(() => {})
          }
        } catch { /* Local remains source of truth. */ }
      })()
      void (async () => {
        try {
          if (scopeGeneration !== gen || !scopeEq(activeScope, scope)) return
          const pulled = await pullRemoteTrades()
          if (!pulled.ok) return
          if (scopeGeneration !== gen || !scopeEq(activeScope, scope)) return
          const latest = useTradeStore.getState()
          const merged = mergeRemoteTradesIntoLocal(latest.trades as any, preserveConflictedRemotes(scope.userId, 'trades', latest.trades as any, pulled.rows as any) as any) as any
          if (JSON.stringify(merged) !== JSON.stringify(latest.trades)) {
            useTradeStore.setState({ trades: merged })
          }
          const remoteIds = new Set(pulled.rows.map(r => r.source_local_id).filter(Boolean))
          const finalTrades = useTradeStore.getState().trades
          for (const t of finalTrades) {
            if (remoteIds.has(t.id)) continue
            void pushTrade(t as any).catch(() => {})
          }
        } catch { /* Local remains source of truth. */ }
      })()
      void (async () => {
        try {
          if (scopeGeneration !== gen || !scopeEq(activeScope, scope)) return
          const pulled = await pullRemoteJournalEntries()
          if (!pulled.ok) return
          if (scopeGeneration !== gen || !scopeEq(activeScope, scope)) return
          const latest = useTradeStore.getState()
          const merged = mergeRemoteJournalEntriesIntoLocal(latest.journalEntries as any, preserveConflictedRemotes(scope.userId, 'journal', latest.journalEntries as any, pulled.rows as any) as any) as any
          if (JSON.stringify(merged) !== JSON.stringify(latest.journalEntries)) {
            useTradeStore.setState({ journalEntries: merged })
          }
          const remoteIds = new Set(pulled.rows.map((r: any) => r.source_local_id).filter(Boolean))
          for (const e of useTradeStore.getState().journalEntries) {
            if (remoteIds.has(e.id)) continue
            void pushJournalEntry(e as any).catch(() => {})
          }
        } catch { /* Local remains source of truth. */ }
      })()
      void (async () => {
        try {
          if (scopeGeneration !== gen || !scopeEq(activeScope, scope)) return
          const [g, ex, rv, nl, rl, ri] = await Promise.all([pullRemoteGoals(), pullRemoteExperiments(), pullRemoteWeeklyReviews(), pullRemoteNotifications(), pullRemoteReminderLists(), pullRemoteReminderItems()])
          if (scopeGeneration !== gen || !scopeEq(activeScope, scope)) return
          const st = useTradeStore.getState()
          if (g.ok && g.rows.length) {
            const merged = mergeBySourceLocalId(st.goals as any, preserveConflictedRemotes(scope.userId, 'goals', st.goals as any, g.rows as any), remoteMapFor('goals')!)
            if (JSON.stringify(merged) !== JSON.stringify(st.goals)) useTradeStore.setState({ goals: merged as any })
          }
          if (ex.ok && ex.rows.length) {
            const merged = mergeBySourceLocalId(useTradeStore.getState().experiments as any, preserveConflictedRemotes(scope.userId, 'experiments', useTradeStore.getState().experiments as any, ex.rows as any), remoteMapFor('experiments')!)
            if (JSON.stringify(merged) !== JSON.stringify(useTradeStore.getState().experiments)) useTradeStore.setState({ experiments: merged as any })
          }
          if (rv.ok && rv.rows.length) {
            const merged = mergeBySourceLocalId(useTradeStore.getState().reviews as any, preserveConflictedRemotes(scope.userId, 'weekly_reviews', useTradeStore.getState().reviews as any, rv.rows as any), remoteMapFor('weekly_reviews')!)
            if (JSON.stringify(merged) !== JSON.stringify(useTradeStore.getState().reviews)) useTradeStore.setState({ reviews: merged as any })
          }
          if (nl.ok && nl.rows.length) {
            const merged = mergeBySourceLocalId(useTradeStore.getState().notifications as any, preserveConflictedRemotes(scope.userId, 'notifications', useTradeStore.getState().notifications as any, nl.rows as any), remoteMapFor('notifications')!)
            if (JSON.stringify(merged) !== JSON.stringify(useTradeStore.getState().notifications)) useTradeStore.setState({ notifications: merged as any })
          }
          // Reminders: push-missing local only (full merge is complex); safe best-effort.
          if (rl.ok) {
            const remoteListIds = new Set((rl.rows as any[]).map(r=>r.source_local_id).filter(Boolean))
            for (const l of useTradeStore.getState().reminderLists) { if (!remoteListIds.has(l.id)) void pushReminderList(l as any).catch(()=>{}) }
          }
          if (ri.ok) {
            const remoteItemIds = new Set((ri.rows as any[]).map(r=>r.source_local_id).filter(Boolean))
            for (const l of useTradeStore.getState().reminderLists) for (const i of l.items) { if (!remoteItemIds.has(i.id)) void pushReminderItem(i as any, l.id).catch(()=>{}) }
          }
        } catch { /* Local remains source of truth. */ }
      })()
    }
  } finally {
    hydrating = false
  }
}

let storageIsolationInitialized = false
let unsubscribeStorageIsolation: (() => void) | null = null

const replayPendingForActiveUser = () => {
  const scope = getStorageScope()
  if (scope.kind === 'user' && isStagingWriteTarget()) void replayOutboxForUser(scope.userId).catch(() => {})
}

const desiredScopeFromSession = (): StorageScope => {
  const state = getSession()
  if (state === 'active') {
    const userId = getAuthSession()?.user?.id
    if (userId) return { kind: 'user', userId }
  }
  // loading: keep anonymous context non-authoritative, but app gate prevents showing protected content.
  // signedout: anonymous legacy context.
  return { kind: 'anonymous' }
}

/** B5: initialize storage isolation once and follow auth/session changes. */
export const initStorageIsolation = (): (() => void) => {
  if (storageIsolationInitialized) return () => {}
  storageIsolationInitialized = true
  const sync = () => {
    const desired = desiredScopeFromSession()
    // When session becomes active, switch to user scope immediately.
    // When session is signed out, switch back to anonymous legacy scope.
    // During loading, keep current scope (usually anonymous at boot) without exposing protected data.
    if (getSession() === 'loading') return
    if (!scopeEq(activeScope, desired) || !useTradeStore.getState().storageReady) {
      hydrateStorageScope(desired)
    }
  }
  // Sync immediately for current state (important if auth already resolved).
  sync()
  unsubscribeStorageIsolation = subscribeSession(sync)
  // Network recovery: replay only the currently authenticated user's durable operations.
  if (typeof window !== 'undefined') window.addEventListener('online', replayPendingForActiveUser)
  return () => {
    if (typeof window !== 'undefined') window.removeEventListener('online', replayPendingForActiveUser)
    if (unsubscribeStorageIsolation) {
      unsubscribeStorageIsolation()
      unsubscribeStorageIsolation = null
    }
    storageIsolationInitialized = false
  }
}

/** Test-only: reset storage isolation state. */
export const _resetStorageIsolationForTests = (): void => {
  if (unsubscribeStorageIsolation) {
    unsubscribeStorageIsolation()
    unsubscribeStorageIsolation = null
  }
  storageIsolationInitialized = false
  hydrating = false
  // reset to anonymous in-memory baseline for tests that expect clean store
  activeScope = { kind: 'anonymous' }
  scopeGeneration += 1
  lastSnapshot = ''
  lastSnapshotScopeGen = -1
  try {
    useTradeStore.setState({
      ...emptyDataForNewScope(),
      trades: initialTrades.map(withDerivedPnl),
      journalEntries: migrateJournalEntries([], initialTrades),
      user: { ...defaultUser },
      settings: { ...defaultSettings },
      presets: [],
      storageScope: { kind: 'anonymous' },
      storageReady: true,
      storageScopeGeneration: scopeGeneration,
      selectedTrade: null,
      filter: 'all',
      searchQuery: '',
      shellFilters: defaultShellFilters,
      sidebarCollapsed: false,
      mobileMenuOpen: false,
      journalEntryOpen: false,
      journalEntrySection: 'post-trade',
      journalEntryTarget: null,
      journalEntryTradeId: null,
      logTradeOpen: false,
      logTradeTab: 'manual',
    } as Partial<TradeStore>)
  } catch {
    // ignore
  }
}

registerImageDeletionIntegration(() => ({
  journal: new Set((useTradeStore.getState().journalEntries as any[] | []).flatMap((e) => e?.images ?? []).map((i) => i?.id).filter(Boolean)),
  trade: new Set((useTradeStore.getState().trades as any[] | []).flatMap((t) => t?.images ?? []).map((i) => i?.id).filter(Boolean)),
}))
