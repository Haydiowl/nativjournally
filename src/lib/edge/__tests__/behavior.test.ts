import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Trade } from '../../../data/trades'
import {
  executionQuality,
  mistakeLabelComparison,
  moodOutcomes,
  planAdherence,
} from '../behavior'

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

describe('planAdherence', () => {
  // yes: 3 x +100 = 300. no: 3 x -50 = -150. partial: 1 x +20. unrecorded: 2.
  const trades = [
    mk({ id: 'y1', date: '2026-09-10', planFollowed: 'yes' }),
    mk({ id: 'y2', date: '2026-09-11', planFollowed: 'yes' }),
    mk({ id: 'y3', date: '2026-09-12', planFollowed: 'yes' }),
    mk({ id: 'n1', date: '2026-09-13', quantity: 10, entryPrice: 100, exitPrice: 95, pnl: -50, pnlPercent: -5, planFollowed: 'no' }),
    mk({ id: 'n2', date: '2026-09-14', quantity: 10, entryPrice: 100, exitPrice: 95, pnl: -50, pnlPercent: -5, planFollowed: 'no' }),
    mk({ id: 'n3', date: '2026-09-15', quantity: 10, entryPrice: 100, exitPrice: 95, pnl: -50, pnlPercent: -5, planFollowed: 'no' }),
    mk({ id: 'p1', date: '2026-09-16', quantity: 10, entryPrice: 100, exitPrice: 102, pnl: 20, pnlPercent: 2, planFollowed: 'partial' }),
    mk({ id: 'u1', date: '2026-09-17' }),
    mk({ id: 'u2', date: '2026-09-18' }),
  ]

  it('groups in fixed order with realized stats, invalid answers unrecorded', () => {
    const g = planAdherence(trades).value.groups
    assert.deepStrictEqual(g.map(x => x.answer), ['yes', 'no', 'partial', '(unrecorded)'])
    assert.deepStrictEqual(
      g.map(x => [x.count, x.total]),
      [[3, 300], [3, -150], [1, 20], [2, 200]]
    )
    assert.strictEqual(g[0].winRate, 100)
    assert.deepStrictEqual(g[0].tradeIds, ['y1', 'y2', 'y3'])
  })

  it('buckets an invalid answer as unrecorded (validation flags it)', () => {
    const g = planAdherence([mk({ id: 'z', planFollowed: 'sometimes' as unknown as 'yes' })]).value.groups
    assert.strictEqual(g[3].count, 1)
    assert.strictEqual(g[0].count, 0)
  })

  it('is empty-safe', () => {
    const g = planAdherence([]).value.groups
    assert.strictEqual(g.length, 4)
    assert.ok(g.every(x => x.count === 0 && x.total === 0))
  })
})

describe('moodOutcomes', () => {
  it('compares verbatim mood labels, blanks excluded and counted', () => {
    const trades = [
      mk({ id: 'c1', date: '2026-09-10', mood: 'Calm' }),
      mk({ id: 'c2', date: '2026-09-11', mood: 'Calm' }),
      mk({ id: 'c3', date: '2026-09-12', mood: 'Calm' }),
      mk({ id: 'a1', date: '2026-09-13', quantity: 10, entryPrice: 100, exitPrice: 98, pnl: -20, pnlPercent: -2, mood: 'Anxious' }),
      mk({ id: 'a2', date: '2026-09-14', quantity: 10, entryPrice: 100, exitPrice: 98, pnl: -20, pnlPercent: -2, mood: 'Anxious' }),
      mk({ id: 'a3', date: '2026-09-15', quantity: 10, entryPrice: 100, exitPrice: 98, pnl: -20, pnlPercent: -2, mood: 'Anxious' }),
      mk({ id: 'b1', date: '2026-09-16', mood: '  ' }),
    ]
    const r = moodOutcomes(trades)
    assert.strictEqual(r.value.groups.length, 2)
    assert.strictEqual(r.value.groups[0].mood, 'Calm') // sorted by average desc
    assert.strictEqual(r.value.groups[0].average, 100)
    assert.strictEqual(r.value.groups[1].average, -20)
    assert.deepStrictEqual(r.meta.exclusions, { 'missing-dimension': 1 })
    assert.strictEqual(r.meta.eligibleCount, 6)
  })
})

describe('mistakeLabelComparison', () => {
  const trades = [
    mk({ id: 'm1', date: '2026-09-10', quantity: 10, entryPrice: 100, exitPrice: 94, pnl: -60, pnlPercent: -6, mistakes: ['FOMO'] }),
    mk({ id: 'm2', date: '2026-09-11', quantity: 10, entryPrice: 100, exitPrice: 98, pnl: -20, pnlPercent: -2, mistakes: ['FOMO'] }),
    mk({ id: 'm3', date: '2026-09-12', quantity: 10, entryPrice: 100, exitPrice: 101, pnl: 10, pnlPercent: 1, mistakes: ['FOMO'] }),
    mk({ id: 'k1', date: '2026-09-13' }),
    mk({ id: 'k2', date: '2026-09-14' }),
    mk({ id: 'k3', date: '2026-09-15' }),
  ]

  it('matches labels case-insensitively and reports sufficiency', () => {
    const r = mistakeLabelComparison(trades, 'fomo')
    assert.strictEqual(r.value.sufficient, true)
    assert.deepStrictEqual([r.value.tagged.count, r.value.tagged.total], [3, -70])
    assert.deepStrictEqual([r.value.untagged.count, r.value.untagged.total], [3, 300])
    assert.deepStrictEqual(r.value.tagged.tradeIds, ['m1', 'm2', 'm3'])
  })

  it('marks thin labels insufficient without hiding counts', () => {
    const r = mistakeLabelComparison(
      [...trades, mk({ id: 't1', date: '2026-09-16', mistakes: ['Overtrading'] })],
      'Overtrading'
    )
    assert.strictEqual(r.value.sufficient, false)
    assert.strictEqual(r.value.tagged.count, 1)
  })
})

describe('executionQuality (dimensions, never a combined score)', () => {
  // t1: plan yes, SL, fee 5, net 95, R 98/50=1.9. t2: plan no, FOMO, no SL/fee, -50.
  // t3: checks entry-setup yes + exit-plan no, SL, net +20, unrecorded plan.
  const trades = [
    mk({ id: 't1', date: '2026-09-10', fee: 5, pnl: 95, pnlPercent: 9.5, stopLoss: 95, planFollowed: 'yes' }),
    mk({ id: 't2', date: '2026-09-11', quantity: 10, entryPrice: 100, exitPrice: 95, pnl: -50, pnlPercent: -5, planFollowed: 'no', mistakes: ['FOMO'] }),
    mk({ id: 't3', date: '2026-09-12', quantity: 10, entryPrice: 100, exitPrice: 102, pnl: 20, pnlPercent: 2, stopLoss: 90, planChecks: { 'entry-setup': true, 'exit-plan': false } }),
  ]

  it('reports each dimension with visible formulas', () => {
    const q = executionQuality(trades).value
    assert.deepStrictEqual(q.plan, { yes: 1, no: 1, partial: 0, unrecorded: 1 })
    assert.strictEqual(q.mistakeTagged, 1)
    assert.ok(Math.abs(q.mistakeRate - 33.333) < 0.001)
    assert.strictEqual(q.withStop, 2)
    assert.ok(Math.abs(q.stopRate - 66.667) < 0.001)
    // t1 R 95/50 = 1.9; t3 R 20/100 = 0.2; t2 has no stop. Avg (1.9+0.2)/2.
    assert.strictEqual(q.rCount, 2)
    assert.ok(Math.abs((q.avgR as number) - 1.05) < 1e-9)
    assert.strictEqual(q.feeDrag.recorded, 5)
    assert.strictEqual(q.feeDrag.gross, 115) // 95 + 20
    assert.ok(Math.abs((q.feeDrag.pct as number) - 4.348) < 0.001)
    assert.strictEqual(q.feeMissing, 2)
    const entry = q.checks.find(c => c.id === 'entry-setup')
    assert.deepStrictEqual(entry, { id: 'entry-setup', label: 'Entry followed the intended setup', yes: 1, no: 0, unanswered: 2 })
    const exit = q.checks.find(c => c.id === 'exit-plan')
    assert.deepStrictEqual(exit, { id: 'exit-plan', label: 'Exit followed the intended plan', yes: 0, no: 1, unanswered: 2 })
    assert.strictEqual(q.checks.length, 5)
  })

  it('exposes no combined score field', () => {
    const q = executionQuality(trades).value
    assert.ok(!('score' in q) && !('grade' in q) && !('rating' in q))
  })

  it('is empty-safe with nulls, not NaN', () => {
    const q = executionQuality([]).value
    assert.strictEqual(q.avgR, null)
    assert.strictEqual(q.feeDrag.pct, null)
    assert.strictEqual(q.mistakeRate, 0)
    assert.ok(q.checks.every(c => c.unanswered === 0))
  })
})
