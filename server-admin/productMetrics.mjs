/**
 * Product analytics metrics (Phase 4) — pure functions, no I/O.
 *
 * All truth comes from the append-only product-event log:
 *   server-data/product-events.jsonl
 * One record per ingested client event:
 *   { ts, type, localId, eventId, ...meta }
 * - `localId` is an anonymous, device-scoped id generated client-side and
 *   never tied to any account, email or IP. A "unit" below IS a localId:
 *   the closest honest grid available in a build without server-side
 *   accounts. Every figure is labelled that way in the UI.
 * - Unit definitions (documented here AND in ADMIN_PANEL.md):
 *     • active in window   = localId logged ≥ 1 event in [from, to)
 *     • NEW in window      = localId whose FIRST-ever event lands in the window
 *     • returning          = active in window with prior activity (ts < from)
 *     • inactive           = previously active but no event in the window
 *     • reactivated        = returning after a quiet gap ≥ REACTIVATION_GAP_DAYS
 * - All bucketing is UTC. Windows are half-open [from, to).
 * - Event counts and unique-unit counts are NEVER conflated; totals are
 *   event totals, actives are distinct localIds.
 * - Activation rate: share of NEW units (first seen in the window) that
 *   record an ACTIVATION_EVENT within ACTIVATION_WINDOW_DAYS of their first
 *   event (or before the export cutoff when the cohort is younger — the
 *   row is flagged as still maturing).
 * - Cohort retention: weekly first-seen cohorts; retention on day D = share
 *   of the cohort with ≥1 event in UTC day D — measured from the cohort's
 *   WEEK START anchor (D = Monday-start + D days), not from each device's
 *   own first-seen moment. A cohort cell is `complete:false` when the
 *   observation day falls after the export cutoff — trailing cohorts may
 *   never be presented as finished. The cohort week is the documented denominator
 *   anchor; cohort size remains distinct devices.
 * - Funnel: unique units reaching each step (first occurrence per unit),
 *   conversion vs step 1 (share) and vs the previous step (step-through).
 * - Feature adoption: per event type, unique units + event counts in the
 *   window and the previous equivalent window. Adopter vs non-adopter
 *   retention is an OBSERVATION only — small samples are withheld and the
 *   payload carries the no-causality disclaimer verbatim.
 */

const DAY_MS = 86400000

export const REACTIVATION_GAP_DAYS = 14
export const ACTIVATION_WINDOW_DAYS = 7
/** The event that qualifies a device as "activated" (documented definition). */
export const ACTIVATION_EVENTS = ['trade_created', 'journal_entry_created']

export const PRODUCT_EVENT_TYPES = [
  'app_opened',
  'trade_created',
  'trade_updated',
  'trade_deleted',
  'journal_entry_created',
  'journal_entry_updated',
  'goal_created',
  'goal_updated',
]
export const isProductEventType = (t) => PRODUCT_EVENT_TYPES.includes(t)

export const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/**
 * Normalise raw JSONL records into analytics-ready events:
 * - schema-validated (type whitelist, ids, timestamps)
 * - de-duplicated per `eventId` (retries must not double-count; FIRST wins
 *   so an event keeps the moment the client sent it)
 * - `ts` and order come from the SERVER stamp — client clocks are untrusted.
 * Returns { events, dropped, deduped, oldestTs, newestTs } (empty shape when
 * there is nothing to report).
 */
export const normaliseProductEvents = (records) => {
  const events = []
  const seenEventIds = new Set()
  let dropped = 0
  let deduped = 0
  let oldestTs = null
  let newestTs = null

  for (const raw of Array.isArray(records) ? records : []) {
    try {
      const rec = typeof raw === 'object' && raw !== null ? raw : {}
      const ts = Date.parse(rec.ts)
      if (!Number.isFinite(ts)) { dropped++; continue }
      const type = typeof rec.type === 'string' ? rec.type : ''
      if (!isProductEventType(type)) { dropped++; continue }
      const localId = typeof rec.localId === 'string' ? rec.localId : ''
      if (!ID_PATTERN.test(localId)) { dropped++; continue }
      const eventId = typeof rec.eventId === 'string' ? rec.eventId : ''
      if (!ID_PATTERN.test(eventId)) { dropped++; continue }
      if (seenEventIds.has(eventId)) { deduped++; continue }

      const n = rec.n === undefined ? 0 : rec.n
      if (!isNum(n) || n < 0 || n > 99) { dropped++; continue }

      seenEventIds.add(eventId)
      const ev = { ts, type, localId, eventId, n }
      events.push(ev)
      if (oldestTs === null || ts < oldestTs) oldestTs = ts
      if (newestTs === null || ts > newestTs) newestTs = ts
    } catch {
      dropped++
    }
  }

  // Chronological order (server stamps are assumed monotone, but the loader
  // never relies on that for correctness).
  events.sort((a, b) => a.ts - b.ts)
  return { events, dropped, deduped, oldestTs, newestTs }
}

/** localId → first-ever event ts, from events already normalised. */
export const firstSeenMap = (events) => {
  const map = new Map()
  for (const e of events) {
    const prev = map.get(e.localId)
    if (prev === undefined || e.ts < prev) map.set(e.localId, e.ts)
  }
  return map
}

const inWindow = (ts, from, to) => ts >= from && ts < to

/** UTC day key (YYYY-MM-DD) of an epoch-ms timestamp. */
export const utcDayKey = (ms) => new Date(ms).toISOString().slice(0, 10)

/** Start of the UTC week (Monday 00:00) containing `ms`. */
export const utcWeekStart = (ms) => {
  const day = new Date(ms).getUTCDay() // 0 = Sunday
  const back = (day + 6) % 7
  return Math.floor(ms / DAY_MS) * DAY_MS - back * DAY_MS
}

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

/**
 * Whole-module computation for one admin request.
 * @param events  normalised product events (chrono order)
 * @param opts    { fromMs, toMs, prevFromMs, prevToMs, generatedAtMs }
 */
export const computeProductAnalytics = (events, opts) => {
  const { fromMs, toMs, prevFromMs, prevToMs, generatedAtMs } = opts
  const firstSeen = firstSeenMap(events)

  // ---- usage sets -------------------------------------------------------
  const activeIn = (from, to) => {
    const set = new Set()
    for (const e of events) if (inWindow(e.ts, from, to)) set.add(e.localId)
    return set
  }
  const activeCurrent = activeIn(fromMs, toMs)
  const activeCurrentCount = activeCurrent.size
  const activePrev = activeIn(prevFromMs, prevToMs)

  // Activity per unit BEFORE the window starts (for returning/reactivated).
  const lastActivityBefore = (before) => {
    const map = new Map()
    for (const e of events) {
      if (e.ts >= before) break
      map.set(e.localId, e.ts) // events are chrono — last write wins
    }
    return map
  }
  const prior = lastActivityBefore(fromMs)

  const newUnits = []
  const returningTrend = []
  const reactivatedUnits = []
  const inactiveTrend = []
  for (const [id, seenAt] of firstSeen) {
    if (activeCurrent.has(id)) {
      if (inWindow(seenAt, fromMs, toMs)) newUnits.push(id)
      const last = prior.get(id)
      if (last !== undefined) {
        // Active despite already having prior activity: returning.
        returningTrend.push(id)
        if (fromMs - last >= REACTIVATION_GAP_DAYS * DAY_MS) reactivatedUnits.push(id)
      }
    } else if (seenAt < fromMs && prior.has(id)) {
      inactiveTrend.push(id)
    }
  }
  const inactiveCurrentCount = inactiveTrend.length

  // ---- event-type totals (events ≠ unique units) ------------------------
  const eventsIn = (from, to) => events.filter((e) => inWindow(e.ts, from, to))
  const currentEvents = eventsIn(fromMs, toMs)
  const prevEvents = eventsIn(prevFromMs, prevToMs)
  const countByType = (list) => {
    const map = new Map()
    for (const e of list) map.set(e.type, (map.get(e.type) ?? 0) + 1)
    return map
  }
  const currentByType = countByType(currentEvents)
  const prevByType = countByType(prevEvents)

  // ---- daily + weekly trends -------------------------------------------
  const dailyActive = []
  const dailyEvents = []
  const anchor = Math.floor(fromMs / DAY_MS) * DAY_MS
  for (let t = anchor; t < toMs; t += DAY_MS) {
    const key = utcDayKey(t)
    const dayEnd = t + DAY_MS
    const units = new Set()
    let count = 0
    for (const e of events) {
      if (e.ts < t) continue
      if (e.ts >= dayEnd) break
      units.add(e.localId)
      count++
    }
    dailyActive.push({ date: key, count: units.size })
    dailyEvents.push({ date: key, count })
  }
  const weeklyActive = new Map()
  for (const e of events) {
    if (!inWindow(e.ts, fromMs, toMs)) continue
    const wk = utcWeekStart(e.ts)
    const set = weeklyActive.get(wk) ?? new Set()
    set.add(e.localId)
    weeklyActive.set(wk, set)
  }
  const weekly = [...weeklyActive.keys()].sort().map((wk) => ({
    weekStart: new Date(wk).toISOString().slice(0, 10),
    count: weeklyActive.get(wk).size,
    partial: wk + 7 * DAY_MS > toMs,
  }))

  // ---- activation -------------------------------------------------------
  // Same-window new devices that produce an activation qualifying event
  // within ACTIVATION_WINDOW_DAYS of first sight.
  const newCount = newUnits.length
  const activationSet = new Set()
  if (newCount > 0) {
    // index qualifying events per unit once
    const byUnit = new Map()
    for (const e of events) {
      if (!ACTIVATION_EVENTS.includes(e.type)) continue
      if (!inWindow(e.ts, fromMs, toMs + ACTIVATION_WINDOW_DAYS * DAY_MS)) continue
      const list = byUnit.get(e.localId) ?? []
      list.push(e.ts)
      byUnit.set(e.localId, list)
    }
    for (const id of newUnits) {
      const seen = firstSeen.get(id)
      const list = byUnit.get(id)
      if (!list) continue
      if (list.some((ts) => ts <= seen + ACTIVATION_WINDOW_DAYS * DAY_MS)) activationSet.add(id)
    }
  }
  const activationRate = newCount > 0
    ? (activationSet.size / newCount) * 100
    : null

  // ---- funnel -----------------------------------------------------------
  // Measured funnel in this build: app_opened → first trade created →
  // first journal entry created. Each unit is counted ONCE per step, at
  // its first such event. Registration/email-verification and
  // free→checkout→paid funnels remain unavailable (PRD §5): the build has
  // no registration pipeline and no payment UI to instrument.
  const funnelSteps = [
    { key: 'app_opened', label: 'App opened (first session)' },
    { key: 'trade_created', label: 'First trade logged' },
    { key: 'journal_entry_created', label: 'First journal entry written' },
  ]
  const funnelTypeCounts = new Map()
  for (const e of events) {
    if (!inWindow(e.ts, fromMs, toMs)) continue
    const set = funnelTypeCounts.get(e.type) ?? new Set()
    set.add(e.localId)
    funnelTypeCounts.set(e.type, set)
  }
  const missingTypes = funnelSteps.filter((s) => !funnelTypeCounts.has(s.key))
  const funnelAvailable = missingTypes.length === 0
  const monoton = []
  let funnelPrevSet = null
  for (const step of funnelSteps) {
    if (!funnelAvailable) break
    const set = funnelTypeCounts.get(step.key)
    monoton.push({
      key: step.key,
      label: step.label,
      units: set.size,
      shareOfFirst: (set.size / funnelTypeCounts.get(funnelSteps[0].key).size) * 100,
      stepThrough: funnelPrevSet
        ? (set.size / funnelPrevSet.size) * 100
        : 100,
    })
    funnelPrevSet = set
  }

  // ---- weekly cohorts + retention ---------------------------------------
  const cohorts = []
  if (events.length > 0) {
    const cohortMap = new Map()
    for (const [id, seenAt] of firstSeen) {
      const wk = utcWeekStart(seenAt)
      const set = cohortMap.get(wk) ?? new Set()
      set.add(id)
      cohortMap.set(wk, set)
    }
    for (const [wk, units] of [...cohortMap.entries()].sort()) {
      const unitList = [...units]
      const cohort = {
        cohortStart: new Date(wk).toISOString().slice(0, 10),
        size: unitList.length,
        cells: {},
      }
      const indices = unitList.map((id) => ({ id, first: firstSeen.get(id) }))
      for (const d of [1, 7, 14, 28]) {
        const windowStart = wk + d * DAY_MS
        const windowEnd = windowStart + DAY_MS
        const complete = windowEnd <= generatedAtMs
        if (!complete) {
          cohort.cells[`d${d}`] = { complete: false }
          continue
        }
        const inDay = new Set()
        for (const e of events) {
          if (e.ts >= windowEnd) break
          if (e.ts < windowStart) continue
          inDay.add(e.localId)
        }
        const count = indices.filter(({ id }) => inDay.has(id)).length
        cohort.cells[`d${d}`] = {
          retained: count,
          pct: (count / unitList.length) * 100,
          complete: true,
        }
      }
      cohorts.push(cohort)
    }
  }

  // ---- feature adoption -------------------------------------------------
  const adoption = PRODUCT_EVENT_TYPES.map((type) => {
    const unitSet = new Set()
    const prevUnitSet = new Set()
    let count = 0
    let prevCount = 0
    for (const e of currentEvents) {
      if (e.type === type) { count++; unitSet.add(e.localId) }
    }
    for (const e of prevEvents) {
      if (e.type === type) { prevCount++; prevUnitSet.add(e.localId) }
    }
    return {
      type,
      label: type.replace(/_/g, ' '),
      events: count,
      previousEvents: prevCount,
      units: unitSet.size,
      previousUnits: prevUnitSet.size,
    }
  })

  const activeDelta = activeCurrentCount - activePrev.size
  const newSeenBefore = [...firstSeen.values()].filter((ts) => inWindow(ts, prevFromMs, prevToMs)).length

  // Events arrive sorted, so the bounds are simply the first/last entries.
  const oldestTs = events.length > 0 ? events[0].ts : null
  const source = {
    status: events.length > 0 ? 'available' : 'empty',
    totalEvents: events.length,
    oldestTs: oldestTs === null ? null : new Date(oldestTs).toISOString(),
    coverageFrom: oldestTs === null ? null : new Date(oldestTs).toISOString(),
    unitTerm: 'local devices (anonymous ids — no accounts in this build)',
  }

  return {
    source,
    window: {
      from: new Date(fromMs).toISOString(),
      to: new Date(toMs).toISOString(),
      prevFrom: new Date(prevFromMs).toISOString(),
      prevTo: new Date(prevToMs).toISOString(),
    },
    kpis: {
      activeCurrent: { units: activeCurrentCount, prevUnits: activePrev.size, delta: activeDelta },
      totalEvents: { events: currentEvents.length, prevEvents: prevEvents.length, delta: currentEvents.length - prevEvents.length },
      newUnits: { units: newCount, prevUnits: newSeenBefore, delta: newCount - newSeenBefore },
      returningUnits: { units: returningTrend.length },
      reactivatedUnits: { units: reactivatedUnits.length, gapDays: REACTIVATION_GAP_DAYS },
      inactiveUnits: { units: inactiveCurrentCount },
    },
    activation: {
      events: ACTIVATION_EVENTS,
      windowDays: ACTIVATION_WINDOW_DAYS,
      ratePct: activationRate,
      activated: activationSet.size,
      of: newCount,
    },
    trends: { dailyActive, dailyEvents, weekly },
    funnel: {
      available: funnelAvailable,
      reason: funnelAvailable
        ? null
        : `No events inside the selected window for steps: ${missingTypes.map((m) => m.key).join(', ')}.`,
      steps: monoton,
    },
    cohorts,
    adoption,
    disclaimer:
      'Adopter vs non-adopter comparisons are observational only — feature usage does not cause the measured differences.',
  }
}

/** Formatting helpers reused by the API layer. */
export const pctLabel = (v) => (v === null ? '—' : `${fmt(v)}%`)
export const roundPct = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10)
