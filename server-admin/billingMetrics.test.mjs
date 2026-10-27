/**
 * Unit tests for the admin billing analytics (Phase 3, PRD §5).
 *
 * Covers the documented rules: MRR normalization per currency, exclusion of
 * trials/incomplete/one-time, inclusion of past-due, cancel-at-period-end
 * staleness, deduplication, churn formula, coverage-gated comparisons, plan
 * distribution, and malformed-record handling. Run with node --test.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normaliseBillingExport,
  computeBillingWindow,
  monthlyMrrAmount,
  buildBillingSummary,
} from './billingMetrics.mjs'

const DAY = 86400000
// Fixed "now": 2026-05-15T12:00:00Z
const NOW = Date.UTC(2026, 4, 15, 12, 0, 0)

const base = (overrides = {}) => ({
  id: 'sub_1',
  userId: 'usr_1',
  userLabel: 'user-001',
  planId: 'premium-monthly',
  status: 'active',
  interval: 'month',
  amount: 15,
  currency: 'USD',
  startTime: new Date(NOW - 30 * DAY).toISOString(),
  latestPayment: { status: 'paid', at: new Date(NOW - 2 * DAY).toISOString() },
  ...overrides,
})

const plan = (overrides = {}) => ({
  id: 'premium-monthly',
  name: 'Premium',
  amount: 15,
  currency: 'USD',
  interval: 'month',
  ...overrides,
})

// ---------------------------------------------------------------------------
// monthlyMrrAmount normalization
// ---------------------------------------------------------------------------
test('MRR normalization: month/quarter/year, one_time → null', () => {
  assert.equal(monthlyMrrAmount(15, 'month'), 15)
  assert.equal(monthlyMrrAmount(30, 'quarter'), 10)
  assert.equal(monthlyMrrAmount(120, 'year'), 10)
  assert.equal(monthlyMrrAmount(50, 'one_time'), null)
})

// ---------------------------------------------------------------------------
// Export shape-guarding
// ---------------------------------------------------------------------------
test('export validation requires a JSON object', () => {
  assert.equal(normaliseBillingExport(null).valid, false)
  assert.equal(normaliseBillingExport([1, 2, 3]).valid, false)
})

test('duplicate subscription ids are deduplicated — revenue cannot inflate', () => {
  const exportData = {
    provider: 'fixture',
    generatedAt: new Date(NOW).toISOString(),
    plans: [plan()],
    subscriptions: [base(), base({ id: 'sub_1', userLabel: 'user-002' })],
  }
  const parsed = normaliseBillingExport(exportData)
  assert.equal(parsed.subscriptions.length, 1)
  assert.equal(parsed.subscriptions[0].userLabel, 'user-002') // last valid record wins

  const window = computeBillingWindow(parsed.subscriptions, NOW - 7 * DAY, NOW, NOW)
  assert.equal(window.mrr.byCurrency[0].subscribers, 1)
  assert.equal(window.mrr.byCurrency[0].amount, 15)
})

test('malformed records are dropped, valid ones kept', () => {
  const exportData = {
    generatedAt: new Date(NOW).toISOString(),
    plans: [plan()],
    subscriptions: [
      base(),
      base({ id: 'bad-1', startTime: 'not-a-date' }),
      base({ id: 'bad-2', status: 'weird' }),
      { id: 'bad-3', status: 'active' }, // no startTime
      base({ id: 'bad-4', amount: 'fifteen' }), // non-numeric with no plan fallback → falls back to plan amount 15 (valid)
    ],
  }
  // bad-4 inherits the plan amount, so it remains valid — drop test focuses
  // on the actually-malformed set.
  const parsed = normaliseBillingExport(exportData)
  const ids = parsed.subscriptions.map((s) => s.id)
  assert.equal(ids.includes('bad-1'), false)
  assert.equal(ids.includes('bad-2'), false)
  assert.equal(ids.includes('bad-3'), false)
  assert.equal(ids.includes('sub_1'), true)
})

// ---------------------------------------------------------------------------
// MRR rules
// ---------------------------------------------------------------------------
test('MRR excludes trials, incomplete, canceled and one-time; includes past_due', () => {
  const exp = normaliseBillingExport({
    generatedAt: new Date(NOW).toISOString(),
    plans: [plan()],
    subscriptions: [
      base(), // active paid → 15
      base({ id: 'sub_t', status: 'trialing', trialEnd: new Date(NOW + 10 * DAY).toISOString() }),
      base({ id: 'sub_i', status: 'incomplete' }),
      base({ id: 'sub_c', status: 'canceled', canceledAt: new Date(NOW - 5 * DAY).toISOString() }),
      base({ id: 'sub_o', interval: 'one_time', amount: 99 }),
      base({ id: 'sub_pd', status: 'past_due', amount: 15, latestPayment: { status: 'failed' } }),
      base({ id: 'sub_eur', currency: 'EUR', amount: 12 }),
    ],
  })
  const w = computeBillingWindow(exp.subscriptions, NOW - 30 * DAY, NOW, NOW)

  const usd = w.mrr.byCurrency.find((r) => r.currency === 'USD')
  const eur = w.mrr.byCurrency.find((r) => r.currency === 'EUR')
  assert.equal(usd.amount, 30) // active 15 + past_due 15 (documented dunning rule)
  assert.equal(usd.subscribers, 2)
  assert.equal(eur.amount, 12)
  assert.equal(w.mrr.byCurrency.length, 2) // never combined into one total
})

test('currencies are never combined into a single total', () => {
  const exp = normaliseBillingExport({
    generatedAt: new Date(NOW).toISOString(),
    plans: [plan(), plan({ id: 'premium-eur', amount: 12, currency: 'EUR' })],
    subscriptions: [
      base(),
      base({ id: 'sub_2', currency: 'EUR', amount: 12 }),
      base({ id: 'sub_3', currency: 'GBP', amount: 9 }),
    ],
  })
  const w = computeBillingWindow(exp.subscriptions, NOW - 7 * DAY, NOW, NOW)
  assert.equal(w.mrr.byCurrency.length, 3)
  const sum = w.mrr.byCurrency.reduce((n, r) => n + r.amount, 0)
  // Each currency keeps its own row and its own amount — the sum exists only
  // as an implementation detail of this assertion, never as a displayed total.
  assert.equal(w.mrr.byCurrency.length, 3)
  assert.deepEqual(
    w.mrr.byCurrency.map(r => `${r.currency} ${r.amount}`),
    ['EUR 12', 'GBP 9', 'USD 15']
  )
})

test('canceled status without canceledAt ends at the export timestamp', () => {
  const generatedAt = NOW
  const exp = normaliseBillingExport({
    generatedAt: new Date(generatedAt).toISOString(),
    plans: [plan()],
    subscriptions: [base({ id: 'c1', status: 'canceled' })], // canceledAt missing
  })
  // Window ends after generation so the effective end (== generatedAt) is inside.
  const w = computeBillingWindow(exp.subscriptions, generatedAt - DAY, generatedAt + DAY, generatedAt)
  assert.equal(w.canceled, 1)
  // Previous window (before generation) contributes nothing.
  assert.equal(w.newPaid.previous, 0)
})

test('active with cancelAtPeriodEnd + future period end still counts MRR ( churns later )', () => {
  const exp = normaliseBillingExport({
    generatedAt: new Date(NOW).toISOString(),
    plans: [plan()],
    subscriptions: [
      base({
        id: 'cape',
        cancelAtPeriodEnd: true,
        currentPeriodEnd: new Date(NOW + 10 * DAY).toISOString(),
      }),
    ],
  })
  const w = computeBillingWindow(exp.subscriptions, NOW - 7 * DAY, NOW, NOW)
  assert.equal(w.mrr.byCurrency[0].amount, 15)
  // ...and it is NOT yet canceled (its effective end is in the future)
  assert.equal(w.canceled, 0)
})

test('period end in the past before export = effectively ended (staleness rule)', () => {
  const generatedAt = NOW
  const exp = normaliseBillingExport({
    generatedAt: new Date(generatedAt).toISOString(),
    plans: [plan()],
    subscriptions: [
      base({ id: 'stale', currentPeriodEnd: new Date(NOW - 2 * DAY).toISOString() }),
    ],
  })
  const w = computeBillingWindow(exp.subscriptions, NOW - 7 * DAY, generatedAt, generatedAt)
  assert.equal(w.mrr.byCurrency.length, 0) // no live MRR
})

// ---------------------------------------------------------------------------
// Churn
// ---------------------------------------------------------------------------
test('churn = ended-in-window ÷ paid-live-at-window-start', () => {
  // 4 live at window start (a, b, c, and d — d only cancels 3 days in);
  // 1 cancels inside the window → 1/4 = 25%.
  const start = Date.UTC(2026, 4, 1)
  const end = Date.UTC(2026, 4, 15)
  const exp = normaliseBillingExport({
    generatedAt: new Date(end).toISOString(),
    plans: [plan()],
    subscriptions: [
      base({ id: 'a' }),
      base({ id: 'b', startTime: new Date(NOW - 90 * DAY).toISOString() }),
      base({ id: 'c', startTime: new Date(NOW - 200 * DAY).toISOString() }),
      base({
        id: 'd',
        startTime: new Date(NOW - 90 * DAY).toISOString(),
        status: 'canceled',
        canceledAt: new Date(start + 3 * DAY).toISOString(),
      }),
    ],
  })
  const w = computeBillingWindow(exp.subscriptions, start, end, end)
  assert.equal(w.churn.cohortStart, 4) // d was live at the window start, too
  assert.equal(w.churn.canceledInWindow, 1)
  assert.equal(w.churn.rate, 25)
})

test('zero cohort reports no rate instead of a fabricated 0%', () => {
  const exp = normaliseBillingExport({
    generatedAt: new Date(NOW).toISOString(),
    plans: [plan()],
    subscriptions: [base({ startTime: new Date(NOW - 3 * DAY).toISOString() })],
  })
  const w = computeBillingWindow(exp.subscriptions, NOW - 30 * DAY, NOW - 20 * DAY, NOW)
  assert.equal(w.churn.cohortStart, 0)
  assert.equal(w.churn.rate, null)
})

// ---------------------------------------------------------------------------
// Comparisons & coverage
// ---------------------------------------------------------------------------
test('new-paid and canceled counts respect the half-open window', () => {
  const start = Date.UTC(2026, 4, 1)
  const end = Date.UTC(2026, 4, 15)
  const exp = normaliseBillingExport({
    generatedAt: new Date(end).toISOString(),
    plans: [plan()],
    subscriptions: [
      base({ id: 'n1', startTime: new Date(start).toISOString() }), // boundary: included
      base({ id: 'n2', startTime: new Date(end - 1).toISOString() }), // inside
      base({ id: 'n3', startTime: new Date(end).toISOString() }), // excluded (to is exclusive)
      base({
        id: 'c1',
        startTime: new Date(NOW - 100 * DAY).toISOString(),
        status: 'canceled',
        canceledAt: new Date(start + DAY).toISOString(),
      }),
    ],
  })
  const w = computeBillingWindow(exp.subscriptions, start, end, end)
  assert.equal(w.newPaid.count, 2)
  assert.equal(w.canceled, 1)
})

test('comparisons only when both windows have data coverage', () => {
  const start = Date.UTC(2026, 4, 1)
  const end = Date.UTC(2026, 4, 15)
  const firstStart = Date.UTC(2026, 3, 20)

  // Coverage: earliest record is 2026-04-20 < window start (2026-05-01);
  // the PREVIOUS window (Apr 17 – May 1) covers Apr 20 → fully inside. Valid.
  const covered = normaliseBillingExport({
    generatedAt: new Date(end).toISOString(),
    plans: [plan()],
    subscriptions: [
      base({ id: 'old', startTime: new Date(firstStart).toISOString() }),
      base({ id: 'new1', startTime: new Date(start + 5 * DAY).toISOString() }),
    ],
  })
  const w1 = computeBillingWindow(covered.subscriptions, start, end, end)
  assert.equal(w1.comparisonAvailable, true)
  // 'old' began on Apr 20 — inside the previous window → counts as a new
  // paid subscription there.
  assert.equal(w1.newPaid.previous, 1)

  // Coverage: earliest record is INSIDE the window; previous window has no
  // data → comparison suppressed.
  const uncovered = normaliseBillingExport({
    generatedAt: new Date(end).toISOString(),
    plans: [plan()],
    subscriptions: [base({ id: 'only', startTime: new Date(start + 5 * DAY).toISOString() })],
  })
  const w2 = computeBillingWindow(uncovered.subscriptions, start, end, end)
  assert.equal(w2.comparisonAvailable, false)
  // The raw counts are still computed; the summary only suppresses the delta.
  assert.equal(w2.newPaid.count, 1)
  assert.equal(w2.newPaid.previous, 0)
})

// ---------------------------------------------------------------------------
// Plan distribution
// ---------------------------------------------------------------------------
test('plan distribution groups live paid and trialing only', () => {
  const exp = normaliseBillingExport({
    generatedAt: new Date(NOW).toISOString(),
    plans: [
      plan(),
      plan({ id: 'premium-monthly', name: 'Premium', amount: 15, currency: 'USD', interval: 'month' }),
    ],
    subscriptions: [
      base(),
      base({ id: 't1', status: 'trialing', trialEnd: new Date(NOW + DAY).toISOString() }),
      base({ id: 'x1', status: 'canceled', canceledAt: new Date(NOW - DAY).toISOString() }),
      base({ id: 'o1', interval: 'one_time', amount: 99, planId: 'lifetime' }),
    ],
  })
  const w = computeBillingWindow(exp.subscriptions, NOW - 7 * DAY, NOW, NOW)
  assert.equal(w.planDistribution.length, 1)
  assert.equal(w.planDistribution[0].active, 1)
  assert.equal(w.planDistribution[0].trialing, 1)
  assert.equal(w.planDistribution[0].monthly, 15) // the trial contributes zero MRR
})

test('premiumUsers counts distinct paying accounts, not subscriptions', () => {
  const exp = normaliseBillingExport({
    generatedAt: new Date(NOW).toISOString(),
    plans: [plan()],
    subscriptions: [
      base({ id: 's1' }), // usr_1
      base({ id: 's2', userId: 'usr_1' }), // same account, second subscription
      base({ id: 's3', userId: 'usr_2' }),
      base({ id: 's4', userId: 'usr_3', status: 'trialing' }), // trials are not paying
      base({ id: 's5', userId: null }), // missing user id cannot be counted
    ],
  })
  const w = computeBillingWindow(exp.subscriptions, NOW - 7 * DAY, NOW, NOW)
  assert.equal(w.premiumUsers, 2)
})

// ---------------------------------------------------------------------------
// Summary-level statuses (honest unavailability)
// ---------------------------------------------------------------------------
test('summary marks free accounts / conversion unavailable, others available', () => {
  const exp = normaliseBillingExport({
    generatedAt: new Date(NOW).toISOString(),
    plans: [plan()],
    subscriptions: [base()],
  })
  const metrics = buildBillingSummary(exp.subscriptions, NOW - 7 * DAY, NOW, NOW, exp)
  assert.equal(metrics.activePaid.status, 'available')
  assert.equal(metrics.activePaid.count, 1)
  assert.equal(metrics.activeFreeAccounts.status, 'unavailable')
  assert.equal(metrics.conversionRate.status, 'unavailable')
  assert.equal(metrics.mrr.status, 'available')
  assert.equal(metrics.mrr.byCurrency[0].amount, 15)
  assert.equal(metrics.churn.status, 'available')
})

test('summary with zero records degrades to unavailable everywhere applicable', () => {
  const metrics = buildBillingSummary([], NOW - 7 * DAY, NOW, NOW, null)
  assert.equal(metrics.activePaid.status, 'unavailable')
  assert.equal(metrics.mrr.status, 'unavailable')
  assert.equal(metrics.churn.status, 'unavailable')
  assert.equal(metrics.growthDaily.status, 'available') // zero-filled day buckets
})
