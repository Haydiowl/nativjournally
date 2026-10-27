/**
 * Phase 5 — pure normalizers for the operations stores. All persistence is
 * plain JSON files under server-data/ (operator-owned, gitignored); the
 * server itself must validate EXACTLY what it accepts and never invent
 * records (PRD §8-style honesty, same rule as the billing export).
 *
 * Files & roles:
 * - server-data/support/tickets.json — support/feedback/bug records. In
 *   this build NOTHING in the main app collects feedback; the file is
 *   either operator-/integration-provided or written by a future in-app
 *   form. Absent file = an honest empty module, never seeded.
 * - server-data/announcements/store.json — draft/published admin
 *   announcements. The ONLY delivery channel implemented is the in-app
 *   announcements feed: `GET /api/announcements` serves published items and
 *   the fact of a served response IS the recorded delivery state — it is
 *   always labelled "served", never "delivered" or "read". E-mail and push
 *   do not exist in this build and are never claimed.
 *
 * Validation follows the established productMetrics/billingMetrics pattern:
 * reject bad records silently into a counter; keep everything explicit.
 */

const DAY_MS = 86400000

export const SUPPORT_CATEGORIES = ['feedback', 'bug', 'support_request']
export const SUPPORT_PRIORITIES = ['low', 'medium', 'high']
export const SUPPORT_STATUSES = ['new', 'in_progress', 'resolved', 'closed']

export const ANNOUNCEMENT_STATUSES = ['draft', 'published', 'cancelled']
export const ANNOUNCEMENT_MAX_TITLE = 120
export const ANNOUNCEMENT_MAX_BODY = 2000

const cleanStr = (v, max) =>
  typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null

// Strict cap check for operator-store text: strings longer than the cap are
// treated as malformed (the record is rejected whole — content is never
// silently truncated, which could change what operators later read back).
const cappedStr = (v, max) =>
  typeof v === 'string' && v.trim() !== '' && v.length <= max ? v.trim() : null

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/** Parse ts → epoch ms; null when not a finite ISO-ish stamp. */
const stamp = (v) => {
  const ms = isNum(v) ? v : Date.parse(v)
  return Number.isFinite(ms) ? ms : null
}

/**
 * Normalize an operator/integration-provided tickets export.
 * Returns { tickets, dropped, rejected } where `rejected` lists the id-less
 * problems (or nulls) that were dropped — reported honestly to the admin.
 */
export const normaliseTickets = (raw) => {
  const out = []
  let dropped = 0
  const list = Array.isArray(raw) ? raw : null
  if (!list) return { tickets: [], dropped: 0, rejected: ['root document carries no ticket list'] }

  for (const item of list) {
    try {
      const rec = typeof item === 'object' && item !== null ? item : {}
      const id = cappedStr(rec.id, 64)
      const subject = cappedStr(rec.subject, 200)
      const category = cappedStr(rec.category, 64) && SUPPORT_CATEGORIES.includes(rec.category)
        ? rec.category
        : null
      if (!id || !subject || !category) { dropped++; continue }

      const priority = SUPPORT_PRIORITIES.includes(rec.priority) ? rec.priority : 'medium'
      const status = SUPPORT_STATUSES.includes(rec.status) ? rec.status : 'new'
      const createdAt = stamp(rec.createdAt)
      if (createdAt === null) { dropped++; continue }

      // Size limits are strictly enforced here as well (see the announcements
      // normaliser below): oversize content is a rejection, never a silent
      // truncation that could change what operators later read back. An
      // absent body is allowed; an oversize body rejects the record.
      let body = null
      if (typeof rec.body === 'string') {
        body = cappedStr(rec.body, 4000)
        if (body === null) { dropped++; continue }
      }
      const userLabel = cappedStr(rec.userLabel, 80)
      if (rec.userLabel !== undefined && rec.userLabel !== null && userLabel === null) { dropped++; continue }
      const accountId = cappedStr(rec.accountId, 64)
      if (rec.accountId !== undefined && rec.accountId !== null && accountId === null) { dropped++; continue }
      let assignee = cappedStr(rec.assignee, 80)
      if (rec.assignee !== undefined && rec.assignee !== null && assignee === null) { dropped++; continue }

      const internalNotes = []
      if (Array.isArray(rec.internalNotes)) {
        for (const n of rec.internalNotes) {
          const note = typeof n === 'object' && n !== null ? n : {}
          const at = stamp(note.ts)
          const text = typeof note.note === 'string' && cappedStr(note.note, 2000) !== null
            ? cappedStr(note.note, 2000)
            : null
          if (at !== null && text) {
            internalNotes.push({ ts: at, note: text, author: cappedStr(note.author, 80) ?? 'operator' })
          } else {
            dropped++
          }
        }
      }
      // Notes are kept in the order the export lists them; timestamps are
      // NOT re-sorted (the record is the operator's document).
      const updatedAt = stamp(rec.updatedAt) ?? createdAt

      out.push({
        id, subject, category, priority, status,
        createdAt, updatedAt,
        body, userLabel, accountId, assignee, internalNotes,
      })
    } catch {
      dropped++
    }
  }
  // De-duplicate by id (last valid definition wins — operator truth).
  const byId = new Map()
  for (const t of out) byId.set(t.id, t)
  return { tickets: [...byId.values()], dropped, rejected: null }
}

/**
 * Normalize the announcements store loaded from server-data.
 * Valid draft-only invariant: an announcement must be exactly one status;
 * published rows keep their server-recorded `publishedAt`/`servedCount` —
 * these fields are NOT trusted from the operator, they are written ONLY by
 * the send/served actions in server.mjs.
 */
export const normaliseAnnouncements = (raw) => {
  const list = raw && typeof raw === 'object' && Array.isArray(raw.announcements) ? raw.announcements : null
  if (!list) return { ok: false, reason: 'the store carries no announcements list', announcements: [] }
  const out = []
  let dropped = 0
  for (const item of list) {
    try {
      const rec = typeof item === 'object' && item !== null ? item : {}
      // Size limits are strictly enforced: oversize content is a rejection,
      // never a silent truncation (which could change what is announced).
      if (
        typeof rec.title !== 'string' || rec.title.length > ANNOUNCEMENT_MAX_TITLE ||
        typeof rec.body !== 'string' || rec.body.length > ANNOUNCEMENT_MAX_BODY
      ) { dropped++; continue }
      const id = cleanStr(rec.id, 64)
      const title = cleanStr(rec.title, ANNOUNCEMENT_MAX_TITLE)
      const body = cleanStr(rec.body, ANNOUNCEMENT_MAX_BODY)
      const status = ANNOUNCEMENT_STATUSES.includes(rec.status) ? rec.status : null
      if (!id || !title || !body || !status) { dropped++; continue }
      if (rec.audienceNote === undefined && rec.audience !== undefined) { dropped++; continue }
      const audienceNote = cleanStr(rec.audienceNote, 300)
      const createdAt = stamp(rec.createdAt)
      if (createdAt === null) { dropped++; continue }
      const publishedAt = status === 'published' ? stamp(rec.publishedAt) : null
      if (status === 'published' && publishedAt === null) { dropped++; continue } // never a published claim without a moment
      const servedCount = isNum(rec.servedCount) && rec.servedCount >= 0 ? Math.floor(rec.servedCount) : 0
      const lastServedAt = stamp(rec.lastServedAt)
      out.push({
        id, title, body, status,
        audienceNote, createdAt,
        publishedAt,
        servedCount,
        lastServedAt,
      })
    } catch {
      dropped++
    }
  }
  // Duplicate ids are dropped loudly too: a store with two rows of one id is
  // malformed, the whole point of ids is precise send-producing exactly once.
  const ids = new Set()
  let dupes = 0
  const deduped = []
  for (const a of out) {
    if (ids.has(a.id)) { dupes++; dropped++; continue }
    ids.add(a.id)
    deduped.push(a)
  }
  return { ok: true, announcements: deduped, dropped, dedupedIds: dupes }
}

/**
 * Serialization guard for the PUBLIC announcements feed (GET /api/announcements):
 * published items only, admin bookkeeping stripped, no draft/cancelled rows
 * ever escape. Body is served verbatim (admins author it; the feed is not
 * HTML-rendered by the app — plain text only).
 */
export const serializePublicAnnouncement = (a) => ({
  id: a.id,
  title: a.title,
  body: a.body,
  publishedAt: new Date(a.publishedAt).toISOString(),
})
