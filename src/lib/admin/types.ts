import type { AdminRange } from './range'

/**
 * Wire shapes of /api/admin/* (Phase 1). The server owns every metric status:
 * the client never decides whether a metric is available — it renders what
 * the trusted backend declares.
 */

/** One event logged by the server (server-data/server-events.jsonl schema). */
export interface AdminEventRecord {
  ts: string
  type: string
  outcome?: string
}

export interface UnavailableMetric {
  status: 'unavailable'
  reason: string
}

export interface SystemEventsMetric {
  status: 'available'
  /** Events in the selected window. */
  total: number
  /** Events in the previous equivalent window. */
  previousTotal: number
  /** total - previousTotal. */
  delta: number
  adminLogins: number
  previousAdminLogins: number
  adminLoginFailures: number
  previousAdminLoginFailures: number
  /** AI extraction/verification requests served (success + error). */
  aiRequests: number
  byType: Record<string, number>
  previousByType: Record<string, number>
  /** Zero-filled daily buckets, UTC days. */
  daily: { date: string; count: number }[]
  /** Newest first, capped by the server. */
  recent: AdminEventRecord[]
}

export type AdminOverviewMetric = UnavailableMetric | SystemEventsMetric | AvailableDisplayMetric

/** A business metric the server now computes from a real data source and
 *  hands over ready-to-display (Phase 3 billing convergence). */
export interface AvailableDisplayMetric {
  status: 'available'
  display: string
  caption?: string
  delta?: string
}

export const isDisplayMetric = (m: AdminOverviewMetric | undefined): m is AvailableDisplayMetric =>
  m?.status === 'available' && typeof (m as AvailableDisplayMetric).display === 'string'

/** Per-metric keys the server always returns. */
export type AdminMetricKey =
  | 'totalUsers' | 'newRegistrations' | 'dau' | 'wau' | 'mau' | 'inactiveUsers' | 'premiumUsers' | 'freeUsers'
  | 'mrr' | 'newPaidSubscriptions' | 'churnedSubscriptions' | 'failedPayments'
  | 'systemEvents'

export interface AdminOverviewData {
  ok: true
  generatedAt: string
  range: { from: string; to: string; spanDays: number }
  comparison: { from: string; to: string }
  metrics: Record<AdminMetricKey, AdminOverviewMetric>
}

export interface AdminSessionInfo {
  ok: true
  expiresAt: string
}

export interface AdminOverviewResult {
  data: AdminOverviewData
  range: AdminRange
}

export const isSystemEvents = (m: AdminOverviewMetric | undefined): m is SystemEventsMetric =>
  m?.status === 'available' && 'total' in m

export const metricReason = (m: AdminOverviewMetric | undefined): string =>
  m?.status === 'unavailable'
    ? m.reason
    : 'Not yet tracked — data source not available in this build.'

// ==========================================================================
// Subscriptions module (Phase 3) — /api/admin/billing wire shapes.
// The server computes every metric; the client renders statuses verbatim.
// ==========================================================================

export interface AdminBillingPlan {
  id: string
  name: string
  amount: number
  currency: string
  interval: 'month' | 'quarter' | 'year' | 'one_time'
}

export type AdminSubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled' | 'incomplete'

export interface AdminBillingSub {
  id: string
  userId: string | null
  userLabel: string | null
  accountId: string | null
  planId: string
  planName: string
  status: AdminSubscriptionStatus
  interval: 'month' | 'quarter' | 'year' | 'one_time'
  /** Recurring amount per interval period, in `currency` (as exported). */
  amount: number | null
  currency: string
  /** amount normalized to a monthly figure (null for one_time records). */
  monthlyMrr: number | null
  startTime: string | null
  canceledAt: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  trialEnd: string | null
  latestPayment: {
    status: 'paid' | 'failed' | 'refunded' | null
    at: string | null
    failureReason?: string
  }
  providerRefs: {
    customer: string | null
    subscription: string | null
    invoice: string | null
  }
  events: AdminBillingBillEvent[]
}

export interface AdminBillingBillEvent {
  ts?: string
  type: string
  note?: string
  status?: string
}

export interface MrrCurrencyRow {
  currency: string
  amount: number
  subscribers: number
}

export interface PlanDistributionRow {
  plan: string
  currency: string
  active: number
  trialing: number
  monthly: number
}

export interface AdminBillingMetrics {
  activePaid: AvailableCountMetric
  activeFreeAccounts: UnavailableMetric
  trials: AvailableCountMetric
  newPaid: AvailableCountMetric & {
    previousCount: number | null
    comparisonAvailable: boolean
  }
  canceled: AvailableCountMetric
  pastDue: AvailableCountMetric
  failedPayments: AvailableCountMetric
  premiumUsers: AvailableCountMetric & { note?: string }
  mrr: AvailableCountMetric & {
    byCurrency: MrrCurrencyRow[]
    subscribers: number
    previousByCurrency: MrrCurrencyRow[] | null
    previousSubscribers: number | null
    comparisonAvailable: boolean
    pastDueIncluded: number
    basis: 'gross'
    note: string
  }
  churn: AvailableCountMetric & {
    rate: number | null
    canceledInWindow: number
    cohortStart: number
    formula: string
  }
  conversionRate: UnavailableMetric
  planDistribution: AvailableCountMetric & { rows: PlanDistributionRow[] }
  growthDaily: {
    status: 'available'
    daily: { date: string; starts: number; cancels: number }[]
  }
}

export type AvailableCountMetric =
  | ({ status: 'available' } & Record<string, any>)
  | UnavailableMetric

export interface AdminBillingData {
  ok: true
  configured: boolean
  /** Set when configured=false because the export exists but is malformed. */
  configError?: string
  provider?: string | null
  providerDashboardUrl?: string | null
  dataSource?: {
    source: string
    generatedAt: string | null
    coverageFrom: string | null
  }
  generatedAt: string
  range: { from: string; to: string; spanDays: number }
  comparison: { from: string; to: string }
  metrics: AdminBillingMetrics
  plans?: AdminBillingPlan[]
  subscriptions?: AdminBillingSub[]
  notes?: string[]
}

export const subscriptionStatusLabel = (s: AdminSubscriptionStatus): string =>
  s === 'past_due' ? 'Past due' : s.charAt(0).toUpperCase() + s.slice(1)

export const intervalLabel = (i: AdminBillingSub['interval']): string =>
  i === 'month' ? 'Monthly' : i === 'quarter' ? 'Quarterly' : i === 'year' ? 'Yearly' : 'One-time'

// ==========================================================================
// Growth & product analytics (Phase 4) — /api/admin/analytics wire shapes.
// Every figure is computed server-side; the client renders statuses using
// the same component patterns as Overview/Subscriptions.
// ==========================================================================

export interface AdminAnalyticsData {
  ok: true
  /** A product-event log exists on the server (it may be empty — honest). */
  configured: boolean
  generatedAt: string
  range: { from: string; to: string; spanDays: number }
  comparison: { from: string; to: string }
  dataSource: {
    totalEvents: number
    deduped: number
    dropped: number
    coverageFrom: string | null
    unitTerm: string
  }
  kpis: {
    activeCurrent: CountKpi
    totalEvents: CountKpi
    newUnits: CountKpi
    returningUnits: { units: number }
    reactivatedUnits: { units: number; gapDays: number }
    inactiveUnits: { units: number }
  }
  activation: {
    events: string[]
    windowDays: number
    /** null when there is no measurable new-device cohort in the window. */
    ratePct: number | null
    activated: number
    of: number
  }
  trends: {
    dailyActive: { date: string; count: number }[]
    dailyEvents: { date: string; count: number }[]
    /** Weekly active devices; trailing bucket carries partial: true. */
    weekly: { weekStart: string; count: number; partial: boolean }[]
  }
  funnel: {
    available: boolean
    reason: string | null
    steps: {
      key: string
      label: string
      /** Unique devices reaching this step — NEVER event counts. */
      units: number
      shareOfFirst: number
      stepThrough: number
    }[]
  }
  cohorts: {
    cohortStart: string
    /** Devices first seen in the cohort week — the cohort denominator. */
    size: number
    cells: Record<string, { retained: number; pct: number; complete: true } | { complete: false }>
  }[]
  adoption: {
    type: string
    label: string
    events: number
    previousEvents: number
    units: number
    previousUnits: number
  }[]
  disclaimer: string
  definitions: Record<string, string>
  notes?: string[]
}

/** Numeric KPI with the previous-window equivalent when covered. */
export interface CountKpi {
  units: number
  prevUnits: number
  delta: number
  /** Events variant (for the events KPI); aligned with `units` in shape. */
  events?: number
  prevEvents?: number
}

// ==========================================================================
// Operations (Phase 5) — support, announcements, audit, health wire shapes.
// ==========================================================================

export type SupportStatus = 'new' | 'in_progress' | 'resolved' | 'closed'
export type SupportCategory = 'feedback' | 'bug' | 'support_request'
export type SupportPriority = 'low' | 'medium' | 'high'

export interface AdminSupportTicket {
  id: string
  subject: string
  category: SupportCategory
  priority: SupportPriority
  status: SupportStatus
  createdAt: string
  updatedAt: string
  body: string | null
  userLabel: string | null
  accountId: string | null
  assignee: string | null
  internalNotes: { ts: string; note: string; author: string }[]
}

export interface AdminSupportData {
  ok: true
  configured: boolean
  configError?: string
  generatedAt: string
  source?: string | null
  dataSource?: { totalTickets: number; dropped: number; rejected: unknown }
  tickets: AdminSupportTicket[]
  counts: Record<SupportStatus, number>
  notes: string[]
}

export interface AdminAnnouncement {
  id: string
  title: string
  body: string
  status: 'draft' | 'published' | 'cancelled'
  audienceNote: string | null
  createdAt: string
  publishedAt: string | null
  servedCount: number
  lastServedAt: string | null
}

export interface AdminAnnouncementsData {
  ok: true
  configured: boolean
  configError?: string
  generatedAt: string
  announcements: AdminAnnouncement[]
  counts: { draft: number; published: number; cancelled: number }
  notes: string[]
}

export interface AdminAuditEvent {
  ts: string
  type: string
  outcome?: string
  refId?: string
  note?: string
  reqId?: string
}

export interface AdminAuditData {
  ok: true
  generatedAt: string
  range: { from: string; to: string; spanDays: number }
  actor: string
  appendOnlyNote: string
  events: AdminAuditEvent[]
  total: number
}

export interface AdminHealthData {
  ok: true
  generatedAt: string
  windowDays: number
  uptime: { startedAt: string | null; ms: number | null }
  errors: {
    aiExtract: number
    aiVerify: number
    adminLoginFailures: number
    adminDenied: number
    ingestRejected: number
    intakeRejected: number
  }
  aiSuccesses: number
  integrations: {
    aiProvider: string
    billing: { ok: boolean | null; note: string }
    announcementsFeed: string
  }
  unavailable: string[]
}
