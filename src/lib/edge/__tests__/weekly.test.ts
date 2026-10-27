import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Trade } from '../../../data/trades'
import type { Experiment } from '../../../data/experiments'
import {
  generateWeeklyReview,
  mondayOf,
  priorityFor,
  weekRange,
} from '../weekly'

const mk = (over: Partial<Trade> & { id: string }): Trade => ({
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
  date: '2026-09-08',
  ...over,
})

const exp = (over: Partial<Experiment> = {}): Experiment => ({
  id: 'e1',
  name: 'Follow the plan',
  description: '',
  hypothesis: 'H',
  behaviorChange: 'B',
  adherenceSignal: { kind: 'plan-yes' },
  baselineFrom: '2026-08-01',
  baselineTo: '2026-08-31',
  baseline: {
    eligible: 0, total: 0, average: 0, winRate: 0, wins: 0, losses: 0,
    avgR: null, rCount: 0, maxDrawdown: 0, maxDrawdownPct: 0,
    grossProfit: 0, grossLoss: 0, feeTotal: 0, mistakeCount: 0, adherence: null,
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
  history: [],
  ...over,
})

describe('mondayOf + weekRange (timezone-stable, DST-safe)', () => {
  it('maps any day to its Monday', () => {
    // 2026-09-10 is a Thursday; Monday is 2026-09-07.
    assert.strictEqual(mondayOf('2026-09-10'), '2026-09-07')
    assert.strictEqual(mondayOf('2026-09-07'), '2026-09-07')
    assert.strictEqual(mondayOf('2026-09-13'), '2026-09-07')
    assert.strictEqual(mondayOf('not-a-date'), '')
  })

  it('spans Monday..Sunday', () => {
    assert.deepStrictEqual(weekRange('2026-09-07'), { from: '2026-09-07', to: '2026-09-13' })
  })
})

describe('generateWeeklyReview', () => {
  // Week of Mon 2026-09-07: t1 +100 (fee 5, SL 95), t2 +50, t3 -30 (FOMO x2? one),
  // prior-week trade excluded, next-week excluded, open excluded from realized.
  const trades = [
    mk({ id: 't1', date: '2026-09-08', fee: 5, pnl: 95, pnlPercent: 9.5, stopLoss: 95, planFollowed: 'yes' }),
    mk({ id: 't2', date: '2026-09-09', quantity: 5, entryPrice: 100, exitPrice: 110, pnl: 50, pnlPercent: 10, planFollowed: 'yes' }),
    mk({ id: 't3', date: '2026-09-10', quantity: 10, entryPrice: 100, exitPrice: 97, pnl: -30, pnlPercent: -3, mistakes: ['FOMO', 'Late entry'] }),
    mk({ id: 'old', date: '2026-08-20' }),
    mk({ id: 'next', date: '2026-09-14' }),
    mk({ id: 'op', date: '2026-09-09', quantity: 1, entryPrice: 88, exitPrice: 0, pnl: 0, pnlPercent: 0, status: 'open' }),
  ]

  it('summarizes exactly the week window', () => {
    const r = generateWeeklyReview({ trades, experiments: [], weekStart: '2026-09-07' })
    assert.deepStrictEqual([r.weekStart, r.weekEnd], ['2026-09-07', '2026-09-13'])
    assert.deepStrictEqual(r.tradeIds, ['t1', 't2', 't3'])
    assert.strictEqual(r.count, 3)
    assert.strictEqual(r.net, 115) // 95+50-30
    assert.strictEqual(r.winRate, (2 / 3) * 100)
    assert.strictEqual(r.profitFactor, 145 / 30) // gross 145, loss 30
    assert.strictEqual(r.feeTotal, 5)
    assert.strictEqual(r.feeMissing, 2)
    assert.deepStrictEqual(r.mistakeCounts, [
      { label: 'FOMO', count: 1 },
      { label: 'Late entry', count: 1 },
    ])
    assert.deepStrictEqual(r.adherence, { adherent: 2, evaluated: 2, unknown: 1, rate: 100 })
    // t3 has no plan answer -> unknown; t1/t2 yes.
  })

  it('counts journal linkage without mining content', () => {
    const r = generateWeeklyReview({
      trades, experiments: [],
      weekStart: '2026-09-07',
      journalEntries: [
        { id: 'j1', tradeId: 't1' },
        { id: 'j2', tradeId: 'old' },
        { id: 'j3' },
      ],
    })
    assert.strictEqual(r.journalLinked, 1)
    assert.strictEqual(r.journalTotal, 3)
  })

  it('picks best/worst strategies with at least 2 and carries experiments', () => {
    const r = generateWeeklyReview({
      trades: [
        ...trades,
        mk({ id: 's1', date: '2026-09-08', strategy: 'Scalp', symbol: 'TSLA', side: 'sell', quantity: 10, entryPrice: 200, exitPrice: 205, pnl: -50, pnlPercent: -2.5 }),
        mk({ id: 's2', date: '2026-09-09', strategy: 'Scalp', symbol: 'TSLA', side: 'sell', quantity: 10, entryPrice: 200, exitPrice: 205, pnl: -50, pnlPercent: -2.5 }),
      ],
      experiments: [exp()],
      weekStart: '2026-09-07',
    })
    assert.deepStrictEqual(r.bestStrategy, { key: 'Swing', total: 115, count: 3 })
    assert.deepStrictEqual(r.worstStrategy, { key: 'Scalp', total: -100, count: 2 })
    assert.strictEqual(r.experimentStates.length, 1)
    assert.strictEqual(r.experimentStates[0].id, 'e1')
  })

  it('is empty-safe', () => {
    const r = generateWeeklyReview({ trades: [], experiments: [], weekStart: '2026-09-07' })
    assert.strictEqual(r.count, 0)
    assert.strictEqual(r.net, 0)
    assert.strictEqual(r.profitFactor, null)
    assert.strictEqual(r.avgR, null)
    assert.deepStrictEqual(r.mistakeCounts, [])
    assert.strictEqual(r.bestStrategy, null)
  })
})

describe('priorityFor (fixed rule order, no profit promises)', () => {
  const base = {
    withStop: 5, closed: 5, feeTotal: 0, grossProfit: 100,
    experimentStates: [], eligibleCount: 3,
  }
  it('prefers repeated mistakes, then stops, then fees, then experiments', () => {
    assert.strictEqual(
      priorityFor({ ...base, mistakeCounts: [{ label: 'FOMO', count: 3 }] }).title,
      'Review trades tagged FOMO'
    )
    assert.strictEqual(
      priorityFor({ ...base, mistakeCounts: [{ label: 'FOMO', count: 1 }], withStop: 1, closed: 4 }).title,
      'Record stop losses on every trade'
    )
    assert.strictEqual(
      priorityFor({ ...base, mistakeCounts: [], feeTotal: 8, grossProfit: 100 }).title,
      'Review commission drag'
    )
    const p = priorityFor({
      ...base, mistakeCounts: [],
      experimentStates: [{ status: 'active', eligible: 2 } as never],
    })
    assert.ok(p.title.includes('Log trades for'))
    assert.strictEqual(
      priorityFor({ ...base, mistakeCounts: [] }).title,
      'Keep logging with behavior context'
    )
    assert.strictEqual(
      priorityFor({ ...base, mistakeCounts: [], eligibleCount: 0 }).title,
      'Log closed trades to start the loop'
    )
  })

  it('never promises outcomes', () => {
    const ps = [
      priorityFor({ ...base, mistakeCounts: [{ label: 'X', count: 9 }] }),
      priorityFor({ ...base, mistakeCounts: [], withStop: 0, closed: 5 }),
    ]
    for (const p of ps) {
      assert.ok(!/profit|win|guarantee|will improve/i.test(`${p.title} ${p.reason}`))
    }
  })
})
