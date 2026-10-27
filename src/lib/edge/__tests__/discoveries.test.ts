import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Trade } from '../../../data/trades'
import { FEE_OPPORTUNITY_PCT, MIN_GROUP, generateDiscoveries } from '../discoveries'

const mk = (over: Partial<Trade> & { id: string }): Trade => ({
  date: '2026-09-10',
  symbol: 'AAPL',
  side: 'buy',
  quantity: 10,
  entryPrice: 100,
  exitPrice: 110,
  pnl: 100, // (110-100)*10 — stored equals recomputed throughout
  pnlPercent: 10,
  strategy: 'Swing',
  notes: '',
  status: 'closed',
  tags: [],
  mistakes: [],
  ...over,
})

// Base set: Swing +90 (100+50-60) vs Scalp -10 (40-30-20); longs vs shorts identical.
const base: Trade[] = [
  mk({ id: 's1', date: '2026-09-10', quantity: 10, entryPrice: 100, exitPrice: 110, pnl: 100, pnlPercent: 10, stopLoss: 95, riskReward: 3 }),
  mk({ id: 's2', date: '2026-09-11', quantity: 5, entryPrice: 100, exitPrice: 110, pnl: 50, pnlPercent: 10, stopLoss: 95 }),
  mk({ id: 's3', date: '2026-09-12', quantity: 10, entryPrice: 100, exitPrice: 94, pnl: -60, pnlPercent: -6 }),
  mk({ id: 'c1', date: '2026-09-13', symbol: 'TSLA', side: 'sell', strategy: 'Scalp', quantity: 10, entryPrice: 200, exitPrice: 196, pnl: 40, pnlPercent: 2, stopLoss: 210 }),
  mk({ id: 'c2', date: '2026-09-14', symbol: 'TSLA', side: 'sell', strategy: 'Scalp', quantity: 10, entryPrice: 200, exitPrice: 203, pnl: -30, pnlPercent: -1.5, stopLoss: 205 }),
  mk({ id: 'c3', date: '2026-09-15', symbol: 'TSLA', side: 'sell', strategy: 'Scalp', quantity: 10, entryPrice: 200, exitPrice: 202, pnl: -20, pnlPercent: -1 }),
]

const byId = (id: string) => {
  const r = generateDiscoveries({ trades: base }).discoveries.find(d => d.id === id)
  if (!r) throw new Error(`missing ${id}`)
  return r
}

describe('strategy and instrument comparisons', () => {
  it('states the computed spread in the specified voice', () => {
    const d = byId('strategy-pnl')
    assert.strictEqual(d.label, 'observation')
    assert.strictEqual(
      d.headline,
      'Your Swing trades total +$90.00 vs $-10.00 for Scalp from 2026-09-10 to 2026-09-15.'
    )
    assert.deepStrictEqual(d.comparison, {
      aLabel: 'Swing (3)', aValue: 90,
      bLabel: 'Scalp (3)', bValue: -10,
      unit: '$',
    })
    assert.ok(d.explanation.includes('past association only'))
    assert.strictEqual(d.metric, 'Total net P&L by strategy')
  })

  it('mirrors the same arithmetic per instrument', () => {
    const d = byId('instrument-pnl')
    assert.strictEqual(d.label, 'observation')
    assert.strictEqual(
      d.headline,
      'Your AAPL trades total +$90.00 vs $-10.00 for TSLA from 2026-09-10 to 2026-09-15.'
    )
  })
})

describe('direction comparison', () => {
  it('compares longs vs shorts with samples', () => {
    const d = byId('direction')
    assert.strictEqual(d.label, 'observation')
    assert.strictEqual(
      d.headline,
      'Your longs total +$90.00 across 3 trades vs $-10.00 across 3 shorts from 2026-09-10 to 2026-09-15.'
    )
    assert.ok(d.explanation.includes('market regime') || d.explanation.includes('markets traded'))
  })

  it('is insufficient with only one side present', () => {
    const d = generateDiscoveries({ trades: base.filter(t => t.side === 'buy') }).discoveries.find(x => x.id === 'direction')
    assert.strictEqual(d?.label, 'insufficient')
    assert.ok((d?.explanation ?? '').includes('shorts'))
  })
})

describe('setup R comparison', () => {
  it('compares average realized R where stops exist (Swing +2.00R vs Scalp -0.10R)', () => {
    // s1: risk |100-95|*10=50, net 100 -> R 2. s2: 5*5=25, net 50 -> R 2.
    // c1: |200-210|*10=100, net 40 -> R 0.4. c2: 5*10=50, net -30 -> R -0.6.
    const d = byId('setup-r')
    assert.strictEqual(d.label, 'observation')
    assert.strictEqual(d.headline, 'Your average R-multiple is +2.00R for Swing vs -0.10R for Scalp.')
    assert.deepStrictEqual(d.comparison, {
      aLabel: 'Swing (2)', aValue: 2,
      bLabel: 'Scalp (2)', bValue: -0.1,
      unit: 'R',
    })
  })

  it('asks for stop losses when risk data is missing', () => {
    const d = generateDiscoveries({ trades: base.map(t => ({ ...t, stopLoss: undefined })) })
      .discoveries.find(x => x.id === 'setup-r')
    assert.strictEqual(d?.label, 'insufficient')
    assert.ok((d?.explanation ?? '').includes('stop loss'))
  })
})

describe('fees', () => {
  it('flags fee drag as an opportunity at/above threshold (15/285 = 5.3%)', () => {
    // A: (110-100)*10-5 = 95. B: (120-100)*10-10 = 190. Gross 285, fees 15.
    const trades = [
      mk({ id: 'a', date: '2026-09-10', fee: 5, pnl: 95, pnlPercent: 9.5 }),
      mk({ id: 'b', date: '2026-09-11', entryPrice: 100, exitPrice: 120, pnl: 190, pnlPercent: 20, fee: 10 }),
    ]
    const d = generateDiscoveries({ trades }).discoveries.find(x => x.id === 'fees')
    assert.strictEqual(d?.label, 'opportunity')
    assert.strictEqual(d?.headline, 'Fees absorbed 5.3% of gross profit (+$15.00 recorded).')
    assert.ok((d?.explanation ?? '').includes('controllable'))
  })

  it('stays silent-confident with no recorded fees', () => {
    const d = byId('fees')
    assert.strictEqual(d.label, 'insufficient')
    assert.ok(d.explanation.includes('No commissions are recorded'))
  })

  it(`threshold constant is ${FEE_OPPORTUNITY_PCT}%`, () => {
    assert.strictEqual(FEE_OPPORTUNITY_PCT, 2)
  })
})

describe('mistakes', () => {
  const tagged: Trade[] = [
    mk({ id: 'm1', date: '2026-09-10', quantity: 10, entryPrice: 100, exitPrice: 94, pnl: -60, pnlPercent: -6, mistakes: ['Late entry'] }),
    mk({ id: 'm2', date: '2026-09-11', quantity: 10, entryPrice: 100, exitPrice: 98, pnl: -20, pnlPercent: -2, mistakes: ['Chased'] }),
    mk({ id: 'm3', date: '2026-09-12', quantity: 10, entryPrice: 100, exitPrice: 101, pnl: 10, pnlPercent: 1, mistakes: ['Early exit'] }),
    mk({ id: 'k1', date: '2026-09-13', quantity: 10, entryPrice: 100, exitPrice: 105, pnl: 50, pnlPercent: 5 }),
    mk({ id: 'k2', date: '2026-09-14', quantity: 10, entryPrice: 100, exitPrice: 104, pnl: 40, pnlPercent: 4 }),
    mk({ id: 'k3', date: '2026-09-15', quantity: 10, entryPrice: 100, exitPrice: 103, pnl: 30, pnlPercent: 3 }),
  ]
  // Tagged total -70 vs untagged +120.

  it('frames worse tagged performance as an opportunity without causal claims', () => {
    const d = generateDiscoveries({ trades: tagged }).discoveries.find(x => x.id === 'mistakes')
    assert.strictEqual(d?.label, 'opportunity')
    assert.strictEqual(
      d?.headline,
      'Trades tagged with mistakes total $-70.00 vs +$120.00 untagged from 2026-09-10 to 2026-09-15.'
    )
    assert.ok(!(d?.explanation ?? '').match(/causes|will improve|guarantee|reliable edge|proven edge|trading edge/i))
    assert.ok((d?.limitations ?? []).some(l => l.includes('self-reported')))
  })

  it('is insufficient without tagged trades', () => {
    assert.strictEqual(byId('mistakes').label, 'insufficient')
  })
})

describe('time patterns', () => {
  it('compares months with enough history (Sep +150 vs Oct -30)', () => {
    const trades = [
      mk({ id: 'p1', date: '2026-09-10' }),
      mk({ id: 'p2', date: '2026-09-11', quantity: 5, entryPrice: 100, exitPrice: 110, pnl: 50, pnlPercent: 10 }),
      mk({ id: 'o1', date: '2026-10-01', quantity: 10, entryPrice: 100, exitPrice: 98, pnl: -20, pnlPercent: -2 }),
      mk({ id: 'o2', date: '2026-10-02', quantity: 10, entryPrice: 100, exitPrice: 99, pnl: -10, pnlPercent: -1 }),
    ]
    const d = generateDiscoveries({ trades }).discoveries.find(x => x.id === 'monthly-trend')
    assert.strictEqual(d?.label, 'observation')
    assert.strictEqual(d?.headline, '2026-09 is your strongest month at +$150.00 vs $-30.00 in 2026-10.')
  })

  it('calls single weekdays insufficient rather than claiming', () => {
    // Base dates are six distinct weekdays with one trade each.
    assert.strictEqual(byId('weekday').label, 'insufficient')
    assert.strictEqual(byId('monthly-trend').label, 'insufficient')
  })
})

describe('behavior discoveries', () => {
  // Plan: yes 3 x +100 = 300 vs no 3 x -50 = -150 (partial +20, unrecorded +200).
  const planTrades: Trade[] = [
    mk({ id: 'y1', date: '2026-09-10', planFollowed: 'yes' }),
    mk({ id: 'y2', date: '2026-09-11', planFollowed: 'yes' }),
    mk({ id: 'y3', date: '2026-09-12', planFollowed: 'yes' }),
    mk({ id: 'n1', date: '2026-09-13', quantity: 10, entryPrice: 100, exitPrice: 95, pnl: -50, pnlPercent: -5, planFollowed: 'no' }),
    mk({ id: 'n2', date: '2026-09-14', quantity: 10, entryPrice: 100, exitPrice: 95, pnl: -50, pnlPercent: -5, planFollowed: 'no' }),
    mk({ id: 'n3', date: '2026-09-15', quantity: 10, entryPrice: 100, exitPrice: 95, pnl: -50, pnlPercent: -5, planFollowed: 'no' }),
    mk({ id: 'p1', date: '2026-09-16', quantity: 10, entryPrice: 100, exitPrice: 102, pnl: 20, pnlPercent: 2, planFollowed: 'partial' }),
    mk({ id: 'u1', date: '2026-09-17' }),
  ]

  it('compares plan answers without causal language', () => {
    const d = generateDiscoveries({ trades: planTrades }).discoveries.find(x => x.id === 'plan-adherence')
    assert.strictEqual(d?.label, 'observation')
    assert.strictEqual(
      d?.headline,
      'Trades where you followed the plan total +$300.00 vs $-150.00 where you did not follow the plan from 2026-09-10 to 2026-09-15.'
    )
    assert.deepStrictEqual(d?.comparison, {
      aLabel: 'yes (3)', aValue: 300,
      bLabel: 'no (3)', bValue: -150,
      unit: '$',
    })
    assert.ok((d?.explanation ?? '').includes('association'))
  })

  it('asks for answers when adherence is unrecorded', () => {
    const d = generateDiscoveries({ trades: base.slice(0, 3) }).discoveries.find(x => x.id === 'plan-adherence')
    assert.strictEqual(d?.label, 'insufficient')
    assert.ok((d?.explanation ?? '').includes('yes / no / partially'))
  })

  it('compares moods as context, never diagnosis', () => {
    const trades: Trade[] = [
      mk({ id: 'c1', date: '2026-09-10', mood: 'Calm' }),
      mk({ id: 'c2', date: '2026-09-11', mood: 'Calm' }),
      mk({ id: 'c3', date: '2026-09-12', mood: 'Calm' }),
      mk({ id: 'a1', date: '2026-09-13', quantity: 10, entryPrice: 100, exitPrice: 98, pnl: -20, pnlPercent: -2, mood: 'Anxious' }),
      mk({ id: 'a2', date: '2026-09-14', quantity: 10, entryPrice: 100, exitPrice: 98, pnl: -20, pnlPercent: -2, mood: 'Anxious' }),
      mk({ id: 'a3', date: '2026-09-15', quantity: 10, entryPrice: 100, exitPrice: 98, pnl: -20, pnlPercent: -2, mood: 'Anxious' }),
    ]
    const d = generateDiscoveries({ trades }).discoveries.find(x => x.id === 'mood-outcomes')
    assert.strictEqual(d?.label, 'observation')
    assert.strictEqual(d?.headline, 'Your Calm trades average +$100.00 vs $-20.00 for Anxious.')
    // Affirmative diagnoses/prescriptions are banned; explicit disavowals
    // ("never diagnoses anything") are required copy and must not trip this.
    assert.ok(!(d?.explanation ?? '').match(/diagnos(is|ed|tic)|disorder|\byou (are|have) (a|an)\b|will (improve|profit|win)|guarantee/i))
  })

  it('picks the worst sufficiently-tagged mistake label as an opportunity', () => {
    // FOMO trio totals -70 vs untagged +120 (same set as the mistakes test).
    const tagged: Trade[] = [
      mk({ id: 'm1', date: '2026-09-10', quantity: 10, entryPrice: 100, exitPrice: 94, pnl: -60, pnlPercent: -6, mistakes: ['FOMO'] }),
      mk({ id: 'm2', date: '2026-09-11', quantity: 10, entryPrice: 100, exitPrice: 98, pnl: -20, pnlPercent: -2, mistakes: ['FOMO'] }),
      mk({ id: 'm3', date: '2026-09-12', quantity: 10, entryPrice: 100, exitPrice: 101, pnl: 10, pnlPercent: 1, mistakes: ['FOMO'] }),
      mk({ id: 'k1', date: '2026-09-13', quantity: 10, entryPrice: 100, exitPrice: 105, pnl: 50, pnlPercent: 5 }),
      mk({ id: 'k2', date: '2026-09-14', quantity: 10, entryPrice: 100, exitPrice: 104, pnl: 40, pnlPercent: 4 }),
      mk({ id: 'k3', date: '2026-09-15', quantity: 10, entryPrice: 100, exitPrice: 103, pnl: 30, pnlPercent: 3 }),
    ]
    const d = generateDiscoveries({ trades: tagged }).discoveries.find(x => x.id === 'mistake-focus')
    assert.strictEqual(d?.label, 'opportunity')
    assert.strictEqual(
      d?.headline,
      'Trades tagged FOMO total $-70.00 vs +$120.00 untagged from 2026-09-10 to 2026-09-15.'
    )
    assert.deepStrictEqual(d?.comparison, {
      aLabel: 'Untagged (3)', aValue: 120,
      bLabel: 'FOMO (3)', bValue: -70,
      unit: '$',
    })
  })

  it('stays quiet on thin mistake labels', () => {
    const d = generateDiscoveries({ trades: base }).discoveries.find(x => x.id === 'mistake-focus')
    assert.strictEqual(d?.label, 'insufficient')
  })
})

describe('evidence integrity', () => {  it('claims list exactly their supporting records; insufficient cards list none', () => {
    const { discoveries } = generateDiscoveries({ trades: base })
    const ids = new Set(base.map(t => t.id))
    for (const d of discoveries) {
      if (d.label === 'insufficient') {
        assert.deepStrictEqual(d.tradeIds, [], d.id)
      } else {
        assert.strictEqual(d.tradeIds.length, d.sampleSize, d.id)
        assert.ok(d.tradeIds.every(id => ids.has(id)), d.id)
      }
      if (d.comparison) assert.ok(['$', '%', 'R'].includes(d.comparison.unit), d.id)
    }
  })

  it(`comparison claims need ${MIN_GROUP} per side; thin data stays quiet`, () => {
    const { discoveries } = generateDiscoveries({ trades: base.slice(0, 2) })
    assert.strictEqual(discoveries.length, 11)
    assert.ok(discoveries.every(d => d.label === 'insufficient'))
    const s = discoveries.find(d => d.id === 'strategy-pnl')
    assert.ok((s?.explanation ?? '').includes(String(MIN_GROUP)))
  })

  it('empty input yields guidance shapes, never claims', () => {
    const r = generateDiscoveries({ trades: [] })
    assert.strictEqual(r.discoveries.length, 11)
    assert.ok(r.discoveries.every(d => d.label === 'insufficient'))
    assert.strictEqual(r.eligibleCount, 0)
    assert.strictEqual(r.dateRange, null)
    assert.deepStrictEqual(r.coverage, {
      total: 0, closed: 0, open: 0, withStop: 0, withFee: 0,
      withStrategy: 0, withRiskReward: 0, withMistakes: 0,
    })
  })

  it('reports coverage counts for the guidance panel', () => {
    const r = generateDiscoveries({ trades: base })
    assert.deepStrictEqual(r.coverage, {
      total: 6, closed: 6, open: 0, withStop: 4, withFee: 0,
      withStrategy: 6, withRiskReward: 1, withMistakes: 0,
    })
    assert.strictEqual(r.eligibleCount, 6)
    assert.deepStrictEqual(r.dateRange, { from: '2026-09-10', to: '2026-09-15' })
  })
})
