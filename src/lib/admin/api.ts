import type {
  AdminRange,
} from './range'
import type {
  AdminOverviewData,
  AdminSessionInfo,
  AdminBillingData,
  AdminAnalyticsData,
  AdminSupportData,
  AdminSupportTicket,
  AdminAnnouncementsData,
  AdminAnnouncement,
  AdminAuditData,
  AdminHealthData,
} from './types'

/**
 * /api/admin/* client (Phase 1).
 *
 * The admin session lives in an HttpOnly cookie issued by the server; the
 * cookie is sent automatically for same-origin requests and can never be
 * read from JavaScript. All authorization decisions happen server-side —
 * callers treat a 401 as "show the sign-in screen", nothing more.
 */

export class AdminApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'AdminApiError'
    this.status = status
    this.code = code
  }
}

const jsonError = async (res: Response): Promise<AdminApiError> => {
  let code = `HTTP_${res.status}`
  let message = `Request failed (HTTP ${res.status}).`
  try {
    const body = (await res.json()) as { code?: string; error?: string }
    if (body.code) code = body.code
    if (body.error) message = body.error
  } catch {
    // Non-JSON error body keeps the generic message.
  }
  return new AdminApiError(res.status, code, message)
}

const checkStartup = (e: unknown): AdminApiError =>
  e instanceof TypeError
    ? new AdminApiError(0, 'SERVER_UNAVAILABLE', 'The Monovies server is not reachable. Start it with `node server.mjs`.')
    : e instanceof AdminApiError ? e : new AdminApiError(0, 'NETWORK', 'Unexpected network error.')

/**
 * Verify the admin session cookie. Returns null when signed out (a 401 is an
 * expected, quiet outcome here — it is the check, not a failure).
 */
export const fetchAdminSession = async (): Promise<AdminSessionInfo | null> => {
  try {
    const res = await fetch('/api/admin/session', { credentials: 'same-origin' })
    if (res.status === 401) return null
    if (!res.ok) throw await jsonError(res)
    return (await res.json()) as AdminSessionInfo
  } catch (e) {
    if (e instanceof AdminApiError && e.status === 401) return null
    throw checkStartup(e)
  }
}

export const adminLogin = async (password: string): Promise<{ ok: true; expiresAt: string }> => {
  let res: Response
  try {
    res = await fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })
  } catch (e) {
    throw checkStartup(e)
  }
  if (!res.ok) throw await jsonError(res)
  return (await res.json()) as { ok: true; expiresAt: string }
}

export const adminLogout = async (): Promise<void> => {
  try {
    await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' })
  } catch (e) {
    throw checkStartup(e)
  }
}

export const is401 = (e: unknown): boolean =>
  e instanceof AdminApiError && e.status === 401

/**
 * Subscription & revenue metrics for the window (Phase 3). The server
 * computes every figure from the operator-provided billing export.
 */
export const fetchAdminBilling = async (range: AdminRange): Promise<AdminBillingData> => {
  const params = new URLSearchParams({
    from: new Date(range.fromMs).toISOString(),
    to: new Date(range.toMs).toISOString(),
  })
  let res: Response
  try {
    res = await fetch(`/api/admin/billing?${params.toString()}`, { credentials: 'same-origin' })
  } catch (e) {
    throw checkStartup(e)
  }
  if (!res.ok) throw await jsonError(res)
  const data = (await res.json()) as AdminBillingData
  if (!data || !data.metrics) throw new AdminApiError(0, 'MALFORMED', 'The server returned an unexpected billing payload.')
  return data
}

/**
 * Ask the server for the provider-dashboard URL of one billing reference
 * (Phase 3 §6). The URL is constructed SERVER-side from the configured
 * providerDashboardUrl + a whitelist-checked reference id, and the request
 * is audited in the server event log — the client never builds provider
 * links itself.
 */
export const adminProviderLink = async (
  subscriptionId: string,
  refKind: 'customer' | 'subscription' | 'invoice'
): Promise<{ url: string }> => {
  let res: Response
  try {
    res = await fetch('/api/admin/billing/open-link', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscriptionId, refKind }),
    })
  } catch (e) {
    throw checkStartup(e)
  }
  if (!res.ok) throw await jsonError(res)
  return (await res.json()) as { url: string }
}

/**
 * Overview metrics for the resolved window. `range.prev*` is included in the
 * query for transparency and logging symmetry, but the server derives the
 * comparison window itself from `from`/`to` — the trusted backend owns the
 * math, the client only displays it.
 */
export const fetchAdminOverview = async (range: AdminRange): Promise<AdminOverviewData> => {
  const params = new URLSearchParams({
    from: new Date(range.fromMs).toISOString(),
    to: new Date(range.toMs).toISOString(),
  })
  let res: Response
  try {
    res = await fetch(`/api/admin/overview?${params.toString()}`, { credentials: 'same-origin' })
  } catch (e) {
    throw checkStartup(e)
  }
  if (!res.ok) throw await jsonError(res)
  const data = (await res.json()) as AdminOverviewData
  if (!data || !data.metrics) throw new AdminApiError(0, 'MALFORMED', 'The server returned an unexpected overview payload.')
  return data
}

/**
 * Growth & product analytics for the window (Phase 4). All math is done by
 * the server from the product-event log; the client renders statuses.
 */
export const fetchAdminAnalytics = async (range: AdminRange): Promise<AdminAnalyticsData> => {
  const params = new URLSearchParams({
    from: new Date(range.fromMs).toISOString(),
    to: new Date(range.toMs).toISOString(),
  })
  let res: Response
  try {
    res = await fetch(`/api/admin/analytics?${params.toString()}`, { credentials: 'same-origin' })
  } catch (e) {
    throw checkStartup(e)
  }
  if (!res.ok) throw await jsonError(res)
  const data = (await res.json()) as AdminAnalyticsData
  if (!data || typeof data.kpis !== 'object') throw new AdminApiError(0, 'MALFORMED', 'The server returned an unexpected analytics payload.')
  return data
}

// ==========================================================================
// Operations (Phase 5). Every admin mutation is re-authorized server-side;
// 403 means the role lacks the permission, 401 means signed out.
// ==========================================================================

export const fetchAdminSupport = async (): Promise<AdminSupportData> => {
  let res: Response
  try {
    res = await fetch('/api/admin/support', { credentials: 'same-origin' })
  } catch (e) {
    throw checkStartup(e)
  }
  if (res.status === 401) throw await jsonError(res)
  if (!res.ok) throw await jsonError(res)
  const data = (await res.json()) as AdminSupportData
  if (!data || typeof data.configured !== 'boolean') throw new AdminApiError(0, 'MALFORMED', 'The server returned an unexpected support payload.')
  return data
}

/** Status transition / assignment / internal note on one support ticket. */
export const adminSupportUpdate = async (payload: {
  id: string
  status?: AdminSupportTicket['status']
  assignee?: string | null
  internalNote?: string | null
}): Promise<{ ticket: AdminSupportTicket; reqId: string }> => {
  let res: Response
  try {
    res = await fetch('/api/admin/support/update', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch (e) {
    throw checkStartup(e)
  }
  if (!res.ok) throw await jsonError(res)
  const data = (await res.json()) as { ok: true; ticket: AdminSupportTicket; reqId: string }
  return { ticket: data.ticket, reqId: data.reqId }
}

export const fetchAdminAnnouncements = async (): Promise<AdminAnnouncementsData> => {
  let res: Response
  try {
    res = await fetch('/api/admin/announcements', { credentials: 'same-origin' })
  } catch (e) {
    throw checkStartup(e)
  }
  if (!res.ok) throw await jsonError(res)
  const data = (await res.json()) as AdminAnnouncementsData
  if (!data || typeof data.configured !== 'boolean') throw new AdminApiError(0, 'MALFORMED', 'The server returned an unexpected announcements payload.')
  return data
}

const adminJson = async (
  url: string,
  payload: Record<string, unknown>,
): Promise<{ ok: true; announcement?: AdminAnnouncement; reqId?: string }> => {
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch (e) {
    throw checkStartup(e)
  }
  if (!res.ok) throw await jsonError(res)
  return (await res.json()) as { ok: true; announcement?: AdminAnnouncement; reqId?: string }
}

export const adminAnnouncementCreate = async (payload: {
  title: string
  body: string
  audienceNote?: string | null
}): Promise<AdminAnnouncement> => {
  const res = await adminJson('/api/admin/announcements/create', payload)
  if (!res.announcement) throw new AdminApiError(0, 'MALFORMED', 'The server did not return the created announcement.')
  return res.announcement
}

export const adminAnnouncementUpdate = async (payload: {
  id: string
  title?: string
  body?: string
  audienceNote?: string | null
}): Promise<AdminAnnouncement> => {
  const res = await adminJson('/api/admin/announcements/update', payload)
  if (!res.announcement) throw new AdminApiError(0, 'MALFORMED', 'The server did not return the updated announcement.')
  return res.announcement
}

export const adminAnnouncementSend = async (payload: {
  id: string
  confirmed: boolean
}): Promise<AdminAnnouncement> => {
  const res = await adminJson('/api/admin/announcements/send', payload)
  if (!res.announcement) throw new AdminApiError(0, 'MALFORMED', 'The server did not return the published announcement.')
  return res.announcement
}

export const fetchAdminAudit = async (range: AdminRange): Promise<AdminAuditData> => {
  const params = new URLSearchParams({
    from: new Date(range.fromMs).toISOString(),
    to: new Date(range.toMs).toISOString(),
  })
  let res: Response
  try {
    res = await fetch(`/api/admin/audit?${params.toString()}`, { credentials: 'same-origin' })
  } catch (e) {
    throw checkStartup(e)
  }
  if (!res.ok) throw await jsonError(res)
  const data = (await res.json()) as AdminAuditData
  if (!data || !Array.isArray(data.events)) throw new AdminApiError(0, 'MALFORMED', 'The server returned an unexpected audit payload.')
  return data
}

export const fetchAdminHealth = async (): Promise<AdminHealthData> => {
  let res: Response
  try {
    res = await fetch('/api/admin/health', { credentials: 'same-origin' })
  } catch (e) {
    throw checkStartup(e)
  }
  if (!res.ok) throw await jsonError(res)
  const data = (await res.json()) as AdminHealthData
  if (!data || typeof data.errors !== 'object') throw new AdminApiError(0, 'MALFORMED', 'The server returned an unexpected health payload.')
  return data
}
