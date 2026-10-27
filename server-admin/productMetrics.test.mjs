/**
 * Unit tests for the product analytics rules (Phase 4).
 * node --test server-admin/productMetrics.test.mjs
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  normaliseProductEvents,
  computeProductAnalytics,
  firstSeenMap,
  utcWeekStart,
  ACTIVATION_WINDOW_DAYS,
  REACTIVATION_GAP_DAYS,
} from './productMetrics.mjs'

const DAY = 86400000
// Anchor: 2026-10-21T00:00:00Z is epoch ms 1792617600000? Verify via Date.
const oct21 = Date.parse('2026-10-21T00:00:00.000Z')
assert.ok(Number.isFinite(oct21))

const nowMs = Date.parse('2026-10-21T12:00:00.000Z')

const ev = (ts, type, localId, n = 0) => ({
  eventId: `evt-id-${localId}-${type}-${ts}`,
  ts: new Date(ts).toISOString(),
  type,
  localId,
  n,
})
/** Normalises exactly like the server pipeline before computing. */
const piped = (rawEvents) => normaliseProductEvents(rawEvents).events
const run = (rawEvents, { fromMs = oct21 - 7 * DAY, toMs = oct21, generatedAtMs = nowMs } = {}) =>
  computeProductAnalytics(piped(rawEvents), {
    fromMs,
    toMs,
    prevFromMs: fromMs - (toMs - fromMs),
    prevToMs: fromMs,
    generatedAtMs,
  })

// ---------------------------------------------------------------------------
// normaliseProductEvents
// ---------------------------------------------------------------------------
describe('normaliseProductEvents', () => {
  it('accepts valid records and stamps nothing new (ts is server-owned)', () => {
    const out = normaliseProductEvents([ev(1000, 'trade_created', 'abcd1234efgh5678')])
    assert.equal(out.events.length, 1)
    assert.equal(out.events[0].ts, 1000)
    assert.equal(out.dropped, 0)
    assert.equal(out.deduped, 0)
  })

  it('de-duplicates by eventId (first wins)', () => {
    const out = normaliseProductEvents([
      { eventId: 'evt-11111111', ts: new Date(1000).toISOString(), type: 'app_opened', localId: 'abcd1234efgh5678', n: 0 },
      { eventId: 'evt-11111111', ts: new Date(5000).toISOString(), type: 'app_opened', localId: 'abcd1234efgh5678', n: 0 },
    ])
    assert.equal(out.events.length, 1)
    assert.equal(out.deduped, 1)
    assert.equal(out.events[0].ts, 1000)
  })

  it('drops malformed records: bad type, short ids, invalid ts, bad n', () => {
    const id = 'abcd1234efgh5678'
    const out = normaliseProductEvents([
      { eventId: 'evt-22222222', ts: 1000, type: 'made_up_event', localId: id, n: 0 },
      { eventId: 'evt-33333333', ts: 1000, type: 'trade_created', localId: 'short', n: 0 },
      { eventId: 'evt-44444444', ts: 'yesterday', type: 'trade_created', localId: id, n: 0 },
      { eventId: 'evt-55555555', ts: 1000, type: 'trade_created', localId: id, n: 999 },
      'garbage',
    ])
    assert.equal(out.events.length, 0)
    assert.equal(out.dropped, 5)
  })

  it('returns a sorted empty shape for garbage input', () => {
    const out = normaliseProductEvents(null)
    assert.deepEqual(out, { events: [], dropped: 0, deduped: 0, oldestTs: null, newestTs: null })
  })
})

// ---------------------------------------------------------------------------
// firstSeenMap
// ---------------------------------------------------------------------------
describe('firstSeenMap', () => {
  it('gives the earliest event per unit', () => {
    const map = firstSeenMap(piped([
      ev(3000, 'app_opened', 'unit-onetwo34'),
      ev(1000, 'app_opened', 'unit-onetwo34'),
      ev(2000, 'app_opened', 'unit-twothre4'),
    ]))
    assert.equal(map.get('unit-onetwo34'), 1000)
    assert.equal(map.get('unit-twothre4'), 2000)
  })
})

describe('utcWeekStart', () => {
  it('snaps to Monday 00:00 UTC', () => {
    // 2026-10-21 is a Wednesday; its Monday is 2026-10-19.
    const ms = Date.parse('2026-10-21T12:34:00.000Z')
    assert.equal(new Date(utcWeekStart(ms)).toISOString().slice(0, 10), '2026-10-19')
  })
})

// ---------------------------------------------------------------------------
// computeProductAnalytics — honest maths
// ---------------------------------------------------------------------------
describe('computeProductAnalytics', () => {
  const DAY0 = oct21 - 7 * DAY // window [Day0, Day7)
  const id = (s) => s.padEnd(8, '0')

  it('empty log → honest empty shape', () => {
    const out = run([])
    assert.equal(out.source.status, 'empty')
    assert.equal(out.source.coverageFrom, null)
    assert.equal(out.kpis.activeCurrent.units, 0)
    assert.equal(out.funnel.available, false)
    assert.equal(out.cohorts.length, 0)
    assert.equal(out.trends.dailyActive.length, 7)
    for (const d of out.trends.dailyActive) assert.equal(d.count, 0)
  })

  it('counts events and units separately (never conflated)', () => {
    const u = id('usrAAA1')
    const events = [
      ev(DAY0 + 3600e3, 'trade_created', u),
      ev(DAY0 + 3700e3, 'trade_created', u),
      ev(DAY0 + 3800e3, 'trade_updated', u),
    ]
    const out = run(events)
    assert.equal(out.kpis.totalEvents.events, 3)
    assert.equal(out.kpis.activeCurrent.units, 1)
    assert.equal(out.kpis.newUnits.units, 1) // first-ever event inside window
    assert.equal(out.kpis.returningUnits.units, 0) // no prior activity
  })

  it('new vs returning vs reactivated vs inactive are mutually consistent', () => {
    // unit A: active long ago, 15-day gap, active again in window → reactivated
    // unit B: active yesterday (before window), active in window → returning
    // unit C: first-ever event in window → new
    // unit D: only ever active before the window → inactive
    const longAgo = DAY0 - 30 * DAY
    const events = [
      ev(longAgo, 'app_opened', 'unit-aaa001'),
      ev(DAY0 - 15 * DAY - 3600e3, 'app_opened', 'unit-aaa001'),
      ev(DAY0 + 1000e3, 'trade_created', 'unit-aaa001'),

      ev(DAY0 - 2 * DAY, 'app_opened', 'unit-bbb002'),
      ev(DAY0 + 1000e3, 'trade_created', 'unit-bbb002'),

      ev(DAY0 + 2000e3, 'app_opened', 'unit-ccc003'),

      ev(DAY0 - 3 * DAY, 'app_opened', 'unit-ddd004'),
      ev(DAY0 - 1 * DAY, 'trade_created', 'unit-ddd004'),
    ]
    const out = run(events)
    assert.equal(out.kpis.newUnits.units, 1)
    assert.equal(out.kpis.returningUnits.units, 2)
    assert.equal(out.kpis.reactivatedUnits.units, 1)
    assert.equal(out.kpis.reactivatedUnits.gapDays, REACTIVATION_GAP_DAYS)
    assert.equal(out.kpis.activeCurrent.units, 3)
    assert.equal(out.kpis.inactiveUnits.units, 1)
  })

  it('previous-window comparisons use the identical preceding span', () => {
    const events = [
      ev(DAY0 - 3 * DAY, 'app_opened', 'unit-ppv001'),
      ev(DAY0 + 1000e3, 'app_opened', 'unit-aaa001'),
    ]
    const out = run(events)
    assert.equal(out.kpis.activeCurrent.units, 1)
    assert.equal(out.kpis.activeCurrent.prevUnits, 1)
    assert.equal(out.kpis.activeCurrent.delta, 0)
  })

  it('activation rate: qualifying event within the window after first sight', () => {
    // new unit A activates (trade after app_opened, same day) — in
    // new unit B records only app_opened — out
    const events = [
      ev(DAY0 + 1000e3, 'app_opened', 'unit-act001'),
      ev(DAY0 + 2 * DAY, 'trade_created', 'unit-act001'),
      ev(DAY0 + 1100e3, 'app_opened', 'unit-noact1'),
    ]
    const out = run(events)
    assert.equal(out.activation.activated, 1)
    assert.equal(out.activation.of, 2)
    assert.ok(Math.abs(out.activation.ratePct - 50) < 1e-9)
  })

  it('activation ignores qualifying events AFTER the 7-day window', () => {
    const late = DAY0 + (ACTIVATION_WINDOW_DAYS + 2) * DAY
    const events = [
      ev(DAY0 + 1000e3, 'app_opened', 'unit-late01'),
      ev(late, 'trade_created', 'unit-late01'),
    ]
    const out = run(events, { generatedAtMs: late + DAY }) // cohort fully observed
    assert.equal(out.activation.activated, 0)
  })

  it('funnel: unique units per step, share vs first and step-through', () => {
    const opened = 'unit-funl001'
    const openedTraded = 'unit-funl002'
    const full = 'unit-funl003'
    const events = [
      ev(DAY0 + 1000e3, 'app_opened', opened),
      ev(DAY0 + 1100e3, 'app_opened', openedTraded),
      ev(DAY0 + 1200e3, 'app_opened', full),
      ev(DAY0 + 1 * DAY, 'trade_created', openedTraded),
      ev(DAY0 + 1 * DAY, 'trade_created', full),
      ev(DAY0 + 2 * DAY, 'journal_entry_created', full),
    ]
    const out = run(events)
    assert.equal(out.funnel.available, true)
    const [s1, s2, s3] = out.funnel.steps
    assert.equal(s1.units, 3)
    assert.equal(s2.units, 2)
    assert.equal(s3.units, 1)
    assert.ok(Math.abs(s2.shareOfFirst - (2 / 3) * 100) < 1e-9)
    assert.ok(Math.abs(s3.stepThrough - 50) < 1e-9)
  })

  it('daily trends zero-fill gaps and count unique units per day', () => {
    const events = [
      ev(oct21 - 6 * DAY + 3600e3, 'app_opened', 'unit-dly001'),
      ev(oct21 - 6 * DAY + 3700e3, 'app_opened', 'unit-dly001'),
      // quiet days in between
      ev(oct21 - 1 * DAY + 3600e3, 'app_opened', 'unit-dly002'),
    ]
    const out = run(events)
    const d3 = out.trends.dailyActive[1]
    assert.equal(d3.count, 1)
    assert.equal(out.trends.dailyActive[2].count, 0)
    assert.equal(out.trends.dailyActive[6].count, 1)
  })

  it('cohort retention: pct math, counts carried alongside, day-1 definition', () => {
    // Cohort starts Mon 2026-10-19 (week start of DAY0 window? make events explicit).
    const cohort = Date.parse('2026-10-19T00:00:00.000Z') // Monday
    const unit = 'unit-coh001'
    const unit2 = 'unit-coh002'
    const events = [
      ev(cohort + 3600e3, 'app_opened', unit), // day 0
      ev(cohort + 3600e3, 'app_opened', unit2), // day 0
      ev(cohort + 1 * DAY + 3600e3, 'trade_created', unit), // day 1: only A retained
    ]
    const out = run(events, { fromMs: cohort, toMs: cohort + 3 * DAY, generatedAtMs: cohort + 40 * DAY })
    assert.equal(out.cohorts.length, 1)
    const c = out.cohorts[0]
    assert.equal(c.size, 2)
    assert.equal(c.cohortStart, '2026-10-19')
    const d1 = c.cells.d1
    assert.equal(d1.complete, true)
    assert.equal(d1.retained, 1)
    assert.ok(Math.abs(d1.pct - 50) < 1e-9)
  })

  it('trailing cohorts are flagged incomplete, never presented as finished', () => {
    const cohort = Date.parse('2026-10-19T00:00:00.000Z')
    const events = [ev(cohort + 3600e3, 'app_opened', 'unit-lat001')]
    // generatedAt only 5 days after cohort start: d7/d14/d28 are not
    // observable yet and MUST be marked incomplete, not 0%.
    const out = run(events, { fromMs: cohort, toMs: cohort + 3 * DAY, generatedAtMs: cohort + 5 * DAY })
    const c = out.cohorts[0]
    assert.equal(c.cells.d1.complete, true)
    assert.equal(c.cells.d7.complete, false)
    assert.equal(c.cells.d14.complete, false)
    assert.equal(c.cells.d28.complete, false)
  })

  it('feature adoption: per-type event counts and unit counts + deltas', () => {
    const events = [
      ev(DAY0 + 1000e3, 'trade_created', 'unit-ado001'),
      ev(DAY0 - 2 * DAY, 'trade_created', 'unit-ado002'), // previous window
      ev(DAY0 + 1000e3, 'journal_entry_created', 'unit-ado001'),
    ]
    const out = run(events)
    const trade = out.adoption.find((a) => a.type === 'trade_created')
    assert.equal(trade.events, 1)
    assert.equal(trade.previousEvents, 1)
    assert.equal(trade.units, 1)
    assert.equal(trade.previousUnits, 1)
    const goal = out.adoption.find((a) => a.type === 'goal_created')
    assert.equal(goal.events, 0)
  })

  it('adoption carries the observational disclaimer verbatim', () => {
    const out = run([])
    assert.match(out.disclaimer, /observational/)
    assert.match(out.disclaimer, /does not cause/)
  })
})
