import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Trade } from '../../../data/trades'
import {
  avgWinLoss,
  breakdown,
  bucketWeekday,
  equityProgression,
  expectancy,
  feeReport,
  partitionTrades,
  plannedRiskOutcomes,
  plannedVsRealized,
  pnlSummary,
  profitFactor,
  realizedPnl,
  rMultiples,
  selectRealized,
  selectWithRisk,
  winLossRate,
} from '../metrics'

// Extreme TZ proves weekday bucketing is timezone-stable by construction.
process.env.TZ = 'Pacific/Kiritimati'

let seq = 0
const mkTrade = (over: Partial<Trade> & { id: string }): Trade => {
  seq += 1
  return {
    date: '2026-09-10',
    symbol: 'AAPL',
    side: 'buy',
    quantity: 10,
    entryPrice: 100,
    exitPrice: 110,
    // Stored figures always equal what pnlFor recomputes for these fixtures
    // ((110-100)*10 = 100), mirroring post-load store state.
    pnl: 100,
    pnlPercent: 10,
    strategy: 'Swing',
    notes: '',
    status: 'closed',
    tags: [],
    mistakes: [],
    ...over,
  }
}

describe('realizedPnl', () => {
  it('returns net P&L for closed trades, null for open ones', () => {
    assert.strictEqual(realizedPnl(mkTrade({ id: 'a' })), 100)
    assert.strictEqual(realizedPnl(mkTrade({ id: 'b', status: 'open', exitPrice: 0, pnl: 0 })), null)
  })

  it('treats closed-without-exit as $0 scratch (app convention, flagged by validation)', () => {
    assert.strictEqual(realizedPnl(mkTrade({ id: 'c', exitPrice: 0, pnl: 0 })), 0)
  })

  it('reads NaN exit on a closed trade through the open-path as $0 (validation flags invalid-exit separately)', () => {
    assert.strictEqual(realizedPnl(mkTrade({ id: 'd', exitPrice: NaN, pnl: NaN })), 0)
  })
})

describe('partitionTrades', () => {
  it('slices by portfolio with Default fallback and dedupes ids', () => {
    const a = mkTrade({ id: 'a', portfolio: 'Growth' })
    const b = mkTrade({ id: 'b' }) // no portfolio -> Default Portfolio
    const dup = mkTrade({ id: 'a', portfolio: 'Growth' })
    const part = partitionTrades([a, b, dup], { portfolio: 'Growth' })
    assert.deepStrictEqual(part.inScope.map(t => t.id), ['a'])
    assert.strictEqual(part.outOfScope.length, 2)
    const reasons = part.outOfScope.map(o => o.reasons)
    assert.ok(reasons.some(r => r.includes('outside-portfolio')))
    assert.ok(reasons.some(r => r.includes('duplicate-id')))
  })

  it('applies inclusive date bounds lexicographically', () => {
    const t = [
      mkTrade({ id: 'a', date: '2026-09-09' }),
      mkTrade({ id: 'b', date: '2026-09-10' }),
      mkTrade({ id: 'c', date: '2026-09-11' }),
    ]
    const part = partitionTrades(t, { from: '2026-09-10', to: '2026-09-10' })
    assert.deepStrictEqual(part.inScope.map(x => x.id), ['b'])
    assert.strictEqual(part.outOfScope.length, 2)
  })
})

describe('core money metrics (hand-computed fixture: +100, +100, -100, 0 scratch, 1 open)', () => {
  // grossProfit 200, grossLoss 100, total 100, count 4, average 25.
  const trades = [
    mkTrade({ id: 'w1', quantity: 10, entryPrice: 100, exitPrice: 110, pnl: 100, pnlPercent: 10 }),
    mkTrade({ id: 'w2', quantity: 5, entryPrice: 100, exitPrice: 120, pnl: 100, pnlPercent: 20 }),
    mkTrade({ id: 'l1', symbol: 'TSLA', side: 'sell', quantity: 10, entryPrice: 200, exitPrice: 210, pnl: -100, pnlPercent: -5 }),
    mkTrade({ id: 'b1', symbol: 'NVDA', quantity: 1, entryPrice: 500, exitPrice: 500, pnl: 0, pnlPercent: 0 }),
    mkTrade({ id: 'o1', symbol: 'MSFT', quantity: 2, entryPrice: 300, exitPrice: 0, pnl: 0, status: 'open' }),
  ]

  it('pnlSummary totals without double counting', () => {
    const r = pnlSummary(trades)
    assert.deepStrictEqual(r.value, { total: 100, average: 25, grossProfit: 200, grossLoss: 100, count: 4 })
    assert.deepStrictEqual(r.meta.tradeIds, ['w1', 'w2', 'l1', 'b1'])
    assert.strictEqual(r.meta.eligibleCount, 4)
    assert.strictEqual(r.meta.excludedCount, 1)
    assert.deepStrictEqual(r.meta.exclusions, { 'open-position': 1 })
    assert.deepStrictEqual(r.meta.dateRange, { from: '2026-09-10', to: '2026-09-10' })
    // 4 eligible -> insufficient basis, stated plainly.
    assert.strictEqual(r.meta.basis, 'insufficient')
    assert.ok(r.meta.basisReason.includes('too limited'))
  })

  it('winLossRate puts breakeven in the denominator only (2/4 = 50)', () => {
    const r = winLossRate(trades)
    assert.deepStrictEqual(r.value, { wins: 2, losses: 1, scratches: 1, total: 4, winRate: 50 })
  })

  it('profitFactor divides gross legs (200/100 = 2)', () => {
    assert.strictEqual(profitFactor(trades).value.factor, 2)
  })

  it('profitFactor is null — never Infinity — with no losing trades', () => {
    const r = profitFactor([mkTrade({ id: 'w' })])
    assert.deepStrictEqual(r.value, { grossProfit: 100, grossLoss: 0, factor: null })
  })

  it('avgWinLoss reports avgLoss as a positive magnitude', () => {
    assert.deepStrictEqual(avgWinLoss(trades).value, { avgWin: 100, avgLoss: 100, winCount: 2, lossCount: 1 })
  })

  it('expectancy follows the documented formula (0.5*100 - 0.25*100 = 25)', () => {
    assert.strictEqual(expectancy(trades).value.expectedValue, 25)
  })

  it('empty input yields zeros and nulls, never NaN', () => {
    assert.deepStrictEqual(pnlSummary([]).value, { total: 0, average: 0, grossProfit: 0, grossLoss: 0, count: 0 })
    assert.deepStrictEqual(winLossRate([]).value, { wins: 0, losses: 0, scratches: 0, total: 0, winRate: 0 })
    assert.strictEqual(profitFactor([]).value.factor, null)
    assert.strictEqual(rMultiples([]).value.averageR, null)
    const m = pnlSummary([]).meta
    assert.strictEqual(m.dateRange, null)
    assert.strictEqual(m.basis, 'insufficient')
  })

  it('basis thresholds: 5 preliminary, 20 descriptive', () => {
    const five = Array.from({ length: 5 }, (_, i) => mkTrade({ id: `p${i}` }))
    assert.strictEqual(pnlSummary(five).value.total, 500) // 5 x 100
    assert.strictEqual(pnlSummary(five).meta.basis, 'preliminary')
    const twenty = Array.from({ length: 20 }, (_, i) => mkTrade({ id: `q${i}` }))
    assert.strictEqual(pnlSummary(twenty).value.total, 2000) // 20 x 100
    assert.strictEqual(pnlSummary(twenty).meta.basis, 'descriptive')
  })
})

describe('risk metrics', () => {
  // AAPL buy 10 @100 -> 110, SL 95: price risk 5, currency risk 5*10 = 50,
  // net 100 -> R = 2. Planned riskReward 3.
  const r = mkTrade({ id: 'r1', stopLoss: 95, riskReward: 3 })

  it('selectWithRisk excludes missing/invalid stops without inferring', () => {
    const noSL = mkTrade({ id: 'n1' })
    const zeroSL = mkTrade({ id: 'n2', stopLoss: 0 })
    const sel = selectWithRisk([r, noSL, zeroSL])
    assert.deepStrictEqual(sel.eligible.map(t => t.id), ['r1'])
    assert.deepStrictEqual(sel.excluded.map(e => e.trade.id), ['n1', 'n2'])
    assert.ok(sel.excluded.every(e => e.reasons.includes('missing-risk')))
  })

  it('rMultiples averages realized R (single R=2 trade)', () => {
    const m = rMultiples([r])
    assert.strictEqual(m.value.count, 1)
    assert.strictEqual(m.value.averageR, 2)
    assert.strictEqual(m.value.cumulativeR, 2)
    assert.deepStrictEqual(m.value.pairs, [{ tradeId: 'r1', realized: 2 }])
  })

  it('plannedVsRealized pairs only complete records', () => {
    const noPlan = mkTrade({ id: 'r2', stopLoss: 95 }) // realized R=2, no plan
    const m = plannedVsRealized([r, noPlan])
    assert.strictEqual(m.value.count, 1)
    assert.deepStrictEqual(m.value.pairs, [{ tradeId: 'r1', planned: 3, realized: 2 }])
    assert.strictEqual(m.value.plannedAvg, 3)
    assert.strictEqual(m.value.realizedAvg, 2)
  })

  it('plannedRiskOutcomes totals currency risk vs realized', () => {
    const m = plannedRiskOutcomes([r])
    assert.deepStrictEqual(m.value.pairs, [{ tradeId: 'r1', plannedRisk: 50, realized: 100 }])
    assert.strictEqual(m.value.totalPlannedRisk, 50)
    assert.strictEqual(m.value.totalRealized, 100)
  })
})

describe('instruments and currencies (catalog math, hand-computed)', () => {
  it('EURUSD lot math: 0.01 move x 100000 = $1000', () => {
    const t = mkTrade({ id: 'fx', symbol: 'EURUSD', quantity: 1, entryPrice: 1.1, exitPrice: 1.11, pnl: 1000, pnlPercent: 0.91 })
    assert.strictEqual(realizedPnl(t), 1000)
    assert.strictEqual(pnlSummary([t]).value.total, 1000)
  })

  it('USDJPY converts quote via reference rate: 100000 JPY x 0.0067 = $670', () => {
    const t = mkTrade({ id: 'jy', symbol: 'USDJPY', quantity: 1, entryPrice: 150, exitPrice: 151, pnl: 670, pnlPercent: 0.67 })
    assert.strictEqual(realizedPnl(t), 670)
  })

  it('NQ futures point math: 100pt x $20 x 2 contracts = $4000', () => {
    const t = mkTrade({ id: 'nq', symbol: 'NQ', quantity: 2, entryPrice: 18000, exitPrice: 18100, pnl: 4000, pnlPercent: 0.56 })
    assert.strictEqual(realizedPnl(t), 4000)
  })

  it('unsupported synthetic keeps its stored figure', () => {
    const t = mkTrade({ id: 'v', symbol: 'V10', quantity: 1, entryPrice: 100, exitPrice: 90, pnl: -25, pnlPercent: -10 })
    assert.strictEqual(realizedPnl(t), -25)
    assert.strictEqual(pnlSummary([t]).value.total, -25)
  })
})

describe('equity progression', () => {
  it('compounds per-day sums in date order with peak-relative drawdown', () => {
    // Day 1 +100 (peak 100), day 2 -150 (trough -50: decline of 150),
    // day 3 +30 (cum -20, still below peak -> drawdown stays -150).
    const trades = [
      mkTrade({ id: 'e1', date: '2026-09-10', pnl: 100, exitPrice: 110, quantity: 10, entryPrice: 100 }),
      mkTrade({ id: 'e2', date: '2026-09-11', symbol: 'TSLA', side: 'sell', quantity: 15, entryPrice: 200, exitPrice: 210, pnl: -150, pnlPercent: -5 }),
      mkTrade({ id: 'e3', date: '2026-09-12', symbol: 'NVDA', quantity: 3, entryPrice: 500, exitPrice: 510, pnl: 30, pnlPercent: 2 }),
    ]
    const m = equityProgression(trades)
    assert.deepStrictEqual(m.value.points, [
      { date: '2026-09-10', cumulative: 100 },
      { date: '2026-09-11', cumulative: -50 },
      { date: '2026-09-12', cumulative: -20 },
    ])
    assert.strictEqual(m.value.maxDrawdown, -150)
    assert.strictEqual(m.value.maxDrawdownPct, -150) // -150/100 peak
    assert.deepStrictEqual(m.meta.dateRange, { from: '2026-09-10', to: '2026-09-12' })
  })

  it('drawdown percent stays 0 when the peak never exceeds 0', () => {
    const m = equityProgression([mkTrade({ id: 'z', symbol: 'TSLA', side: 'sell', quantity: 10, entryPrice: 200, exitPrice: 210, pnl: -100, pnlPercent: -5 })])
    assert.strictEqual(m.value.maxDrawdown, -100)
    assert.strictEqual(m.value.maxDrawdownPct, 0)
  })
})

describe('feeReport (missing fees disclosed, never silently zero)', () => {
  it('splits recorded vs missing with ids', () => {
    // f1 net of fee: (110-100)*10 - 5 = 95.
    const f1 = mkTrade({ id: 'f1', fee: 5, pnl: 95, pnlPercent: 9.5 })
    const f2 = mkTrade({ id: 'f2' })
    const r = feeReport([f1, f2])
    assert.strictEqual(r.value.recordedTotal, 5)
    assert.strictEqual(r.value.withFeeCount, 1)
    assert.strictEqual(r.value.missingCount, 1)
    assert.deepStrictEqual(r.value.missingIds, ['f2'])
    assert.strictEqual(r.value.truncated, false)
    assert.ok(r.value.assumption.includes('not assumed'))
    // Net P&L reflects the recorded fee only.
    assert.strictEqual(pnlSummary([f1, f2]).value.total, 195) // 95 + 100
  })
})

describe('breakdown', () => {
  const trades = [
    mkTrade({ id: 's1', symbol: 'AAPL', strategy: 'Swing', side: 'buy', timeframe: 'H1' }),
    mkTrade({ id: 's2', symbol: 'AAPL', strategy: 'Swing', side: 'buy', timeframe: 'H1', quantity: 5, entryPrice: 100, exitPrice: 90, pnl: -50, pnlPercent: -10 }),
    mkTrade({ id: 's3', symbol: 'TSLA', strategy: 'Scalp', side: 'sell', quantity: 10, entryPrice: 200, exitPrice: 190, pnl: 100, pnlPercent: 5 }),
  ]
  // AAPL: +100, -50 -> total 50, avg 25, winRate 50. TSLA: +100.

  it('groups by symbol sorted by total descending with member ids', () => {
    const g = breakdown(trades, 'symbol').value.groups
    assert.strictEqual(g.length, 2)
    assert.strictEqual(g[0].key, 'TSLA')
    assert.strictEqual(g[0].total, 100)
    assert.deepStrictEqual(g[1], {
      key: 'AAPL', scoped: 2, eligible: 2, wins: 1, losses: 1, scratches: 0,
      total: 50, average: 25, winRate: 50, tradeIds: ['s1', 's2'],
    })
  })

  it('buckets missing dimensions as (unspecified)', () => {
    const g = breakdown(trades, 'biasSituation').value.groups
    assert.strictEqual(g.length, 1)
    assert.strictEqual(g[0].key, '(unspecified)')
    assert.strictEqual(g[0].eligible, 3)
  })

  it('slices by portfolio without mixing accounts', () => {
    const a = mkTrade({ id: 'pa', portfolio: 'Alpha' })
    const b = mkTrade({ id: 'pb', portfolio: 'Beta' })
    assert.strictEqual(pnlSummary([a, b], { portfolio: 'Alpha' }).value.total, 100)
    assert.deepStrictEqual(pnlSummary([a, b], { portfolio: 'Alpha' }).meta.exclusions, { 'outside-portfolio': 1 })
    const g = breakdown([a, b], 'portfolio').value.groups
    assert.deepStrictEqual(g.map(x => x.key).sort(), ['Alpha', 'Beta'])
  })

  it('weekday bucketing is timezone-stable (2026-09-10 is a Thursday)', () => {
    assert.strictEqual(bucketWeekday('2026-09-10'), 'Thu')
    assert.strictEqual(bucketWeekday('not-a-date'), 'Unknown')
    const g = breakdown([mkTrade({ id: 'w', date: '2026-09-10' })], 'weekday').value.groups
    assert.strictEqual(g[0].key, 'Thu')
  })

  it('legacy records with no optional fields stay eligible', () => {
    const legacy: Trade = {
      id: 'leg', date: '2024-01-15', symbol: 'AAPL', side: 'buy', quantity: 100,
      entryPrice: 185.5, exitPrice: 192.3, pnl: 680, pnlPercent: 3.67,
      strategy: 'Momentum', notes: '', status: 'closed', tags: [], mistakes: [],
    }
    // (192.3-185.5)*100 = 680 — stored equals recomputed.
    assert.strictEqual(pnlSummary([legacy]).value.total, 680)
    const g = breakdown([legacy], 'timeframe').value.groups
    assert.strictEqual(g[0].key, '(unspecified)')
  })
})

describe('collapsed partial fills count once (fills are not modeled)', () => {
  it('an averaged record contributes one trade id', () => {
    // Two fills @100x10 and @110x5 collapsed by the edit flow to qty 15 @103.33.
    const collapsed = mkTrade({ id: 'm1', quantity: 15, entryPrice: 103.33, exitPrice: 110, pnl: 100.05, pnlPercent: 6.45 })
    // (110-103.33)*15 = 100.05 — matches stored.
    assert.strictEqual(realizedPnl(collapsed), 100.05)
    const r = pnlSummary([collapsed])
    assert.strictEqual(r.value.count, 1)
    assert.deepStrictEqual(r.meta.tradeIds, ['m1'])
  })
})
