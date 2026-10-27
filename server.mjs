/**
 * Minimal production server for nativJournal.
 *
 * - Serves the static Vite build in ./dist
 * - Exposes POST /api/extract-trade, which forwards a chart screenshot to
 *   a vision-capable model via the OpenRouter unified API
 *   (https://openrouter.ai/api/v1) and returns normalized trade fields.
 *
 * The provider secret key lives ONLY in the OPENROUTER_API_KEY environment
 * variable on this server. It is never sent to, or readable by, the browser.
 *
 * Run:  OPENROUTER_API_KEY=sk-or-... node server.mjs   (PORT defaults to 3000)
 */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import {
  normaliseBillingExport,
  buildBillingSummary,
  monthlyMrrAmount,
} from './server-admin/billingMetrics.mjs'
import {
  normaliseProductEvents,
  computeProductAnalytics,
  isProductEventType,
  ID_PATTERN,
  ACTIVATION_EVENTS,
  ACTIVATION_WINDOW_DAYS,
  REACTIVATION_GAP_DAYS,
} from './server-admin/productMetrics.mjs'
import { DEFAULT_ADMIN_ROLE, requirePermission } from './server-admin/permissions.mjs'
import {
  normaliseTickets,
  normaliseAnnouncements,
  serializePublicAnnouncement,
  SUPPORT_STATUSES,
  ANNOUNCEMENT_MAX_TITLE,
  ANNOUNCEMENT_MAX_BODY,
} from './server-admin/opsStore.mjs'
const SUPPORT_PRIORITIES_VALID = new Set(['low', 'medium', 'high'])

/** Honest-source documentation surfaced in the module payloads (PRD §2/§3). */
const SUPPORT_MODULE_NOTES = () => ([
  'No section of the trading app collects feedback yet; the records here come from server-data/support/tickets.json (operator/integration-provided) or POST /api/support/intake (rate-limited, not yet wired to any UI).',
  'The store is never seeded: an empty file (or none) means an empty support module, not fabricated tickets.',
  'Audit trail: every status change, assignment or note is recorded in the server event log (id + what changed, never ticket contents).',
])
const ANNOUNCEMENT_MODULE_NOTES = () => ([
  'Channel: in-app feed only — GET /api/announcements serves published announcements to anonymous app clients; the successful HTTP serve is recorded as servedCount/lastServedAt (labelled "served", never "delivered" or "read").',
  'No e-mail or push channel exists in this build, so none is claimed or offered; scheduling is not implemented because no reliable scheduler runs here.',
  'Audience targeting requires a user registry — none exists, so Announcements carry an optional free-text audience note instead of a fake selector.',
  'Publish is exactly-once: a sent announcement is immutable and cannot be double-sent; sends are audited (id + channel, never content).',
])

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(__dirname, 'dist')
const PORT = Number(process.env.PORT || 3000)

// Minimal .env loader (no dependency): untracked local file only.
try {
  const envRaw = fs.readFileSync(path.join(__dirname, '.env'), 'utf8')
  for (const line of envRaw.split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (m && process.env[m[1]] === undefined) {
      let v = m[2]
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
      process.env[m[1]] = v
    }
  }
} catch {
  // No local .env — environment variables still apply.
}

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || ''
// Single router slug — OpenRouter itself selects an eligible free vision
// model. Do NOT maintain a manual list of free models here.
const OPENROUTER_MODEL = (process.env.OPENROUTER_MODEL || 'openrouter/free').trim() || 'openrouter/free'
const OPENROUTER_TIMEOUT_MS = 180000
const RETRY_DELAY_MS = 2000
const MAX_BODY_BYTES = 8 * 1024 * 1024

// ---------------------------------------------------------------------------
// Admin panel (Phase 1).
//
// Trusted authorization lives HERE, on the server. There is no user registry
// or billing integration in this build (the client-side session flag is a
// demo affordance, not an auth system), so the admin panel gates on a single
// operator credential configured in the untracked .env:
//
//   ADMIN_PASSWORD=<high-entropy secret>   (no default — admin stays closed)
//
// A correct password is exchanged for a short-lived HMAC-signed, HttpOnly,
// SameSite=Strict cookie; every /api/admin/* data endpoint re-verifies that
// cookie per request. The HMAC key is derived from the password, so rotating
// it instantly invalidates all issued cookies. No public admin registration
// flow exists and none is planned (PRD Phase 1 §2).
// The cookie is the session; admin state is never trusted from the client.
// ---------------------------------------------------------------------------

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || ''
const ADMIN_COOKIE = 'monovies_admin_session'
const ADMIN_TTL_MS = 12 * 60 * 60 * 1000
const ADMIN_MAX_RANGE_DAYS = 366

/** Login throttling: only counts failures, keyed by remote address. */
const ADMIN_LOGIN_MAX_FAILURES = 8
const ADMIN_LOCKOUT_MS = 15 * 60 * 1000
const adminLoginState = new Map()

const sha256Buf = (text) => crypto.createHash('sha256').update(text).digest()

/**
 * Timing-safe credential compare. Both sides run through sha256 so lengths
 * match regardless of the candidate input, and the digest of the configured
 * password never appears in timing-measurable lowercase comparisons.
 */
const adminPasswordMatches = (candidate) => {
  if (!ADMIN_PASSWORD || typeof candidate !== 'string') return false
  return crypto.timingSafeEqual(sha256Buf(candidate), sha256Buf(ADMIN_PASSWORD))
}

/** HMAC key for issued cookies. Prefers an explicit session secret; falls
 *  back to a key derived from the operator password (rotation kills cookies). */
const ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || ''
const adminSessionKey = () =>
  crypto.createHash('sha256').update(
    ADMIN_SESSION_SECRET
      ? `secret:${ADMIN_SESSION_SECRET}`
      : `${ADMIN_PASSWORD}:monovies-admin-session-v1`
  ).digest()

const adminSign = (payload) =>
  crypto.createHmac('sha256', adminSessionKey()).update(payload).digest('base64url')

/** Bumped on admin logout; every token embeds the epoch it was issued in. */
let adminEpoch = 0

const issueAdminToken = () => {
  const payload = `${Date.now()}.${ADMIN_TTL_MS}.${adminEpoch}`
  return `${payload}.${adminSign(payload)}`
}

/** Returns the expiry epoch ms for a valid token, else null. Always compares
 *  via timingSafeEqual, re-checks the TTL AND the logout epoch, so replaying
 *  a copied cookie after logout is rejected server-side (single operator
 *  credential ⇒ one global epoch, no per-session bookkeeping in Phase 1). */
const verifyAdminToken = (token) => {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 4) return null
  const [issued, ttl, epoch, sig] = parts
  const payload = `${issued}.${ttl}.${epoch}`
  const expected = adminSign(payload)
  const sigBuf = Buffer.from(sig)
  const expectedBuf = Buffer.from(expected)
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) return null
  const issuedMs = Number(issued)
  const ttlMs = Number(ttl)
  if (!Number.isFinite(issuedMs) || !Number.isFinite(ttlMs) || ttlMs !== ADMIN_TTL_MS) return null
  if (Number(epoch) !== adminEpoch) return null
  const expiresAt = issuedMs + ttlMs
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return null
  return expiresAt
}

const parseCookies = (req) => {
  const out = {}
  const header = req.headers.cookie
  if (!header) return out
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx > 0) out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim()
  }
  return out
}

/** Session check for a request. Returns expiry ms or null when unauthorized. */
const adminSessionFromRequest = (req) => verifyAdminToken(parseCookies(req)[ADMIN_COOKIE])

const requestIsSecure = (req) =>
  req.socket?.encrypted === true || (req.headers['x-forwarded-proto'] || '').includes('https')

const adminCookieHeader = (token, maxAgeSeconds, secure) =>
  `${ADMIN_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`

// Honest data-sourcing declarations. The server owns the truth about what its
// data can answer, so the Overview has no invented metrics.
const NO_USER_SOURCE =
  'No server-side user account registry exists in this build. This metric becomes available once user accounts are stored and timestamped on the server (planned phase).'
const NO_BILLING_SOURCE =
  'No billing integration exists in this build. This metric becomes available once subscription and payment events are recorded server-side (planned phase).'
const unavailableMetric = (reason) => ({ status: 'unavailable', reason })

// ---------------------------------------------------------------------------
// Server event log — the Overview's only live data source in this phase.
// Append-only JSONL of events that ACTUALLY happen on this server (admin
// sign-ins, admin API denials, AI route usage, server starts). No history is
// seeded and nothing is fabricated: a fresh install legitimately shows an
// empty activity trail until real events occur. Credential material and
// client payload data are never written — only the event type and moment.
// ---------------------------------------------------------------------------

const SERVER_DATA_DIR = path.join(__dirname, 'server-data')
const EVENTS_FILE = path.join(SERVER_DATA_DIR, 'server-events.jsonl')
const EVENTS_MAX_BYTES = 2 * 1024 * 1024
const EVENTS_KEEP_ON_ROTATE = 4000

/**
 * Append one audit-log record. ONLY the fields below are ever written —
 * never passwords, tokens, payment data or user content (PRD §4):
 *   { ts, type, outcome?, refId?, note?, reqId? }
 * `refId` carries a short resource identifier (announcement/ticket id),
 * `note` an operator-provided internal reason (≤300 chars) for sensitive
 * actions, `reqId` a per-request correlation id. The log is append-only on
 * this server: no route exposes edit or delete.
 */
const appendServerEvent = (type, outcome = null, extra = null) => {
  try {
    fs.mkdirSync(SERVER_DATA_DIR, { recursive: true })
    // Rotation: keep the newest events when the log outgrows its budget.
    if (fs.existsSync(EVENTS_FILE) && fs.statSync(EVENTS_FILE).size > EVENTS_MAX_BYTES) {
      const lines = fs.readFileSync(EVENTS_FILE, 'utf8').trimEnd().split('\n')
      const keep = lines.slice(Math.max(0, lines.length - EVENTS_KEEP_ON_ROTATE))
      if (keep.length > 0) fs.writeFileSync(EVENTS_FILE, `${keep.join('\n')}\n`)
    }
    const record = { ts: new Date().toISOString(), type }
    if (outcome) record.outcome = outcome
    if (extra) {
      const refId = typeof extra.refId === 'string' ? extra.refId.slice(0, 80) : null
      const note = typeof extra.note === 'string' ? extra.note.slice(0, 300) : null
      const reqId = typeof extra.reqId === 'string' ? extra.reqId.slice(0, 40) : null
      if (refId) record.refId = refId
      if (note) record.note = note
      if (reqId) record.reqId = reqId
    }
    fs.appendFileSync(EVENTS_FILE, `${JSON.stringify(record)}\n`)
  } catch {
    // Logging must never break request handling.
  }
}

/** All logged events inside [from, to) epoch ms. Malformed lines are dropped. */
const eventsBetween = (from, to) => {
  let raw = ''
  try {
    raw = fs.readFileSync(EVENTS_FILE, 'utf8')
  } catch {
    return []
  }
  const out = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try {
      const rec = JSON.parse(line)
      const ts = Date.parse(rec.ts)
      if (!Number.isFinite(ts) || ts < from || ts >= to) continue
      const type = typeof rec.type === 'string' && rec.type !== '' ? rec.type.slice(0, 60) : null
      if (!type) continue
      out.push({
        ts, type,
        outcome: typeof rec.outcome === 'string' ? rec.outcome.slice(0, 20) : null,
        refId: typeof rec.refId === 'string' ? rec.refId.slice(0, 80) : null,
        note: typeof rec.note === 'string' ? rec.note.slice(0, 300) : null,
        reqId: typeof rec.reqId === 'string' ? rec.reqId.slice(0, 40) : null,
      })
    } catch {
      // One malformed line never takes down the whole read.
    }
  }
  return out
}

/**
 * Build the Overview metric payload for a validated [from, to) window.
 * All bucketing is UTC (documented convention); "previous period" is the
 * immediately preceding window of identical length, so presets and custom
 * ranges compare against an equivalent span.
 */
const buildAdminOverview = (from, to) => {
  const span = to - from
  const current = eventsBetween(from, to)
  const previous = eventsBetween(from - span, from)

  const groupByType = (events) => {
    const map = {}
    for (const e of events) {
      const key = e.type + (e.outcome ? `:${e.outcome}` : '')
      map[key] = (map[key] ?? 0) + 1
    }
    return map
  }
  const byType = groupByType(current)
  const previousByType = groupByType(previous)

  // Fill every day of the window (UTC midnight buckets) so charts show
  // zero-count days instead of skipping them.
  const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10)
  const countsByDay = new Map()
  for (const e of current) {
    const key = dayKey(e.ts)
    countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1)
  }
  const daily = []
  for (let t = Math.floor(from / 86400000) * 86400000; t < to; t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10)
    daily.push({ date, count: countsByDay.get(date) ?? 0 })
  }

  const count = (map, key) => map[key] ?? 0

  return {
    totalUsers: unavailableMetric(NO_USER_SOURCE),
    newRegistrations: unavailableMetric(NO_USER_SOURCE),
    dau: unavailableMetric(NO_USER_SOURCE),
    wau: unavailableMetric(NO_USER_SOURCE),
    mau: unavailableMetric(NO_USER_SOURCE),
    inactiveUsers: unavailableMetric(NO_USER_SOURCE),
    premiumUsers: unavailableMetric(NO_USER_SOURCE),
    freeUsers: unavailableMetric(NO_USER_SOURCE),
    mrr: unavailableMetric(NO_BILLING_SOURCE),
    newPaidSubscriptions: unavailableMetric(NO_BILLING_SOURCE),
    churnedSubscriptions: unavailableMetric(NO_BILLING_SOURCE),
    failedPayments: unavailableMetric(NO_BILLING_SOURCE),
    systemEvents: {
      status: 'available',
      total: current.length,
      previousTotal: previous.length,
      delta: current.length - previous.length,
      adminLogins: count(byType, 'admin_login:success'),
      previousAdminLogins: count(previousByType, 'admin_login:success'),
      adminLoginFailures: count(byType, 'admin_login:failure'),
      previousAdminLoginFailures: count(previousByType, 'admin_login:failure'),
      aiRequests:
        count(byType, 'ai_extract:success') + count(byType, 'ai_extract:error') +
        count(byType, 'ai_verify:success') + count(byType, 'ai_verify:error'),
      byType,
      previousByType,
      daily,
      recent: current.slice(-25).reverse().map(e => ({
        ts: new Date(e.ts).toISOString(),
        type: e.type,
        ...(e.outcome ? { outcome: e.outcome } : {}),
      })),
    },
  }
}

// ---------------------------------------------------------------------------
// Billing export loader (Phase 3 — the clearly-identified integration
// placeholder). Monovise has NO billing provider in this build, so the
// Subscriptions module reads an operator-provided export from
// server-data/billing/subscriptions.json (gitignored), whose schema is
// documented in ADMIN_PANEL.md. The server never invents records: when the
// file is absent or invalid, every subscription metric reports why it is
// unavailable. The loader caches by mtime so each request is cheap.
// ---------------------------------------------------------------------------
const BILLING_FILE = path.join(SERVER_DATA_DIR, 'billing', 'subscriptions.json')
let billingCache = { mtime: null, parsed: null }
const loadBilling = () => {
  let stat
  try {
    stat = fs.statSync(BILLING_FILE)
  } catch {
    if (billingCache.parsed !== 'missing') {
      console.log('[billing] no billing export configured (server-data/billing/subscriptions.json)')
      billingCache = { mtime: null, parsed: 'missing' }
    }
    return null
  }
  if (billingCache.parsed !== 'missing' && billingCache.mtime === stat.mtimeMs) {
    return billingCache.parsed
  }
  try {
    const parsed = normaliseBillingExport(JSON.parse(fs.readFileSync(BILLING_FILE, 'utf8')))
    billingCache = { mtime: stat.mtimeMs, parsed: parsed.valid ? parsed : { valid: false, reason: parsed.reason } }
    console.log(
      `[billing] export loaded: provider=${parsed.provider ?? 'unnamed'} ` +
      `plans=${parsed.plans.length} subs=${parsed.subscriptions.length}`
    )
  } catch (e) {
    billingCache = { mtime: stat.mtimeMs, parsed: { valid: false, reason: `The billing export could not be parsed as JSON (${e.message}).` } }
  }
  return billingCache.parsed
}

// ---------------------------------------------------------------------------
// Product-event ingest + analytics source (Phase 4). The client posts small,
// validated, pseudonymous product events (see src/lib/analytics/track.ts);
// they land in an append-only JSONL that the Growth module reads. Privacy:
// ONLY type/moment/anonymous-device-id/one small optional integer are stored
// — never IP, user-agent, credentials, journal text or financial data. The
// server stamps every record's timestamp itself; client clocks are ignored.
// ---------------------------------------------------------------------------
const PRODUCT_EVENTS_FILE = path.join(SERVER_DATA_DIR, 'product-events.jsonl')
const PRODUCT_EVENTS_MAX_BYTES = 2 * 1024 * 1024
const PRODUCT_EVENTS_KEEP_ON_ROTATE = 6000
// Ingest budget per remote address (a burst of beacons stays well inside it).
const PRODUCT_INGEST_MAX_PER_MIN = 60
const productIngestState = new Map() // remote -> { windowStart, count }
// Duplicate suppression in memory: recent eventIds (client retries, beacon
// double-fires). Full dedupe still happens at analysis time (first wins).
const productRecentEventIds = new Map() // eventId -> ts
const PRODUCT_RECENT_EVENT_ID_CAP = 2000

const appendProductEvent = (record) => {
  try {
    fs.mkdirSync(SERVER_DATA_DIR, { recursive: true })
    if (fs.existsSync(PRODUCT_EVENTS_FILE) && fs.statSync(PRODUCT_EVENTS_FILE).size > PRODUCT_EVENTS_MAX_BYTES) {
      const lines = fs.readFileSync(PRODUCT_EVENTS_FILE, 'utf8').trimEnd().split('\n')
      const keep = lines.slice(Math.max(0, lines.length - PRODUCT_EVENTS_KEEP_ON_ROTATE))
      if (keep.length > 0) fs.writeFileSync(PRODUCT_EVENTS_FILE, `${keep.join('\n')}\n`)
    }
    fs.appendFileSync(PRODUCT_EVENTS_FILE, `${JSON.stringify(record)}\n`)
  } catch {
    // Ingest must never break a request path.
  }
}

/** All VALID product events. Cached (mtime+size) until the file changes. */
let productEventsCache = { mtimeMs: null, size: null, parsed: undefined }
const loadProductEvents = () => {
  let stat
  try {
    stat = fs.statSync(PRODUCT_EVENTS_FILE)
  } catch {
    productEventsCache = { mtimeMs: null, size: null, parsed: undefined }
    return undefined // file absent — distinct from "present but empty"
  }
  if (
    productEventsCache.parsed !== undefined &&
    productEventsCache.mtimeMs === stat.mtimeMs &&
    productEventsCache.size === stat.size
  ) {
    return productEventsCache.parsed
  }
  const records = []
  try {
    const raw = fs.readFileSync(PRODUCT_EVENTS_FILE, 'utf8')
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue
      try {
        records.push(JSON.parse(line))
      } catch {
        // One malformed line never takes down the whole read.
      }
    }
  } catch {
    productEventsCache = { mtimeMs: stat.mtimeMs, size: stat.size, parsed: undefined }
    return undefined
  }
  // Validation + eventId dedupe (first wins — server ts ordering) live in
  // the tested pure module; the server only reads the file.
  const norm = normaliseProductEvents(records)
  productEventsCache = { mtimeMs: stat.mtimeMs, size: stat.size, parsed: norm }
  console.log(
    `[analytics] product events loaded: kept=${norm.events.length} ` +
    `deduped=${norm.deduped} dropped=${norm.dropped}`
  )
  return norm
}

// ---------------------------------------------------------------------------
// Operations stores (Phase 5): support tickets + announcements. Plain JSON
// under server-data/ (gitignored), operator-owned and integration-ready.
// A store file that does not exist is an HONEST empty state — nothing is
// seeded or fabricated. Mutations are atomic (tmp file + rename) and audited.
// ---------------------------------------------------------------------------
const writeJsonAtomic = (file, obj) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`)
  fs.renameSync(tmp, file)
}

// ---- Support tickets ------------------------------------------------------
const SUPPORT_FILE = path.join(SERVER_DATA_DIR, 'support', 'tickets.json')
let supportCache = { mtimeMs: null, size: null, parsed: undefined }
/** Raw parsed store doc ({source, generatedAt, tickets}) or undefined. */
const loadSupportDoc = () => {
  let stat
  try {
    stat = fs.statSync(SUPPORT_FILE)
  } catch {
    supportCache = { mtimeMs: null, size: null, parsed: undefined }
    return undefined
  }
  if (
    supportCache.parsed !== undefined &&
    supportCache.mtimeMs === stat.mtimeMs &&
    supportCache.size === stat.size
  ) return supportCache.parsed
  try {
    const doc = JSON.parse(fs.readFileSync(SUPPORT_FILE, 'utf8'))
    supportCache = { mtimeMs: stat.mtimeMs, size: stat.size, parsed: doc }
    return doc
  } catch {
    supportCache = { mtimeMs: stat.mtimeMs, size: stat.size, parsed: null }
    return null // file exists but unparseable → configError, never invented data
  }
}
const invalidateSupportCache = () => { supportCache.parsed = undefined }

const serializeTicket = (t) => ({
  id: t.id,
  subject: t.subject,
  category: t.category,
  priority: t.priority,
  status: t.status,
  createdAt: new Date(t.createdAt).toISOString(),
  updatedAt: new Date(t.updatedAt).toISOString(),
  body: t.body ?? null,
  userLabel: t.userLabel ?? null,
  accountId: t.accountId ?? null,
  assignee: t.assignee ?? null,
  internalNotes: (t.internalNotes ?? []).map(n => ({
    ts: new Date(n.ts).toISOString(),
    note: n.note,
    author: n.author ?? 'operator',
  })),
})

// ---- Announcements --------------------------------------------------------
const ANNOUNCEMENTS_FILE = path.join(SERVER_DATA_DIR, 'announcements', 'store.json')
let announcementsCache = { mtimeMs: null, size: null, parsed: undefined }
const loadAnnouncementsDoc = () => {
  let stat
  try {
    stat = fs.statSync(ANNOUNCEMENTS_FILE)
  } catch {
    announcementsCache = { mtimeMs: null, size: null, parsed: undefined }
    return undefined
  }
  if (
    announcementsCache.parsed !== undefined &&
    announcementsCache.mtimeMs === stat.mtimeMs &&
    announcementsCache.size === stat.size
  ) return announcementsCache.parsed
  try {
    const doc = JSON.parse(fs.readFileSync(ANNOUNCEMENTS_FILE, 'utf8'))
    announcementsCache = { mtimeMs: stat.mtimeMs, size: stat.size, parsed: doc }
    return doc
  } catch {
    announcementsCache = { mtimeMs: stat.mtimeMs, size: stat.size, parsed: null }
    return null
  }
}
const invalidateAnnouncementsCache = () => { announcementsCache.parsed = undefined }

const serializeAnnouncement = (a) => ({
  id: a.id,
  title: a.title,
  body: a.body,
  status: a.status,
  audienceNote: a.audienceNote ?? null,
  createdAt: new Date(a.createdAt).toISOString(),
  publishedAt: a.publishedAt !== null ? new Date(a.publishedAt).toISOString() : null,
  servedCount: a.servedCount ?? 0,
  lastServedAt: a.lastServedAt !== null ? new Date(a.lastServedAt).toISOString() : null,
})

/**
 * The per-route permission gate (PRD §5): authorization validated on the
 * trusted server for every protected action; the UI can never grant it.
 * 401 remains "signed out"; 403 is "signed in, lacks the permission" and is
 * audited so attempted overreach is visible to security review.
 */
const adminGate = (req, res, permission, auditResult = 'admin_denied') => {
  if (!adminSessionFromRequest(req)) {
    appendServerEvent(auditResult)
    sendJson(res, 401, { ok: false, code: 'UNAUTHENTICATED' })
    return false
  }
  if (!requirePermission(DEFAULT_ADMIN_ROLE, permission)) {
    appendServerEvent('admin_forbidden', null, { refId: permission })
    sendJson(res, 403, { ok: false, code: 'FORBIDDEN', error: `This operator role lacks the "${permission}" permission.` })
    return false
  }
  return true
}

const serializeBillingSubscription = (s) => ({
  id: s.id,
  userId: s.userId,
  userLabel: s.userLabel,
  accountId: s.accountId,
  planId: s.planId,
  planName: s.planName,
  status: s.status,
  interval: s.interval,
  amount: s.amount,
  currency: s.currency,
  monthlyMrr: monthlyMrrAmount(s.amount, s.interval),
  startTime: s.startedAtMs >= 0 ? new Date(s.startedAtMs).toISOString() : null,
  canceledAt: s.canceledAtMs !== null ? new Date(s.canceledAtMs).toISOString() : null,
  currentPeriodEnd: s.currentPeriodEndMs !== null ? new Date(s.currentPeriodEndMs).toISOString() : null,
  cancelAtPeriodEnd: s.cancelAtPeriodEnd,
  trialEnd: s.trialEndMs !== null ? new Date(s.trialEndMs).toISOString() : null,
  latestPayment: {
    status: s.latestPayment?.status ?? null,
    at: s.latestPayment?.at !== null ? new Date(s.latestPayment.at).toISOString() : null,
    ...(s.latestPayment && s.latestPayment.failureReason ? { failureReason: s.latestPayment.failureReason } : {}),
  },
  providerRefs: s.providerRefs,
  events: s.events,
})

/**
 * The identical range validation the overview endpoint runs (kept adjacent
 * in both handlers so a future refactor cannot decouple them).
 * Returns { from, to } or null (responds itself).
 */
const readAdminRangeFromQuery = (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    const from = Date.parse(url.searchParams.get('from') || '')
    const to = Date.parse(url.searchParams.get('to') || '')
    const maxTo = Math.floor(Date.now() / 86400000) * 86400000 + 2 * 86400000
    if (
      !Number.isFinite(from) || !Number.isFinite(to) || to <= from ||
      to > maxTo || from < Date.UTC(2000, 0, 1) ||
      to - from > ADMIN_MAX_RANGE_DAYS * 86400000
    ) {
      sendJson(res, 400, { ok: false, code: 'BAD_RANGE', error: 'Provide a valid from/to range (max 366 days).' })
      return null
    }
    return { from, to }
  } catch {
    sendJson(res, 400, { ok: false, code: 'BAD_RANGE', error: 'Provide a valid from/to range (max 366 days).' })
    return null
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
}

const EXTRACTION_PROMPT = `Extract the trade shown in this chart screenshot. The image is the source of truth: copy only what is visibly written, and use null for anything you cannot read. Never guess.

symbol: the instrument of the active chart or position, copied exactly as written (for example EURUSD, XAUUSD, GBPJPY, BTCUSD, NAS100, US30). Keep any "/" shown. Do not replace it with a general word such as GOLD or FOREX. null if unreadable.
direction: "BUY" for Long or Buy, "SELL" for Short or Sell, else null.
prices: if a position tool shows Entry, Stop and Target, copy those three labels. Copy every digit shown, including the last decimal. Ignore numbers that belong to other panels, axis ticks or other instruments.
currentPrice: the live market price, usually a coloured tag on the right-hand price axis or the last candle's close label. It is a separate number from Entry, Stop and Target, and it is never the entry. Copy it when it is legible; use null when it is not.
timeframe, position size, order type, risk/reward, risk, reward, date, P&L: copy only if written.

Return JSON only, with no explanation and no markdown. Numbers are JSON numbers or null.
{"symbol":string|null,"direction":"BUY"|"SELL"|null,"entry":number|null,"stopLoss":number|null,"takeProfit":number|null,"currentPrice":number|null,"exit":number|null,"timeframe":string|null,"tradeDate":"YYYY-MM-DD"|null,"positionSize":number|null,"orderType":string|null,"riskReward":number|null,"riskAmount":number|null,"rewardAmount":number|null,"pnl":number|null,"notes":string|null,"confidence":number|null,"extractionWarnings":string[]}`

// Second and final attempt. Kept short on purpose: brevity is what makes the
// routed free model answer with JSON instead of refusing or rambling.
const RETRY_PROMPT = `Read the trade values in this image and answer with JSON only - no explanation, no markdown, no code fence.
Copy the exact digits shown, including the last decimal. currentPrice is the live market price shown as a tag on the right-hand price axis; it is not the entry. Use null when a value is not shown. Never guess.
{"symbol":string|null,"direction":"BUY"|"SELL"|null,"entry":number|null,"stopLoss":number|null,"takeProfit":number|null,"currentPrice":number|null,"exit":number|null,"timeframe":string|null,"tradeDate":"YYYY-MM-DD"|null,"positionSize":number|null,"orderType":string|null,"riskReward":number|null,"riskAmount":number|null,"rewardAmount":number|null,"pnl":number|null,"notes":string|null,"confidence":number|null,"extractionWarnings":string[]}`

// Targeted re-read of an upscaled price-label crop. Minimal on purpose: it only
// has to transcribe the numbers in front of it.
const VERIFY_PROMPT = `Read the labelled prices in this image. Return JSON only, no explanation, no markdown.
Use the exact digits shown, including the final decimal. Use null when a value is not shown. Never guess.
{"symbol":string|null,"entry":number|null,"stopLoss":number|null,"takeProfit":number|null,"currentPrice":number|null}`

const sendJson = (res, status, obj) => {
  const body = JSON.stringify(obj)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(body)
}

const readBody = (req, res) =>
  new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', chunk => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Image payload exceeds the 8 MB limit.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })

const sanitizeExtraction = (raw) => {
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const str = v => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, 500) : null)
  // LONG/BUY and SHORT/SELL are exact synonyms. Mapping them is lossless
  // normalization of what the model read, not a correction or a guess, so a
  // tool labelled "Long Position" is not thrown away as unreadable.
  const dirRaw = typeof raw.direction === 'string' ? raw.direction.trim().toUpperCase() : ''
  const dir = dirRaw === 'BUY' || dirRaw === 'LONG' ? 'BUY' : dirRaw === 'SELL' || dirRaw === 'SHORT' ? 'SELL' : null
  const warnings = Array.isArray(raw.extractionWarnings)
    ? raw.extractionWarnings.filter(w => typeof w === 'string').map(w => w.slice(0, 300))
    : []
  return {
    symbol: str(raw.symbol),
    direction: dir,
    entry: num(raw.entry),
    exit: num(raw.exit),
    stopLoss: num(raw.stopLoss),
    takeProfit: num(raw.takeProfit),
    currentPrice: num(raw.currentPrice),
    timeframe: str(raw.timeframe),
    tradeDate: typeof raw.tradeDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.tradeDate) ? raw.tradeDate : null,
    positionSize: num(raw.positionSize),
    orderType: str(raw.orderType),
    pnl: num(raw.pnl),
    riskReward: num(raw.riskReward),
    riskAmount: num(raw.riskAmount),
    rewardAmount: num(raw.rewardAmount),
    notes: str(raw.notes),
    confidence: typeof raw.confidence === 'number' ? Math.min(100, Math.max(0, raw.confidence)) : null,
    extractionWarnings: warnings,
  }
}

const extractWithProvider = async (imageDataUrl, clientSignal) => {
  const match = imageDataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/)
  if (!match) {
    const err = new Error('Unsupported image encoding.')
    err.code = 'INVALID_REQUEST'
    throw err
  }
  if (clientSignal?.aborted) {
    const err = new Error('Extraction cancelled by the user.')
    err.code = 'CANCELLED'
    throw err
  }
  const [, mimeType, base64] = match
  // ONE retry, ever. The budget is deliberately shared: a retry is spent on the
  // first retryable outcome (an unusable response, or a transient provider
  // fault) and never compounded, so a single user action costs at most two
  // upstream calls. Quota, auth and bad requests fail immediately — retrying
  // them cannot succeed.
  let lastError = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) {
      await new Promise(res => setTimeout(res, RETRY_DELAY_MS))
    }
    if (clientSignal?.aborted) {
      const err = new Error('Extraction cancelled by the user.')
      err.code = 'CANCELLED'
      throw err
    }
    try {
      // The retry uses the short, explicitly-JSON prompt: long instruction
      // blocks are what provoke refusals and prose from the routed free model.
      const prompt = attempt === 0 ? EXTRACTION_PROMPT : RETRY_PROMPT
      const extraction = await attemptModel(OPENROUTER_MODEL, mimeType, base64, clientSignal, prompt)
      return { extraction, model: OPENROUTER_MODEL, attempts: attempt + 1 }
    } catch (e) {
      const retryable = e.code === 'INVALID_RESPONSE' || e.code === 'RATE_LIMITED' ||
        e.code === 'PROVIDER_UNAVAILABLE' || e.code === 'NETWORK_ERROR'
      if (!retryable) throw e
      lastError = e
    }
  }
  const err = new Error(
    lastError && lastError.code === 'INVALID_RESPONSE'
      ? 'The AI returned an unusable response twice. Try a clearer screenshot, or log the trade manually.'
      : 'AI extraction is temporarily unavailable. Please try again.'
  )
  err.code = lastError && lastError.code === 'INVALID_RESPONSE' ? 'INVALID_RESPONSE' : 'PROVIDER_UNAVAILABLE'
  err.cause = lastError
  throw err
}

/**
 * Pull a JSON object out of model text: direct parse, then fenced-block
 * parse. Anything else (prose, partial JSON, thinking traces) yields null,
 * which the caller turns into a controlled INVALID_RESPONSE — never an
 * unsafe brace scan that could extract incorrect values from prose.
 */
const extractJsonObject = (text) => {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  let parsed
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    return null
  }
  // A JSON array is valid JSON but is not an extraction — reject it so a
  // stray list can never become an all-null "successful" trade.
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  return parsed
}

/**
 * Decimal places exactly as the MODEL WROTE them.
 *
 * JSON.parse turns 1.16580 into the float 1.1658, destroying the evidence that
 * the model actually emitted five decimals. Reading the literals back out of the
 * raw response text keeps that evidence, which is what makes a trailing-digit
 * truncation detectable without ever guessing the missing digit.
 */
const readPriceLiterals = (text) => {
  const out = {}
  for (const key of ['entry', 'stopLoss', 'takeProfit', 'currentPrice', 'exit']) {
    const m = text.match(new RegExp(`"${key}"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`))
    if (!m) continue
    const dot = m[1].indexOf('.')
    out[key] = dot < 0 ? 0 : m[1].length - dot - 1
  }
  return out
}

/** The verbatim numeric text the model emitted, e.g. "1.16580". A trailing zero
 *  is invisible in the parsed float but is real evidence of what was read, so
 *  the review step shows it rather than silently normalising it away. */
const readPriceRaw = (text) => {
  const out = {}
  for (const key of ['entry', 'stopLoss', 'takeProfit', 'currentPrice']) {
    const m = text.match(new RegExp(`"${key}"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`))
    if (m) out[key] = m[1]
  }
  return out
}

/**
 * Decide whether a price-level re-read is warranted.
 *
 * The only signal used is decimal consistency BETWEEN the position levels: the
 * same widget prints all of them, so 1.17452 / 1.17890 / 1.1659 means the last
 * one was truncated somewhere between the image and the JSON. This is a
 * verification TRIGGER, never a user-facing verdict - it costs one extra call
 * only in that case, and it never changes a value by itself.
 */
const priceAmbiguity = (literals) => {
  const levels = ['entry', 'stopLoss', 'takeProfit']
    .filter(k => typeof literals[k] === 'number')
  if (levels.length < 2) return { needed: false, reason: null }
  const counts = levels.map(k => [k, literals[k]])
  const distinct = [...new Set(counts.map(([, n]) => n))]
  if (distinct.length <= 1) return { needed: false, reason: null }
  return {
    needed: true,
    reason: `Position levels were reported with mixed decimal precision (${counts.map(([k, n]) => `${k}: ${n}`).join(', ')}).`,
  }
}

/**
 * Inline copy of src/lib/extractionValidation.js (the server cannot import
 * browser modules). Keep both in sync. Returns warning strings.
 */
const validateExtraction = (ex) => {
  const warnings = []
  const { symbol, direction, entry, stopLoss, takeProfit, currentPrice, riskReward, riskAmount, rewardAmount, orderType } = ex

  const normalized = normalizeSymbol(symbol)
  if (!normalized) warnings.push(`Malformed symbol "${symbol === null ? 'null' : symbol}".`)

  const priceFields = [
    ['entry', entry],
    ['stopLoss', stopLoss],
    ['takeProfit', takeProfit],
    ['currentPrice', currentPrice],
  ]
  for (const [field, v] of priceFields) {
    if (v !== null && !(v > 0)) warnings.push(`${field} must be a positive number (got ${v}).`)
    else if (v !== null && v > 1e9) warnings.push(`${field} is implausibly large (${v}).`)
  }

  if (normalized) {
    const classMax = maxDecimalsFor(normalized)
    for (const [field, v] of priceFields) {
      if (v === null) continue
      // Sub-dollar instruments are conventionally quoted with more decimals
      // (XRPUSD 0.12345), so the 2-decimal class cap must not apply to them.
      const max = classMax === 2 && v > 0 && v < 1 ? 5 : classMax
      const d = String(v).split('.')[1]?.length ?? 0
      if (d > max) {
        warnings.push(`${field} has ${d} decimals; ${normalized} conventionally uses at most ${max}.`)
      }
    }
  }

  for (let i = 0; i < priceFields.length; i += 1) {
    for (let j = i + 1; j < priceFields.length; j += 1) {
      const [fi, vi] = priceFields[i]
      const [fj, vj] = priceFields[j]
      if (vi !== null && vj !== null && vi === vj) warnings.push(`${fj} duplicates ${fi} (${vi}).`)
    }
  }

  // The documented failure mode: a live price silently used as a trade price.
  if (currentPrice !== null && entry !== null && currentPrice === entry) {
    warnings.push(`Entry (${entry}) is identical to the visible current price — confirm it was not substituted.`)
  }
  if (currentPrice !== null && stopLoss !== null && currentPrice === stopLoss) {
    warnings.push(`Stop loss (${stopLoss}) is identical to the visible current price — confirm it was not substituted.`)
  }
  if (currentPrice !== null && takeProfit !== null && currentPrice === takeProfit) {
    warnings.push(`Take profit (${takeProfit}) is identical to the visible current price — confirm it was not substituted.`)
  }

  if (direction && entry !== null && entry > 0) {
    if (direction === 'BUY') {
      if (stopLoss !== null && stopLoss >= entry) {
        warnings.push(`Long trade: stop loss (${stopLoss}) must be below entry (${entry}).`)
      }
      if (takeProfit !== null && takeProfit <= entry) {
        warnings.push(`Long trade: take profit (${takeProfit}) must be above entry (${entry}).`)
      }
    } else {
      if (stopLoss !== null && stopLoss <= entry) {
        warnings.push(`Short trade: stop loss (${stopLoss}) must be above entry (${entry}).`)
      }
      if (takeProfit !== null && takeProfit >= entry) {
        warnings.push(`Short trade: take profit (${takeProfit}) must be below entry (${entry}).`)
      }
    }
  }

  if (entry !== null && stopLoss !== null && takeProfit !== null) {
    const risk = Math.abs(entry - stopLoss)
    const reward = Math.abs(takeProfit - entry)
    if (risk === 0) {
      warnings.push('Risk is zero — entry equals stop loss.')
    } else {
      const rr = reward / risk
      if (!(rr > 0) || !Number.isFinite(rr)) {
        warnings.push(`Impossible R:R from entry/SL/TP (risk ${risk}, reward ${reward}).`)
      } else if (riskReward !== null && riskReward > 0) {
        const diff = Math.abs(rr - riskReward) / riskReward
        if (diff > 0.25) {
          warnings.push(`Reported R:R (${riskReward}) inconsistent with entry/SL/TP (computed ${rr.toFixed(2)}).`)
        }
      }
    }
  }

  // Cash risk / reward printed on the tool must agree with the prices.
  if (riskAmount !== null && rewardAmount !== null && riskAmount > 0) {
    const rr = rewardAmount / riskAmount
    if (!Number.isFinite(rr) || rr <= 0) {
      warnings.push(`Impossible reward (${rewardAmount}) against risk (${riskAmount}).`)
    } else if (riskReward !== null && riskReward > 0) {
      const diff = Math.abs(rr - riskReward) / riskReward
      if (diff > 0.25) {
        warnings.push(`Reported R:R (${riskReward}) inconsistent with the visible risk/reward amounts (computed ${rr.toFixed(2)}).`)
      }
    }
  }

  if (orderType) {
    const ot = String(orderType).trim().toUpperCase()
    if (!['MARKET', 'LIMIT', 'STOP', 'STOP LIMIT'].includes(ot)) {
      warnings.push(`Unrecognized order type "${orderType}".`)
    }
  }

  if (!direction && priceFields.some(([, v]) => v !== null)) {
    warnings.push('Direction not determined — select long or short.')
  }
  return warnings
}

// Requires at least one letter so pure-digit strings never normalize.
// The visible instrument is preserved exactly: EURUSD stays EURUSD, NAS100 and
// US30 survive intact, and a separator shown in the image is kept. No separator
// is ever inserted or removed.
const SYMBOL_PATTERN = /^(?=.*[A-Z])[A-Z0-9]{1,12}(?:\/[A-Z0-9]{1,12})?$/

const normalizeSymbol = (raw) => {
  if (!raw || typeof raw !== 'string') return null
  const cleaned = raw.trim().toUpperCase()
  if (!cleaned) return null
  return SYMBOL_PATTERN.test(cleaned) ? cleaned : null
}

const maxDecimalsFor = (symbol) => {
  if (!symbol) return 5
  const s = symbol.toUpperCase()
  if (/JPY/.test(s)) return 3
  if (/^(XAU|XAG|GOLD|SILVER)/.test(s)) return 2
  if (/^(BTC|ETH|XRP|SOL|ADA|LTC|DOGE|BNB|TRX|DOT|AVAX|LINK|MATIC)/.test(s)) return 2
  if (/(USD|EUR|GBP|JPY|CAD|AUD|NZD|CHF)/.test(s)) return 5
  return 2
}

const readUpstreamDetail = async (upstream) => {
  try {
    const body = await upstream.clone().json()
    return JSON.stringify(body.error || body).slice(0, 500)
  } catch {
    return ''
  }
}

const attemptModel = async (model, mimeType, base64, clientSignal, prompt = EXTRACTION_PROMPT) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), OPENROUTER_TIMEOUT_MS)
  const onClientAbort = () => controller.abort()
  clientSignal?.addEventListener('abort', onClientAbort, { once: true })
  try {
    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://monovies.com/',
        'X-Title': 'Monovies',
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64}` } },
            ],
          },
        ],
        // NOTE: no response_format — routed free models (incl. reasoning
        // variants) may burn the token budget thinking or reject the
        // constraint. The prompt demands JSON only and the parser below
        // strips fences. max_tokens leaves headroom for reasoning traces.
        max_tokens: 4000,
      }),
    })
    if (upstream.status === 400) {
      const err = new Error('Upstream rejected the request (invalid image or parameters).')
      err.code = 'INVALID_REQUEST'
      throw err
    }
    if (upstream.status === 404) {
      const err = new Error(`Model ${model} is not available.`)
      err.code = 'MODEL_UNAVAILABLE'
      throw err
    }
    if (upstream.status === 401 || upstream.status === 403) {
      const err = new Error('Upstream authentication failed. Check OPENROUTER_API_KEY.')
      err.code = 'AUTHENTICATION_ERROR'
      throw err
    }
    if (upstream.status === 402) {
      const err = new Error('AI extraction limit reached. Please try again when your OpenRouter quota resets.')
      err.code = 'QUOTA_EXCEEDED'
      throw err
    }
    if (upstream.status === 429) {
      // Distinguish account-level quota exhaustion (never retry) from
      // transient model/provider throttling (one retry is appropriate).
      const detail = await readUpstreamDetail(upstream)
      if (/quota|insufficient|billing|exhausted|allowance/i.test(detail)) {
        const err = new Error('AI extraction limit reached. Please try again when your OpenRouter quota resets.')
        err.code = 'QUOTA_EXCEEDED'
        throw err
      }
      const err = new Error('Upstream is temporarily throttled. Retrying…')
      err.code = 'RATE_LIMITED'
      throw err
    }
    if (upstream.status >= 500) {
      const err = new Error('Upstream is temporarily unavailable. Retrying…')
      err.code = 'PROVIDER_UNAVAILABLE'
      throw err
    }
    if (!upstream.ok) {
      const err = new Error(`Upstream provider error (HTTP ${upstream.status}).`)
      err.code = 'UNKNOWN_PROVIDER_ERROR'
      throw err
    }
    const payload = await upstream.json()
    let text = payload.choices?.[0]?.message?.content ?? ''
    if (Array.isArray(text)) {
      text = text.filter(p => p.type === 'text').map(p => p.text).join('')
    }
    if (typeof text !== 'string' || !text.trim()) {
      const err = new Error('Upstream returned an empty response.')
      err.code = 'INVALID_RESPONSE'
      throw err
    }
    const parsed = extractJsonObject(text)
    if (!parsed || typeof parsed !== 'object') {
      const err = new Error('Upstream returned malformed JSON.')
      err.code = 'INVALID_RESPONSE'
      throw err
    }
    const extraction = sanitizeExtraction(parsed)
    // Validation never corrects AI values — it appends warnings that the
    // client surfaces and resolves through mandatory user review.
    const issues = validateExtraction(extraction)
    if (issues.length > 0) {
      extraction.extractionWarnings = [...extraction.extractionWarnings, ...issues]
    }
    // Trailing-digit detection uses the digits the model actually wrote, which
    // JSON.parse would otherwise have rounded away.
    extraction.priceVerification = priceAmbiguity(readPriceLiterals(text))
    const raw = readPriceRaw(text)
    if (Object.keys(raw).length > 0) extraction.priceLiterals = raw
    return extraction
  } catch (e) {
    if (e.name === 'AbortError') {
      // User cancellation (client disconnect) is intentional — never report
      // it as a timeout or provider error.
      if (clientSignal?.aborted) {
        const err = new Error('Extraction cancelled by the user.')
        err.code = 'CANCELLED'
        throw err
      }
      const err = new Error('Upstream request timed out.')
      err.code = 'NETWORK_ERROR'
      throw err
    }
    if (e.code === 'ENOTFOUND' || e.code === 'EAI_AGAIN' || (e.cause && (e.cause.code === 'ENOTFOUND' || e.cause.code === 'EAI_AGAIN'))) {
      const err = new Error('Cannot reach the upstream API (DNS/network).')
      err.code = 'NETWORK_ERROR'
      throw err
    }
    throw e
  } finally {
    clearTimeout(timer)
    clientSignal?.removeEventListener('abort', onClientAbort)
  }
}

const server = http.createServer(async (req, res) => {
  try {
    // -----------------------------------------------------------------------
    // Admin (Phase 1). Server-verified session cookie gates every endpoint.
    // ---------------------------------------------------------------------------
    if (req.method === 'GET' && req.url === '/api/admin/session') {
      const expiresAt = adminSessionFromRequest(req)
      if (!expiresAt) {
        sendJson(res, 401, { ok: false, code: 'UNAUTHENTICATED' })
        return
      }
      sendJson(res, 200, { ok: true, expiresAt: new Date(expiresAt).toISOString() })
      return
    }
    if (req.method === 'POST' && req.url === '/api/admin/login') {
      if (!ADMIN_PASSWORD) {
        sendJson(res, 500, { ok: false, code: 'MISSING_CONFIG', error: 'Admin access is not configured on the server. Set ADMIN_PASSWORD for the operator.' })
        return
      }
      // Failure throttling per remote address: never reveals rate state to
      // the browser beyond the 429, never locks in response to no input.
      const remote = req.socket?.remoteAddress || 'unknown'
      const now = Date.now()
      const state = adminLoginState.get(remote)
      if (state && state.lockedUntil > now) {
        sendJson(res, 429, { ok: false, code: 'LOCKED', error: 'Too many failed attempts. Try again later.' })
        return
      }
      let body
      try {
        body = JSON.parse(await readBody(req, res))
      } catch (e) {
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: e.message || 'Invalid request body.' })
        return
      }
      if (!body || typeof body.password !== 'string' || !adminPasswordMatches(body.password)) {
        // Continue (or start) this address's failure count; an entry whose
        // lockout already elapsed gets a fresh counter.
        const entry = state || { fails: 0, lockedUntil: 0 }
        if (entry.lockedUntil > 0 && entry.lockedUntil <= now) {
          entry.fails = 0
          entry.lockedUntil = 0
        }
        entry.fails += 1
        if (entry.fails >= ADMIN_LOGIN_MAX_FAILURES) entry.lockedUntil = now + ADMIN_LOCKOUT_MS
        adminLoginState.set(remote, entry)
        appendServerEvent('admin_login', 'failure')
        sendJson(res, 401, { ok: false, code: 'INVALID_CREDENTIALS', error: 'Incorrect admin password.' })
        return
      }
      adminLoginState.delete(remote)
      appendServerEvent('admin_login', 'success')
      const expiresAt = Date.now() + ADMIN_TTL_MS
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': adminCookieHeader(issueAdminToken(), Math.floor(ADMIN_TTL_MS / 1000), requestIsSecure(req)),
      })
      res.end(JSON.stringify({ ok: true, expiresAt: new Date(expiresAt).toISOString() }))
      return
    }
    if (req.method === 'POST' && req.url === '/api/admin/logout') {
      // Idempotent: always clears the cookie, and REVOKES every issued
      // session by bumping the epoch — a replayed cookie cannot resurrect
      // the session. Never discloses whether a session was valid.
      if (adminSessionFromRequest(req)) { adminEpoch += 1; appendServerEvent('admin_logout') }
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': adminCookieHeader('', 0, requestIsSecure(req)),
      })
      res.end(JSON.stringify({ ok: true }))
      return
    }
    if (req.method === 'GET' && req.url.startsWith('/api/admin/overview')) {
      if (!adminGate(req, res, 'view.overview')) return
      // Range validation (same rules as the billing endpoint, one validator).
      const range = readAdminRangeFromQuery(req, res)
      if (!range) return
      const { from, to } = range
      const metrics = buildAdminOverview(from, to)
      // Phase 3 convergence: with a valid billing export the Overview's
      // business KPIs surface the SAME server-computed numbers the
      // Subscriptions module shows — one source of truth, never two.
      const billing = loadBilling()
      if (billing && billing.valid && billing.subscriptions.length > 0) {
        const bm = buildBillingSummary(billing.subscriptions, from, to, billing.dataGeneratedAt, billing)
        if (bm.mrr.status === 'available') {
          const fmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          const shown = bm.mrr.byCurrency.slice(0, 2)
          const rest = bm.mrr.byCurrency.length - shown.length
          metrics.mrr = {
            status: 'available',
            display: shown.map(r => `${r.currency} ${fmt.format(r.amount)}`).join(' · ') +
              (rest > 0 ? ` · +${rest} more currencies` : ''),
            caption: `${bm.mrr.subscribers} recurring subscriber${bm.mrr.subscribers === 1 ? '' : 's'} · gross, monthly-normalized`,
          }
        }
        if (bm.newPaid.status === 'available') {
          const delta = bm.newPaid.comparisonAvailable && bm.newPaid.previousCount !== null
            ? `${bm.newPaid.count - bm.newPaid.previousCount >= 0 ? '+' : ''}${bm.newPaid.count - bm.newPaid.previousCount} vs prev`
            : undefined
          metrics.newPaidSubscriptions = {
            status: 'available',
            display: String(bm.newPaid.count),
            caption: delta
              ? 'Paid subscriptions that started in the window'
              : 'Paid subscriptions that started in the window (previous period not fully covered by the export)',
            delta,
          }
        }
        if (bm.canceled.status === 'available') {
          metrics.churnedSubscriptions = {
            status: 'available',
            display: String(bm.canceled.count),
            caption: `${bm.churn.formula}`,
          }
        }
        if (bm.premiumUsers.status === 'available') {
          metrics.premiumUsers = {
            status: 'available',
            display: String(bm.premiumUsers.count),
            caption: 'Distinct paying accounts (de-duplicated by user id).',
          }
        }
        if (bm.failedPayments.status === 'available' && bm.failedPayments.count > 0) {
          metrics.failedPayments = {
            status: 'available',
            display: String(bm.failedPayments.count),
            caption: 'Subscriptions whose latest payment failed — see Subscriptions.',
          }
        }
      }
      sendJson(res, 200, {
        ok: true,
        generatedAt: new Date().toISOString(),
        range: {
          from: new Date(from).toISOString(),
          to: new Date(to).toISOString(),
          spanDays: Math.round((to - from) / 86400000),
        },
        comparison: { from: new Date(from - (to - from)).toISOString(), to: new Date(from).toISOString() },
        metrics,
      })
      return
    }

    // ---------------------------------------------------------------------
    // Subscriptions module (Phase 3). Read-only over the operator-provided
    // billing export; the server computes and OWNS every revenue metric.
    // ---------------------------------------------------------------------
    if (req.method === 'GET' && req.url.startsWith('/api/admin/billing')) {
      if (!adminGate(req, res, 'manage.subscriptions')) return
      const range = readAdminRangeFromQuery(req, res)
      if (!range) return
      const { from, to } = range
      const billing = loadBilling()

      if (!billing) {
        // No export file: an honest, unconfigured integration placeholder.
        sendJson(res, 200, {
          ok: true,
          configured: false,
          generatedAt: new Date().toISOString(),
          range: { from: new Date(from).toISOString(), to: new Date(to).toISOString(), spanDays: Math.round((to - from) / 86400000) },
          comparison: { from: new Date(from - (to - from)).toISOString(), to: new Date(from).toISOString() },
          metrics: buildBillingSummary([], from, to, null, null),
        })
        return
      }
      if (!billing.valid) {
        sendJson(res, 200, {
          ok: true,
          configured: false,
          configError: billing.reason || 'The billing export is malformed.',
          generatedAt: new Date().toISOString(),
          range: { from: new Date(from).toISOString(), to: new Date(to).toISOString(), spanDays: Math.round((to - from) / 86400000) },
          comparison: { from: new Date(from - (to - from)).toISOString(), to: new Date(from).toISOString() },
          metrics: buildBillingSummary([], from, to, null, null),
        })
        return
      }
      const metrics = buildBillingSummary(billing.subscriptions, from, to, billing.dataGeneratedAt, billing)
      sendJson(res, 200, {
        ok: true,
        configured: true,
        provider: billing.provider,
        providerDashboardUrl: billing.providerDashboardUrl,
        dataSource: {
          source: billing.source,
          generatedAt: billing.dataGeneratedAt !== null ? new Date(billing.dataGeneratedAt).toISOString() : null,
          coverageFrom: metrics.coverageFrom ? new Date(metrics.coverageFrom).toISOString() : null,
        },
        generatedAt: new Date().toISOString(),
        range: { from: new Date(from).toISOString(), to: new Date(to).toISOString(), spanDays: Math.round((to - from) / 86400000) },
        comparison: { from: new Date(from - (to - from)).toISOString(), to: new Date(from).toISOString() },
        metrics,
        plans: billing.plans,
        subscriptions: billing.subscriptions.map(serializeBillingSubscription),
        notes: [
          'Records come from the operator-provided billing export (server-data/billing/subscriptions.json); nothing is seeded or invented.',
          'MRR is gross recurring revenue, normalized monthly, reported per currency — currencies are never combined because no verifiable exchange-rate source exists.',
          'Trials are excluded from MRR; past-due is included during recovery; cancellations leave MRR at their effective end date.',
          'Free-plan accounts and free→paid conversion require the server-side user registry (not part of this build).',
        ],
      })
      return
    }

    if (req.method === 'POST' && req.url === '/api/admin/billing/open-link') {
      if (!adminGate(req, res, 'manage.subscriptions')) return
      const billing = loadBilling()
      if (!billing || !billing.valid || !billing.providerDashboardUrl) {
        sendJson(res, 409, {
          ok: false,
          code: 'NO_PROVIDER',
          error: 'No billing provider dashboard is configured; add providerDashboardUrl to the billing export.',
        })
        return
      }
      let body
      try {
        body = JSON.parse(await readBody(req, res))
      } catch (e) {
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: e.message || 'Invalid request body.' })
        return
      }
      const refKind = body && typeof body.refKind === 'string' ? body.refKind : ''
      const subscriptionId = body && typeof body.subscriptionId === 'string' ? body.subscriptionId : ''
      if (!['customer', 'subscription', 'invoice'].includes(refKind)) {
        sendJson(res, 400, { ok: false, code: 'BAD_KIND', error: 'Unknown billing reference kind.' })
        return
      }
      const sub = subscriptionId
        ? billing.subscriptions.find(s => s.id === subscriptionId)
        : null
      if (!sub) {
        sendJson(res, 404, { ok: false, code: 'NO_SUBSCRIPTION', error: 'Subscription not found in the billing export.' })
        return
      }
      // The SERVER owns the URL: kind + whitelist-checked reference id are
      // combined into the documented provider path, so a crafted body can
      // never redirect the admin to an arbitrary link.
      const ref =
        refKind === 'customer' ? sub.providerRefs.customer
        : refKind === 'subscription' ? sub.providerRefs.subscription
        : sub.providerRefs.invoice
      if (!ref) {
        sendJson(res, 404, { ok: false, code: 'MISSING_REF', error: `This subscription has no ${refKind} reference.` })
        return
      }
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(ref)) {
        sendJson(res, 400, { ok: false, code: 'BAD_REF', error: 'The reference id is malformed.' })
        return
      }
      const url = `${billing.providerDashboardUrl.replace(/\/+$/, '')}/${refKind === 'customer' ? 'customers' : refKind}s/${ref}`
      // Audit trail: that a provider link was issued (no identifiers logged).
      appendServerEvent('admin_provider_link')
      sendJson(res, 200, { ok: true, url })
      return
    }

    // ---------------------------------------------------------------------
    // Product analytics (Phase 4).
    // ---------------------------------------------------------------------

    // POST /api/analytics/ingest — public intake for the client event
    // tracker. Maximally strict: a closed event-type whitelist, anonymous
    // id patterns only, one optional small integer, tiny body, per-IP
    // budget, and THE SERVER owns the timestamp. Anything else is dropped
    // without leaking why (no oracle for write attempts).
    if (req.method === 'POST' && req.url === '/api/analytics/ingest') {
      const remote = req.socket?.remoteAddress || 'unknown'
      const now = Date.now()
      const rate = productIngestState.get(remote)
      if (!rate || now - rate.windowStart >= 60000) {
        productIngestState.set(remote, { windowStart: now, count: 1 })
      } else if (rate.count >= PRODUCT_INGEST_MAX_PER_MIN) {
        sendJson(res, 429, { ok: false, code: 'RATE_LIMITED' })
        return
      } else {
        rate.count += 1
      }
      let body
      try {
        body = JSON.parse(await readBody(req, res))
      } catch {
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST' })
        return
      }
      const valid =
        body && typeof body === 'object' && !Array.isArray(body) &&
        isProductEventType(body.type) &&
        ID_PATTERN.test(body.localId || '') &&
        ID_PATTERN.test(body.eventId || '') &&
        (body.n === undefined || (Number.isInteger(body.n) && body.n >= 0 && body.n <= 99))
      if (!valid) {
        sendJson(res, 400, { ok: false, code: 'BAD_EVENT' })
        return
      }
      if (productRecentEventIds.has(body.eventId)) {
        // Duplicate delivery (retry/beacon double-fire): acknowledge, ignore.
        sendJson(res, 202, { ok: true })
        return
      }
      productRecentEventIds.set(body.eventId, now)
      if (productRecentEventIds.size > PRODUCT_RECENT_EVENT_ID_CAP) {
        // Trim the oldest half of the guard set (not correctness-critical:
        // analysis-time dedupe in the loader stays authoritative).
        for (const [id, ts] of [...productRecentEventIds.entries()]
          .sort((a, b) => a[1] - b[1])
          .slice(0, PRODUCT_RECENT_EVENT_ID_CAP / 2)) {
          productRecentEventIds.delete(id)
        }
      }
      appendProductEvent({ ts: new Date(now).toISOString(), type: body.type, localId: body.localId, eventId: body.eventId, n: body.n ?? 0 })
      sendJson(res, 202, { ok: true })
      return
    }

    // GET /api/admin/analytics — Growth & product analytics for the window.
    // Every figure is computed server-side by the tested pure module.
    if (req.method === 'GET' && req.url.startsWith('/api/admin/analytics/export')) {
      if (!adminGate(req, res, 'view.analytics')) return
      const range = readAdminRangeFromQuery(req, res)
      if (!range) return
      // Exports are sensitive (PRD §4): aggregated data leaving the server is
      // audited with a correlation id, but never the data itself.
      const exportReqId = crypto.randomUUID()
      appendServerEvent('admin_export', 'analytics', {
        reqId: exportReqId.slice(0, 8), note: 'aggregate CSV',
      })
      if (!range) return
      const { from, to } = range
      const norm = loadProductEvents()
      const analytics = computeProductAnalytics(norm?.events ?? [], {
        fromMs: from,
        toMs: to,
        prevFromMs: from - (to - from),
        prevToMs: from,
        generatedAtMs: Date.now(),
      })
      // Aggregate-only CSV (PRD §7 — no row-level/user-level data leaves the
      // server without an explicit role model this build does not have yet).
      const rows = []
      const add = (section, label, value, extra = '') => rows.push([section, label, value, extra].map(v => String(v ?? '').replace(/"/g, '""')))
      add('kpi', 'active devices (window)', analytics.kpis.activeCurrent.units, `prev ${analytics.kpis.activeCurrent.prevUnits}`)
      add('kpi', 'new devices (window)', analytics.kpis.newUnits.units, `prev ${analytics.kpis.newUnits.prevUnits}`)
      add('kpi', 'returning devices', analytics.kpis.returningUnits.units)
      add('kpi', 'reactivated devices', analytics.kpis.reactivatedUnits.units, `gap >= ${REACTIVATION_GAP_DAYS}d`)
      add('kpi', 'inactive devices', analytics.kpis.inactiveUnits.units)
      add('kpi', 'total events (window)', analytics.kpis.totalEvents.events, `prev ${analytics.kpis.totalEvents.prevEvents}`)
      add('activation', 'rate %', analytics.activation.ratePct === null ? 'n/a' : analytics.activation.ratePct.toFixed(1), `activated ${analytics.activation.activated} of ${analytics.activation.of} within ${ACTIVATION_WINDOW_DAYS}d`)
      for (const s of analytics.funnel.steps) add('funnel', s.label, s.units, `share ${(s.shareOfFirst).toFixed(1)}% step-through ${(s.stepThrough).toFixed(1)}%`)
      for (const t of analytics.trends.weekly) add('trend_weekly_active', t.weekStart, t.count, t.partial ? 'partial week' : '')
      for (const c of analytics.cohorts) {
        for (const [key, cell] of Object.entries(c.cells)) {
          add('cohort', `${c.cohortStart} ${key} (size ${c.size})`, cell.complete === false ? 'not ripe' : cell.retained, cell.complete === false ? 'observing' : `${cell.pct.toFixed(1)}%`)
        }
      }
      for (const a of analytics.adoption) add('adoption', a.type, a.units, `events ${a.events} prev units ${a.previousUnits} prev events ${a.previousEvents}`)
      const csv = `section,label,value,extra\n${rows.map(r => r.join(',')).join('\n')}\n`
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="monovies-analytics-${new Date(from).toISOString().slice(0, 10)}-${new Date(to).toISOString().slice(0, 10)}.csv"`,
      })
      res.end(csv)
      return
    }

    if (req.method === 'GET' && req.url.startsWith('/api/admin/analytics')) {
      if (!adminGate(req, res, 'view.analytics')) return
      const range = readAdminRangeFromQuery(req, res)
      if (!range) return
      const { from, to } = range
      const generatedAt = new Date().toISOString()
      // Loader outcome: undefined = no log at all; otherwise { events, … }.
      const norm = loadProductEvents()
      const events = norm?.events ?? []
      const analytics = computeProductAnalytics(events, {
        fromMs: from,
        toMs: to,
        prevFromMs: from - (to - from),
        prevToMs: from,
        generatedAtMs: Date.now(),
      })
      sendJson(res, 200, {
        ok: true,
        // "configured" = a product-event log exists. An empty-but-live log
        // IS configured — the tracking layer is wired; charts are honestly
        // empty until real events arrive.
        configured: norm !== undefined,
        generatedAt,
        range: { from: new Date(from).toISOString(), to: new Date(to).toISOString(), spanDays: Math.round((to - from) / 86400000) },
        comparison: { from: new Date(from - (to - from)).toISOString(), to: new Date(from).toISOString() },
        dataSource: {
          totalEvents: norm?.events.length ?? 0,
          deduped: norm?.deduped ?? 0,
          dropped: norm?.dropped ?? 0,
          coverageFrom: analytics.source.coverageFrom,
          unitTerm: analytics.source.unitTerm,
        },
        kpis: analytics.kpis,
        activation: analytics.activation,
        trends: analytics.trends,
        funnel: analytics.funnel,
        cohorts: analytics.cohorts,
        adoption: analytics.adoption,
        disclaimer: analytics.disclaimer,
        definitions: {
          unit: 'A "device" is one anonymous local id — this build has no server-side accounts, so user-level metrics are not claimed.',
          active: 'Active = logged at least one product event inside the window. Daily buckets are UTC days; weeks are Mon–Sun UTC.',
          new: 'New = first-ever event lands inside the selected window. Never compared with "total users": no such registry exists.',
          returning: 'Returning = active in the window with prior activity before it.',
          reactivated: `Reactivated = returning after a quiet gap of at least ${REACTIVATION_GAP_DAYS} days.`,
          activation: `Activation rate = share of new devices that record a qualifying event (${ACTIVATION_EVENTS.join(' or ')}) within ${ACTIVATION_WINDOW_DAYS} days of their first event.`,
          retentionCohorts: 'Cohorts group devices by first-seen week (UTC); each cell is the share of the cohort with an event exactly D days after the cohort week start (D = 1, 7, 14, 28). The retained DEVICE count and the percentage are reported together. Cells the log has not existed long enough to observe are marked "observing" — never shown as 0%.',
          funnel: 'Funnel = unique devices reaching each step at their first qualifying event; no device is counted twice as a unique conversion. Steps not instrumented in this build (registration, e-mail verification, checkout, paid subscription, backtests, session reviews) are listed as such instead of being invented.',
          eventsVsUnits: 'Event counts count EVENTS; active/new/funnel figures count DISTINCT devices. They are never conflated.',
          notInstrumented: 'No data for: registrations (no accounts), e-mail verification, checkout initiation, paid-subscription completion, backtesting, session reviews — these UIs do not exist in this build.',
        },
        notes: [
          'Events are posted by the in-app tracker to /api/analytics/ingest; the server stamps the timestamp and stores ONLY type/moment/anonymous-id/one optional integer — never IP, user-agent, credentials, journal text or financial data.',
          'No fake events are generated to fill charts; an empty product-event log shows an honestly empty module.',
          'History is never backfilled; the analysis window is limited by what the log actually contains.',
        ],
      })
      return
    }

    // ---------------------------------------------------------------------
    // Phase 5 — Operations: support, announcements, audit, health.
    // ---------------------------------------------------------------------

    // POST /api/support/intake — the persistence layer's writer for future
    // in-app feedback. NOT wired to any UI in this build (no visual change
    // to the main app); strictly rate-limited like the analytics ingest.
    if (req.method === 'POST' && req.url === '/api/support/intake') {
      const remote = req.socket?.remoteAddress || 'unknown'
      const now = Date.now()
      const rate = productIngestState.get(`intake:${remote}`)
      if (!rate || now - rate.windowStart >= 60000) {
        productIngestState.set(`intake:${remote}`, { windowStart: now, count: 1 })
      } else if (rate.count >= PRODUCT_INGEST_MAX_PER_MIN) {
        appendServerEvent('intake_rejected', 'rate_limited')
        sendJson(res, 429, { ok: false, code: 'RATE_LIMITED' })
        return
      } else {
        rate.count += 1
      }
      let body
      try {
        body = JSON.parse(await readBody(req, res))
      } catch {
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST' })
        return
      }
      const clamp = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
      const subject = clamp(body.subject, 200)
      const bodyText = clamp(body.body, 4000)
      const category = body.category === 'bug' || body.category === 'support_request' ? body.category : 'feedback'
      const priority = SUPPORT_PRIORITIES_VALID.has(body.priority) ? body.priority : 'medium'
      if (!subject) {
        appendServerEvent('intake_rejected', 'invalid')
        sendJson(res, 400, { ok: false, code: 'BAD_TICKET' })
        return
      }
      const id = `fb_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
      const ts = new Date().toISOString()
      const doc = loadSupportDoc()
      const record = {
        id, subject,
        body: bodyText || null,
        category, priority, status: 'new',
        createdAt: ts, updatedAt: ts,
        userLabel: null, accountId: null, assignee: null,
        internalNotes: [],
      }
      const nextDoc = doc && doc.tickets && Array.isArray(doc.tickets)
        ? { ...doc, tickets: [...doc.tickets, record] }
        : { source: 'intake', generatedAt: new Date().toISOString(), tickets: [record] }
      writeJsonAtomic(SUPPORT_FILE, nextDoc)
      invalidateSupportCache()
      appendServerEvent('intake_ticket', null, { refId: id })
      sendJson(res, 202, { ok: true, id })
      return
    }

    // GET /api/admin/support — list + honest store state.
    if (req.method === 'GET' && req.url.startsWith('/api/admin/support')) {
      if (!adminGate(req, res, 'manage.support')) return
      const generatedAt = new Date().toISOString()
      const doc = loadSupportDoc()
      if (doc === undefined) {
        // No store file yet: an honest integration placeholder (nothing in
        // the main app collects feedback in this build — documented §2).
        sendJson(res, 200, {
          ok: true,
          configured: false,
          generatedAt,
          tickets: [],
          counts: { new: 0, in_progress: 0, resolved: 0, closed: 0 },
          notes: SUPPORT_MODULE_NOTES(),
        })
        return
      }
      if (doc === null) {
        sendJson(res, 200, {
          ok: true,
          configured: false,
          configError: 'The support record file exists but is not valid JSON.',
          generatedAt,
          tickets: [],
          counts: { new: 0, in_progress: 0, resolved: 0, closed: 0 },
          notes: SUPPORT_MODULE_NOTES(),
        })
        return
      }
      const norm = normaliseTickets(doc.tickets)
      const counts = { new: 0, in_progress: 0, resolved: 0, closed: 0 }
      for (const t of norm.tickets) counts[t.status] = (counts[t.status] ?? 0) + 1
      sendJson(res, 200, {
        ok: true,
        configured: true,
        generatedAt,
        source: doc.source ?? null,
        dataSource: {
          totalTickets: norm.tickets.length,
          dropped: norm.dropped,
          rejected: norm.rejected,
        },
        tickets: [...norm.tickets]
          .sort((a, b) => b.createdAt - a.createdAt)
          .map(serializeTicket),
        counts,
        notes: SUPPORT_MODULE_NOTES(),
      })
      return
    }

    // POST /api/admin/support/update — status transition, assignment, note.
    // Every mutation is validated server-side and audited (id + what, never
    // ticket contents).
    if (req.method === 'POST' && req.url === '/api/admin/support/update') {
      if (!adminGate(req, res, 'manage.support')) return
      const reqId = crypto.randomUUID().slice(0, 8)
      let body
      try {
        body = JSON.parse(await readBody(req, res))
      } catch (e) {
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: e.message || 'Invalid request body.' })
        return
      }
      const doc = loadSupportDoc()
      if (doc === undefined || doc === null || !Array.isArray(doc.tickets)) {
        sendJson(res, 409, { ok: false, code: 'NO_STORE', error: 'No support records exist to update.' })
        return
      }
      const ticket = doc.tickets.find(t => t && t.id === body.id)
      if (!ticket) {
        sendJson(res, 404, { ok: false, code: 'NO_TICKET', error: 'Ticket not found in the support store.' })
        return
      }
      const changes = []
      if (body.status !== undefined) {
        if (!SUPPORT_STATUSES.includes(body.status)) {
          sendJson(res, 400, { ok: false, code: 'BAD_STATUS', error: 'Unknown ticket status.' })
          return
        }
        if (ticket.status !== body.status) {
          ticket.status = body.status
          changes.push(`status → ${body.status}`)
        }
      }
      if (body.assignee !== undefined && body.assignee !== null) {
        if (typeof body.assignee !== 'string' || !body.assignee.trim()) {
          sendJson(res, 400, { ok: false, code: 'BAD_ASSIGNEE', error: 'Assignee must be a name.' })
          return
        }
        ticket.assignee = body.assignee.trim().slice(0, 80)
        changes.push('assigned')
      }
      if (body.internalNote !== undefined && body.internalNote !== null) {
        const note = typeof body.internalNote === 'string' ? body.internalNote.trim() : ''
        if (!note || note.length > 2000) {
          sendJson(res, 400, { ok: false, code: 'BAD_NOTE', error: 'Internal note must be 1–2000 characters.' })
          return
        }
        ticket.internalNotes = Array.isArray(ticket.internalNotes) ? ticket.internalNotes : []
        ticket.internalNotes.push({ ts: new Date().toISOString(), note, author: 'operator' })
        changes.push('note added')
      }
      if (changes.length === 0) {
        sendJson(res, 400, { ok: false, code: 'NO_CHANGES', error: 'Nothing to change.' })
        return
      }
      ticket.updatedAt = new Date().toISOString()
      writeJsonAtomic(SUPPORT_FILE, doc)
      invalidateSupportCache()
      appendServerEvent('support_updated', null, { reqId, refId: ticket.id, note: changes.join(', ') })
      sendJson(res, 200, { ok: true, reqId, ticket: serializeTicket(ticket) })
      return
    }

    // GET /api/admin/announcements — drafts, published items and delivery
    // states as recorded. send.communications is also the reading permission
    // here: seeing drafts is part of communicating.
    if (req.method === 'GET' && req.url.startsWith('/api/admin/announcements')) {
      if (!adminGate(req, res, 'send.communications')) return
      const generatedAt = new Date().toISOString()
      const doc = loadAnnouncementsDoc()
      if (doc === undefined) {
        sendJson(res, 200, {
          ok: true,
          configured: false,
          generatedAt,
          announcements: [],
          counts: { draft: 0, published: 0, cancelled: 0 },
          notes: ANNOUNCEMENT_MODULE_NOTES(),
        })
        return
      }
      if (doc === null) {
        sendJson(res, 200, {
          ok: true,
          configured: false,
          configError: 'The announcements store exists but is not valid JSON.',
          generatedAt,
          announcements: [],
          counts: { draft: 0, published: 0, cancelled: 0 },
          notes: ANNOUNCEMENT_MODULE_NOTES(),
        })
        return
      }
      const norm = normaliseAnnouncements(doc)
      if (!norm.ok) {
        sendJson(res, 200, {
          ok: true,
          configured: false,
          configError: `The announcements store is malformed (${norm.reason}).`,
          generatedAt,
          announcements: [],
          counts: { draft: 0, published: 0, cancelled: 0 },
          notes: ANNOUNCEMENT_MODULE_NOTES(),
        })
        return
      }
      const counts = { draft: 0, published: 0, cancelled: 0 }
      for (const a of norm.announcements) counts[a.status] = (counts[a.status] ?? 0) + 1
      sendJson(res, 200, {
        ok: true,
        configured: true,
        generatedAt,
        announcements: [...norm.announcements]
          .sort((a, b) => b.createdAt - a.createdAt)
          .map(serializeAnnouncement),
        counts,
        notes: ANNOUNCEMENT_MODULE_NOTES(),
      })
      return
    }

    // POST /api/admin/announcements/create — new draft.
    if (req.method === 'POST' && req.url === '/api/admin/announcements/create') {
      if (!adminGate(req, res, 'send.communications')) return
      const reqId = crypto.randomUUID().slice(0, 8)
      let body
      try {
        body = JSON.parse(await readBody(req, res))
      } catch (e) {
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: e.message || 'Invalid request body.' })
        return
      }
      const title = typeof body.title === 'string' ? body.title.trim() : ''
      const text = typeof body.body === 'string' ? body.body.trim() : ''
      const audienceNote = typeof body.audienceNote === 'string' && body.audienceNote.trim() ? body.audienceNote.trim().slice(0, 300) : null
      if (!title || title.length > ANNOUNCEMENT_MAX_TITLE) {
        sendJson(res, 400, { ok: false, code: 'BAD_TITLE', error: `Title must be 1–${ANNOUNCEMENT_MAX_TITLE} characters.` })
        return
      }
      if (!text || text.length > ANNOUNCEMENT_MAX_BODY) {
        sendJson(res, 400, { ok: false, code: 'BAD_BODY', error: `Body must be 1–${ANNOUNCEMENT_MAX_BODY} characters.` })
        return
      }
      const ts = new Date().toISOString()
      const record = {
        id: `ann_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        title, body: text, audienceNote,
        status: 'draft',
        createdAt: ts,
        publishedAt: null,
        servedCount: 0,
        lastServedAt: null,
      }
      const doc = loadAnnouncementsDoc()
      const nextDoc = doc && Array.isArray(doc.announcements)
        ? { ...doc, announcements: [...doc.announcements, record] }
        : { announcements: [record] }
      writeJsonAtomic(ANNOUNCEMENTS_FILE, nextDoc)
      invalidateAnnouncementsCache()
      appendServerEvent('announcement_created', null, { reqId, refId: record.id })
      sendJson(res, 200, { ok: true, reqId, announcement: serializeAnnouncement(record) })
      return
    }

    // POST /api/admin/announcements/update — drafts stay editable until sent.
    if (req.method === 'POST' && req.url === '/api/admin/announcements/update') {
      if (!adminGate(req, res, 'send.communications')) return
      const reqId = crypto.randomUUID().slice(0, 8)
      let body
      try {
        body = JSON.parse(await readBody(req, res))
      } catch (e) {
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: e.message || 'Invalid request body.' })
        return
      }
      const doc = loadAnnouncementsDoc()
      if (doc === undefined || doc === null || !Array.isArray(doc.announcements)) {
        sendJson(res, 409, { ok: false, code: 'NO_STORE', error: 'No announcements exist to update.' })
        return
      }
      const a = doc.announcements.find(x => x && x.id === body.id)
      if (!a) {
        sendJson(res, 404, { ok: false, code: 'NO_ANNOUNCEMENT', error: 'Announcement not found in the store.' })
        return
      }
      if (a.status !== 'draft') {
        // Immutability after publish: a sent announcement can never be
        // silently rewritten (and a cancelled one cannot be resurrected).
        sendJson(res, 409, { ok: false, code: 'NOT_DRAFT', error: `This announcement is ${a.status} and can no longer be edited.` })
        return
      }
      if (body.title !== undefined) {
        const title = typeof body.title === 'string' ? body.title.trim() : ''
        if (!title || title.length > ANNOUNCEMENT_MAX_TITLE) {
          sendJson(res, 400, { ok: false, code: 'BAD_TITLE', error: `Title must be 1–${ANNOUNCEMENT_MAX_TITLE} characters.` })
          return
        }
        a.title = title
      }
      if (body.body !== undefined) {
        const text = typeof body.body === 'string' ? body.body.trim() : ''
        if (!text || text.length > ANNOUNCEMENT_MAX_BODY) {
          sendJson(res, 400, { ok: false, code: 'BAD_BODY', error: `Body must be 1–${ANNOUNCEMENT_MAX_BODY} characters.` })
          return
        }
        a.body = text
      }
      if (body.audienceNote !== undefined) {
        a.audienceNote = typeof body.audienceNote === 'string' && body.audienceNote.trim()
          ? body.audienceNote.trim().slice(0, 300)
          : null
      }
      writeJsonAtomic(ANNOUNCEMENTS_FILE, doc)
      invalidateAnnouncementsCache()
      appendServerEvent('announcement_updated', null, { reqId, refId: a.id })
      sendJson(res, 200, { ok: true, reqId, announcement: serializeAnnouncement(a) })
      return
    }

    // POST /api/admin/announcements/send — publish to the in-app feed.
    // Hard guards: explicit client confirmation, exactly-once (a published
    // or cancelled announcement is refused), so a double click can never
    // duplicate a send (PRD §3). The audit record carries the id, never
    // announcement content.
    if (req.method === 'POST' && req.url === '/api/admin/announcements/send') {
      if (!adminGate(req, res, 'send.communications')) return
      const reqId = crypto.randomUUID().slice(0, 8)
      let body
      try {
        body = JSON.parse(await readBody(req, res))
      } catch (e) {
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: e.message || 'Invalid request body.' })
        return
      }
      if (body.confirmed !== true) {
        sendJson(res, 400, { ok: false, code: 'CONFIRM_REQUIRED', error: 'Confirm the send in the preview to deliver.' })
        return
      }
      const doc = loadAnnouncementsDoc()
      if (doc === undefined || doc === null || !Array.isArray(doc.announcements)) {
        sendJson(res, 409, { ok: false, code: 'NO_STORE', error: 'No announcements exist to send.' })
        return
      }
      const a = doc.announcements.find(x => x && x.id === body.id)
      if (!a) {
        sendJson(res, 404, { ok: false, code: 'NO_ANNOUNCEMENT', error: 'Announcement not found in the store.' })
        return
      }
      if (a.status === 'published') {
        sendJson(res, 409, { ok: false, code: 'ALREADY_PUBLISHED', error: 'This announcement was already published — it cannot be sent twice.' })
        return
      }
      if (a.status === 'cancelled') {
        sendJson(res, 409, { ok: false, code: 'CANCELLED', error: 'A cancelled announcement cannot be sent.' })
        return
      }
      a.status = 'published'
      a.publishedAt = new Date().toISOString()
      writeJsonAtomic(ANNOUNCEMENTS_FILE, doc)
      invalidateAnnouncementsCache()
      appendServerEvent('announcement_published', null, { reqId, refId: a.id, note: 'in-app feed' })
      sendJson(res, 200, { ok: true, reqId, announcement: serializeAnnouncement(a) })
      return
    }

    // GET /api/announcements — the PUBLIC in-app delivery feed. Serving a
    // published item over an HTTP 200 response IS the only delivery state
    // this build can verify; it is recorded as "served" (never claimed as
    // "delivered" or "read"). No auth: the feed is anonymous clients.
    if (req.method === 'GET' && req.url === '/api/announcements') {
      const doc = loadAnnouncementsDoc()
      const published = doc && Array.isArray(doc.announcements)
        ? normaliseAnnouncements(doc).announcements.filter(a => a.status === 'published')
        : []
      if (published.length > 0 && doc && Array.isArray(doc.announcements)) {
        // normaliseAnnouncements returns detached copies; increment the real
        // store records, or the write-back below would erase the counts.
        const publishedIds = new Set(published.map(a => a.id))
        for (const item of doc.announcements) {
          if (item === null || item === undefined || item === 'object' && typeof item !== 'object') continue
          if (!publishedIds.has(item?.id) || item?.status !== 'published') continue
          item.servedCount = (item.servedCount ?? 0) + 1
          item.lastServedAt = Date.now()
        }
        try {
          writeJsonAtomic(ANNOUNCEMENTS_FILE, doc)
          invalidateAnnouncementsCache()
        } catch {
          // Feed must serve even if the served-counter write fails.
        }
      }
      sendJson(res, 200, { ok: true, announcements: published.map(serializePublicAnnouncement) })
      return
    }

    // GET /api/admin/audit — the append-only audit trail, newest first.
    if (req.method === 'GET' && req.url.startsWith('/api/admin/audit')) {
      if (!adminGate(req, res, 'review.security')) return
      const range = readAdminRangeFromQuery(req, res)
      if (!range) return
      const { from, to } = range
      const events = eventsBetween(from, to)
      sendJson(res, 200, {
        ok: true,
        generatedAt: new Date().toISOString(),
        range: { from: new Date(from).toISOString(), to: new Date(to).toISOString(), spanDays: Math.round((to - from) / 86400000) },
        actor: 'operator (single shared credential in this build)',
        appendOnlyNote: 'Audit records are append-only on this server: no endpoint exists to edit or delete them, and ordinary administrators can only read.',
        events: events.slice(-500).reverse().map(e => ({
          ts: new Date(e.ts).toISOString(),
          type: e.type,
          ...(e.outcome ? { outcome: e.outcome } : {}),
          ...(e.refId ? { refId: e.refId } : {}),
          ...(e.note ? { note: e.note } : {}),
          ...(e.reqId ? { reqId: e.reqId } : {}),
        })),
        total: events.length,
      })
      return
    }

    // GET /api/admin/health — computed ONLY from what the server can observe
    // (its own event log and loader states). Never fabricated uptime or
    // incident statistics (PRD §6).
    if (req.method === 'GET' && req.url.startsWith('/api/admin/health')) {
      if (!adminGate(req, res, 'view.overview')) return
      const now = Date.now()
      const windowStart = now - 7 * 86400000
      const evts = eventsBetween(windowStart, now)
      const count = (type, outcome) => evts.filter(e => e.type === type && (outcome === undefined || e.outcome === outcome)).length
      const starts = evts.filter(e => e.type === 'server_start')
      const lastStart = starts.length > 0 ? starts[starts.length - 1].ts : null
      const billing = loadBilling()
      sendJson(res, 200, {
        ok: true,
        generatedAt: new Date(now).toISOString(),
        windowDays: 7,
        uptime: lastStart !== null
          ? { startedAt: new Date(lastStart).toISOString(), ms: now - lastStart }
          : { startedAt: null, ms: null },
        errors: {
          aiExtract: count('ai_extract', 'error'),
          aiVerify: count('ai_verify', 'error'),
          adminLoginFailures: count('admin_login', 'failure'),
          adminDenied: count('admin_denied'),
          ingestRejected: count('ingest_rejected'),
          intakeRejected: count('intake_rejected'),
        },
        aiSuccesses: count('ai_extract', 'success'),
        integrations: {
          aiProvider: OPENROUTER_API_KEY ? 'openrouter (configured)' : 'not configured — set OPENROUTER_API_KEY',
          billing: billing
            ? billing.valid
              ? { ok: true, note: 'Export loaded successfully.' }
              : { ok: false, note: billing.reason }
            : { ok: null, note: 'No billing export configured (documented placeholder).' },
          announcementsFeed: 'GET /api/announcements (in-app) — no e-mail or push channel exists in this build',
        },
        unavailable: [
          'Failed background jobs: the server runs no background jobs (documented, nothing monitored).',
          'Notification delivery failures: the in-app feed serves responses synchronously — there is no queued channel that can fail; e-mail/push do not exist in this build.',
          'Uptime SLAs / incident statistics: not fabricatable from this log.',
        ],
      })
      return
    }

    if (req.method === 'POST' && req.url === '/api/extract-trade') {
      if (!OPENROUTER_API_KEY) {
        sendJson(res, 500, { ok: false, code: 'MISSING_KEY', error: 'OPENROUTER_API_KEY is not configured on the server.' })
        return
      }
      let body
      try {
        body = JSON.parse(await readBody(req, res))
      } catch (e) {
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: e.message || 'Invalid request body.' })
        return
      }
      const image = typeof body.image === 'string' ? body.image : ''
      if (!/^data:image\/(png|jpeg|webp|gif);base64,/.test(image)) {
        sendJson(res, 400, { ok: false, code: 'BAD_IMAGE', error: 'Provide a PNG, JPG, WEBP or GIF image as a data URL.' })
        return
      }
      try {
        // Per-request abort: if the browser disconnects (user Cancel), abort
        // the in-flight upstream call so a cancelled 3-minute request does
        // not keep burning quota. Scoped to THIS request only.
        const requestController = new AbortController()
        let settled = false
        req.on('close', () => {
          if (!settled && !res.writableEnded) requestController.abort()
        })
        const { extraction, model } = await extractWithProvider(image, requestController.signal)
        settled = true
        if (res.writableEnded) return
        appendServerEvent('ai_extract', 'success')
        sendJson(res, 200, { ok: true, extraction, model })
      } catch (e) {
        // Cancelled requests have no client to answer — just stop quietly.
        if (e.code === 'CANCELLED' || res.writableEnded || res.destroyed) return
        appendServerEvent('ai_extract', 'error')
        const status = e.code === 'AUTHENTICATION_ERROR' ? 502 : e.code === 'INVALID_REQUEST' || e.code === 'BAD_IMAGE' ? 400 : 502
        sendJson(res, status, { ok: false, code: e.code || 'UNKNOWN_PROVIDER_ERROR', error: e.message })
      }
      return
    }
    if (req.method === 'POST' && req.url === '/api/verify-trade-prices') {
      if (!OPENROUTER_API_KEY) {
        sendJson(res, 500, { ok: false, code: 'MISSING_KEY', error: 'OPENROUTER_API_KEY is not configured on the server.' })
        return
      }
      let body
      try {
        body = JSON.parse(await readBody(req, res))
      } catch (e) {
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: e.message || 'Invalid request body.' })
        return
      }
      const image = typeof body.image === 'string' ? body.image : ''
      if (!/^data:image\/(png|jpeg|webp|gif);base64,/.test(image)) {
        sendJson(res, 400, { ok: false, code: 'BAD_IMAGE', error: 'Provide a PNG, JPG, WEBP or GIF image as a data URL.' })
        return
      }
      try {
        const requestController = new AbortController()
        let settled = false
        req.on('close', () => {
          if (!settled && !res.writableEnded) requestController.abort()
        })
        // Single attempt, no retry: verification is already a targeted extra
        // call, and a failure simply leaves the primary values untouched.
        const extraction = await attemptModel(OPENROUTER_MODEL, 'image/png', image.split(',')[1], requestController.signal, VERIFY_PROMPT)
        settled = true
        if (res.writableEnded) return
        appendServerEvent('ai_verify', 'success')
        sendJson(res, 200, {
          ok: true,
          verification: {
            symbol: extraction.symbol,
            entry: extraction.entry,
            stopLoss: extraction.stopLoss,
            takeProfit: extraction.takeProfit,
            currentPrice: extraction.currentPrice,
          },
        })
      } catch (e) {
        if (e.code === 'CANCELLED' || res.writableEnded || res.destroyed) return
        // Verification is best-effort: report the failure, never fake a value.
        appendServerEvent('ai_verify', 'error')
        sendJson(res, 200, { ok: false, code: e.code || 'VERIFY_FAILED', error: e.message, verification: null })
      }
      return
    }
    if (req.method === 'GET' && req.url === '/api/health') {
      sendJson(res, 200, { ok: true, ai: Boolean(OPENROUTER_API_KEY), provider: 'openrouter', model: OPENROUTER_MODEL })
      return
    }
    let pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    if (pathname.endsWith('/')) pathname += 'index.html'
    let file = path.normalize(path.join(DIST, pathname))
    if (!file.startsWith(DIST)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(DIST, 'index.html')
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  } catch (e) {
    console.error('[server-mjs] unhandled error:', e)
    if (!res.headersSent) sendJson(res, 500, { ok: false, code: 'SERVER', error: 'Unexpected server error.' })
  }
})

server.listen(PORT, () => {
  appendServerEvent('server_start')
  console.log(`Monovies server on http://localhost:${PORT} (AI extraction ${OPENROUTER_API_KEY ? `enabled via OpenRouter [${OPENROUTER_MODEL}]` : 'disabled — set OPENROUTER_API_KEY'}${ADMIN_PASSWORD ? ', admin panel enabled' : ', admin panel disabled — set ADMIN_PASSWORD'})`)
})
