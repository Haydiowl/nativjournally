import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Trade } from '../../../data/trades'
import type { Experiment } from '../../../data/experiments'
import {
  comparePeriods,
  evaluateAdherence,
  experimentMetrics,
  experimentWindow,
  signalReport,
  snapshotBaseline,
  targetSummary,
} from '../experiments'
import { canTransition, validateExperimentInput } from '../../../data/experiments'

const mk = (over: Partial<Trade> & { id: string }): Trade => ({
  date: '2026-09-10',
  symbol: 'AAPL',
  side: 'buy',
  quantity: 10,
  entryPrice: 100,
  exitPrice: 110,
  pnl: 100, // (110-100)*10 — stored equals recomputed
  pnlPercent: 10,
  strategy: 'Swing',
  notes: '',
  status: 'closed',
  tags: [],
  mistakes: [],
  ...over,
})

const exp = (over: Partial<Experiment> = {}): Experiment => ({
  id: 'e1',
  name: 'Follow the plan',
  description: '',
  hypothesis: 'Following the plan is associated with better R.',
  behaviorChange: 'Answer the plan question honestly on every trade.',
  adherenceSignal: { kind: 'plan-yes' },
  baselineFrom: '2026-08-01',
  baselineTo: '2026-08-31',
  baseline: {
    eligible: 4, total: 200, average: 50, winRate: 75, wins: 3, losses: 1,
    avgR: 1.5, rCount: 2, maxDrawdown: -50, maxDrawdownPct: -25,
    grossProfit: 300, grossLoss: 100, feeTotal: 5, mistakeCount: 1,
    adherence: { adherent: 2, evaluated: 4, unknown: 0, rate: 50 },
  },
  targetTrades: 10,
  targetEndDate: null,
  startDate: '2026-09-01',
  endDate: null,
  status: 'active',
  portfolio: 'all',
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
  completedAt: null,
  evaluationNotes: '',
  conclusion: '',
  history: [{ at: '2026-09-01T00:00:00.000Z', from: 'planned', to: 'planned' }],
  ...over,
})

describe('experimentWindow', () => {
  const trades = [
    mk({ id: 'before', date: '2026-08-15' }),
    mk({ id: 'in1', date: '2026-09-05' }),
    mk({ id: 'in2', date: '2026-09-10', status: 'open', exitPrice: 0, pnl: 0 }),
    mk({ id: 'after', date: '2026-10-01' }),
    mk({ id: 'other', date: '2026-09-07', portfolio: 'Growth' }),
  ]

  it('bounds by date, separates opens, never double counts', () => {
    // Default window is [2026-09-01, unbounded): in1 + after + other are
    // eligible; in2 is open (pending); before is out of range.
    const w = experimentWindow(trades, exp())
    assert.deepStrictEqual(w.eligible.map(t => t.id), ['in1', 'after', 'other'])
    assert.deepStrictEqual(w.pendingOpen.map(t => t.id), ['in2'])
    const ids = [...w.eligible, ...w.pendingOpen].map(t => t.id)
    assert.strictEqual(new Set(ids).size, ids.length)
  })

  it('respects portfolio scope and end dates', () => {
    const w = experimentWindow(trades, exp({ portfolio: 'Growth' }))
    assert.deepStrictEqual(w.eligible.map(t => t.id), ['other'])
    const bounded = experimentWindow(trades, exp({ endDate: '2026-09-06' }))
    assert.deepStrictEqual(bounded.eligible.map(t => t.id), ['in1'])
    assert.deepStrictEqual(bounded.pendingOpen.map(t => t.id), [])
  })
})

describe('evaluateAdherence', () => {
  const t = mk({ id: 't', planFollowed: 'yes', mistakes: ['FOMO'], planChecks: { 'entry-setup': true } })
  it('scores known answers, unknowns stay unknown', () => {
    assert.strictEqual(evaluateAdherence(t, { kind: 'plan-yes' }), 'adherent')
    assert.strictEqual(evaluateAdherence({ ...t, planFollowed: 'no' }, { kind: 'plan-yes' }), 'non-adherent')
    assert.strictEqual(evaluateAdherence({ ...t, planFollowed: undefined }, { kind: 'plan-yes' }), 'unknown')
    assert.strictEqual(evaluateAdherence(t, { kind: 'mistake-absent' }), 'non-adherent')
    assert.strictEqual(evaluateAdherence({ ...t, mistakes: [] }, { kind: 'mistake-absent' }), 'adherent')
    assert.strictEqual(evaluateAdherence(t, { kind: 'mistake-absent', mistake: 'fomo' }), 'non-adherent')
    assert.strictEqual(evaluateAdherence(t, { kind: 'mistake-absent', mistake: 'Revenge' }), 'adherent')
    assert.strictEqual(evaluateAdherence(t, { kind: 'check', criterion: 'entry-setup' }), 'adherent')
    assert.strictEqual(evaluateAdherence(t, { kind: 'check', criterion: 'exit-plan' }), 'unknown')
  })

  it('signalReport excludes unknowns from the rate', () => {
    const r = signalReport(
      [t, { ...t, id: 'u', planFollowed: undefined }, { ...t, id: 'n', planFollowed: 'no' }],
      { kind: 'plan-yes' }
    )
    assert.deepStrictEqual(r, { adherent: 1, nonAdherent: 1, unknown: 1, evaluated: 2, rate: 50 })
    assert.deepStrictEqual(signalReport([], { kind: 'plan-yes' }), {
      adherent: 0, nonAdherent: 0, unknown: 0, evaluated: 0, rate: null,
    })
  })
})

describe('experimentMetrics + snapshotBaseline', () => {
  it('computes the documented metric set with adherence', () => {
    // e1 +100 (fee 5, SL 95 -> R 95/50=1.9), e2 +50, e3 -60.
    const trades = [
      mk({ id: 'e1', date: '2026-09-05', fee: 5, pnl: 95, pnlPercent: 9.5, stopLoss: 95, planFollowed: 'yes' }),
      mk({ id: 'e2', date: '2026-09-06', quantity: 5, entryPrice: 100, exitPrice: 110, pnl: 50, pnlPercent: 10, planFollowed: 'yes' }),
      mk({ id: 'e3', date: '2026-09-07', quantity: 10, entryPrice: 100, exitPrice: 94, pnl: -60, pnlPercent: -6, planFollowed: 'no', mistakes: ['Late'] }),
    ]
    const m = experimentMetrics(trades, { kind: 'plan-yes' })
    assert.strictEqual(m.eligible, 3)
    assert.strictEqual(m.total, 85) // 95+50-60
    assert.strictEqual(m.winRate, (2 / 3) * 100)
    assert.strictEqual(m.avgR, 1.9) // only e1 has risk
    assert.strictEqual(m.rCount, 1)
    assert.strictEqual(m.feeTotal, 5)
    assert.strictEqual(m.mistakeCount, 1)
    assert.deepStrictEqual(m.adherence, { adherent: 2, evaluated: 3, unknown: 0, rate: (2 / 3) * 100 })
    assert.deepStrictEqual(experimentMetrics([]), {
      eligible: 0, total: 0, average: 0, winRate: 0, wins: 0, losses: 0,
      avgR: null, rCount: 0, maxDrawdown: 0, maxDrawdownPct: 0,
      grossProfit: 0, grossLoss: 0, feeTotal: 0, mistakeCount: 0, adherence: null,
    })
  })

  it('freezes baselines over the baseline window', () => {
    const trades = [
      mk({ id: 'b1', date: '2026-08-10' }),
      mk({ id: 'b2', date: '2026-08-20', quantity: 5, entryPrice: 100, exitPrice: 90, pnl: -50, pnlPercent: -10 }),
      mk({ id: 'live', date: '2026-09-10' }),
    ]
    const snap = snapshotBaseline(trades, exp())
    assert.strictEqual(snap.eligible, 2)
    assert.strictEqual(snap.total, 50) // 100-50; September trade excluded
    assert.deepStrictEqual(snap.adherence, { adherent: 0, evaluated: 0, unknown: 2, rate: null })
  })
})

describe('comparePeriods + targetSummary', () => {
  it('diffs frozen baseline vs current and flags overlap', () => {
    const base = exp().baseline
    const cur = { ...base, total: 260, avgR: 2, maxDrawdown: -20, adherence: { adherent: 6, evaluated: 8, unknown: 0, rate: 75 } }
    const c = comparePeriods(base, cur, { from: '2026-08-01', to: '2026-08-31' }, { from: '2026-09-01', to: null })
    assert.strictEqual(c.netDelta, 60)
    assert.strictEqual(c.avgRDelta, 0.5)
    assert.strictEqual(c.drawdownDelta, 30)
    assert.strictEqual(c.adherenceDelta, 25)
    assert.strictEqual(c.overlap, false)
    assert.strictEqual(c.overlapNote, null)
    const over = comparePeriods(base, cur, { from: '2026-08-01', to: '2026-09-15' }, { from: '2026-09-01', to: null })
    assert.strictEqual(over.overlap, true)
    assert.ok((over.overlapNote ?? '').includes('overlap'))
  })

  it('tracks sample and date targets', () => {
    assert.deepStrictEqual(targetSummary(exp(), 4, '2026-09-10'), {
      byTrades: { done: 4, target: 10, reached: false },
      byDate: { end: null, remainingDays: null, reached: false },
    })
    assert.deepStrictEqual(targetSummary(exp({ targetTrades: null, targetEndDate: '2026-09-05' }), 4, '2026-09-10').byDate, {
      end: '2026-09-05', remainingDays: -5, reached: true,
    })
  })
})

describe('lifecycle guards + input validation', () => {
  it('allows only documented transitions', () => {
    assert.strictEqual(canTransition('planned', 'active'), true)
    assert.strictEqual(canTransition('active', 'paused'), true)
    assert.strictEqual(canTransition('paused', 'active'), true)
    assert.strictEqual(canTransition('active', 'completed'), true)
    assert.strictEqual(canTransition('completed', 'active'), false)
    assert.strictEqual(canTransition('abandoned', 'planned'), false)
    assert.strictEqual(canTransition('planned', 'completed'), false)
  })

  it('rejects incomplete experiment definitions', () => {
    const good = {
      name: 'X', hypothesis: 'H', behaviorChange: 'B',
      adherenceSignal: { kind: 'plan-yes' } as const,
      baselineFrom: '2026-08-01', baselineTo: '2026-08-31',
      startDate: '2026-09-01', targetTrades: 10 as number | null,
    }
    assert.deepStrictEqual(validateExperimentInput(good), [])
    const bad = validateExperimentInput({ ...good, name: '  ', baselineFrom: '2026-09-30', targetTrades: null })
    assert.ok(bad.some(e => e.includes('Name')))
    assert.ok(bad.some(e => e.includes('Baseline start')))
    assert.ok(bad.some(e => e.includes('target')))
    assert.ok(validateExperimentInput({ ...good, targetTrades: 2.5 }).some(e => e.includes('whole number')))
  })
})
