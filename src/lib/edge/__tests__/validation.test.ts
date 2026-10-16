import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Trade } from '../../../data/trades'
import { excludeErrored, findPotentialDuplicates, validateDataset, validateTrade } from '../validation'

const clean = (over: Partial<Trade> = {}): Trade => ({
  id: 'v1',
  date: '2026-09-10',
  symbol: 'AAPL',
  side: 'buy',
  quantity: 10,
  entryPrice: 100,
  exitPrice: 110,
  pnl: 100, // (110-100)*10 — matches recomputation
  pnlPercent: 10,
  strategy: 'Swing',
  notes: '',
  status: 'closed',
  tags: ['tech'],
  mistakes: [],
  portfolio: 'Growth',
  fee: 2,
  stopLoss: 95,
  ...over,
})

const types = (issues: { type: string }[]): string[] => issues.map(i => i.type)

describe('validateTrade', () => {
  it('returns no issues for a complete valid record', () => {
    assert.deepStrictEqual(validateTrade(clean(), { portfolioNames: ['Growth'] }), [])
  })

  it('flags missing required values as errors', () => {
    assert.ok(types(validateTrade(clean({ id: '' }))).includes('missing-id'))
    assert.ok(types(validateTrade(clean({ date: '2026-13-40' }))).includes('invalid-date'))
    assert.ok(types(validateTrade(clean({ symbol: '  ' }))).includes('missing-symbol'))
    const side = validateTrade(clean({ side: 'hold' as unknown as 'buy' }))
    assert.ok(types(side).includes('invalid-side'))
    assert.ok(types(validateTrade(clean({ strategy: '' }))).includes('missing-strategy'))
    for (const issues of [
      validateTrade(clean({ id: '' })),
      validateTrade(clean({ date: 'bad' })),
      validateTrade(clean({ symbol: '' })),
    ]) {
      assert.strictEqual(issues[0].severity, 'error')
      assert.ok(issues[0].resolution.length > 0)
    }
  })

  it('flags invalid numerics as errors', () => {
    assert.ok(types(validateTrade(clean({ quantity: 0 }))).includes('invalid-quantity'))
    assert.ok(types(validateTrade(clean({ quantity: NaN }))).includes('invalid-quantity'))
    assert.ok(types(validateTrade(clean({ entryPrice: -5 }))).includes('invalid-entry'))
    assert.ok(types(validateTrade(clean({ exitPrice: -1 }))).includes('invalid-exit'))
    assert.ok(types(validateTrade(clean({ fee: -2 }))).includes('invalid-fee'))
    // NaN exit reads through the open-path ($0): invalid + exit-missing, computable.
    const nanExit = types(validateTrade(clean({ exitPrice: NaN, pnl: 0 })))
    assert.ok(nanExit.includes('invalid-exit'))
    assert.ok(nanExit.includes('exit-missing'))
    assert.ok(!nanExit.includes('uncomputable-pnl'))
    // NaN entry with NaN stored P&L is genuinely uncomputable.
    const nanEntry = types(validateTrade(clean({ entryPrice: NaN, pnl: NaN })))
    assert.ok(nanEntry.includes('invalid-entry'))
    assert.ok(nanEntry.includes('uncomputable-pnl'))
  })

  it('warns on closed-without-exit and bad time, without erroring', () => {
    const w = validateTrade(clean({ exitPrice: 0, pnl: 0 }))
    assert.ok(types(w).includes('exit-missing'))
    assert.ok(!types(w).some(t => ['invalid-exit', 'uncomputable-pnl'].includes(t)))
    const t = validateTrade(clean({ time: '25:00' }))
    assert.ok(types(t).includes('invalid-time'))
    assert.ok(validateTrade(clean({ time: '09:45' })).every(i => i.type !== 'invalid-time'))
  })

  it('reports coverage gaps as info with resolutions', () => {
    const open = validateTrade(clean({ status: 'open', exitPrice: 0, pnl: 0 }))
    assert.ok(types(open).includes('open-position'))
    const noSL = validateTrade(clean({ stopLoss: undefined }))
    assert.ok(types(noSL).includes('no-stop-loss'))
    const noFee = validateTrade(clean({ fee: undefined }))
    assert.ok(types(noFee).includes('fee-missing'))
    const unknown = validateTrade(clean({ symbol: 'ZZZ-EXOTIC' }))
    assert.ok(types(unknown).includes('unknown-instrument'))
    for (const issues of [open, noSL, noFee, unknown]) {
      const info = issues.find(i => ['open-position', 'no-stop-loss', 'fee-missing', 'unknown-instrument'].includes(i.type))
      assert.strictEqual(info?.severity, 'info')
      assert.ok((info?.resolution ?? '').length > 0)
    }
  })

  it('warns on unregistered portfolios when a registry is given', () => {
    const issues = validateTrade(clean(), { portfolioNames: ['Default Portfolio'] })
    assert.ok(types(issues).includes('unregistered-portfolio'))
    assert.ok(validateTrade(clean(), { portfolioNames: ['Growth'] }).every(i => i.type !== 'unregistered-portfolio'))
  })

  it('orders issues error-first and attaches trade ids', () => {
    const issues = validateTrade(clean({ quantity: 0, stopLoss: undefined, fee: undefined }))
    const rank = { error: 0, warning: 1, info: 2 } as const
    const seq = issues.map(i => rank[i.severity])
    assert.deepStrictEqual(seq, [...seq].sort((a, b) => a - b))
    assert.ok(issues.every(i => i.tradeId === 'v1'))
  })
})

describe('Phase 4 behavior fields', () => {
  it('accepts well-formed mood, plan answer, and checklist', () => {
    const issues = validateTrade(clean({ mood: 'Calm', planFollowed: 'partial', planChecks: { 'entry-setup': true } }))
    assert.ok(issues.every(i => !['invalid-plan-followed', 'unknown-criterion', 'invalid-criterion-answer'].includes(i.type)))
  })

  it('warns on bad plan answers and unknown criteria, errors on non-boolean answers', () => {
    const bad = validateTrade(clean({ planFollowed: 'sometimes' as unknown as 'yes' }))
    assert.ok(types(bad).includes('invalid-plan-followed'))
    assert.strictEqual(bad.find(i => i.type === 'invalid-plan-followed')?.severity, 'warning')
    const unknown = validateTrade(clean({ planChecks: { 'made-up' : true } as unknown as Record<'entry-setup', boolean> }))
    assert.ok(types(unknown).includes('unknown-criterion'))
    const nonBool = validateTrade(clean({ planChecks: { 'entry-setup': 'yes' as unknown as boolean } }))
    assert.ok(types(nonBool).includes('invalid-criterion-answer'))
    assert.strictEqual(nonBool.find(i => i.type === 'invalid-criterion-answer')?.severity, 'error')
  })

  it('leaves historical records without behavior fields clean', () => {
    const legacy: Trade = {
      id: 'leg', date: '2024-01-15', symbol: 'AAPL', side: 'buy', quantity: 100,
      entryPrice: 185.5, exitPrice: 192.3, pnl: 680, pnlPercent: 3.67,
      strategy: 'Momentum', notes: '', status: 'closed', tags: [], mistakes: [],
    }
    const issues = validateTrade(legacy)
    assert.ok(!issues.some(i => ['invalid-plan-followed', 'unknown-criterion', 'invalid-criterion-answer'].includes(i.type)))
  })
})

describe('findPotentialDuplicates', () => {
  it('pairs records matching the app duplicate rule, ignoring id', () => {
    const a = clean({ id: 'a' })
    const b = clean({ id: 'b' }) // identical economics, different id
    const c = clean({ id: 'c', quantity: 99 })
    assert.deepStrictEqual(findPotentialDuplicates([a, b, c]), [
      { tradeIds: ['a', 'b'], reason: 'Same AAPL 2026-09-10 buy 10@100 as a.' },
    ])
  })

  it('finds nothing when records differ', () => {
    assert.deepStrictEqual(findPotentialDuplicates([clean({ id: 'a' }), clean({ id: 'b', quantity: 9 })]), [])
  })
})

describe('validateDataset', () => {
  it('drops only error-flagged records via excludeErrored', () => {
    const good = clean({ id: 'g' })
    const bad = clean({ id: 'x', quantity: 0 })
    const warnOnly = clean({ id: 'w', stopLoss: undefined })
    const issues = [...validateTrade(good), ...validateTrade(bad), ...validateTrade(warnOnly)]
    const { kept, dropped } = excludeErrored([good, bad, warnOnly], issues)
    assert.deepStrictEqual(kept.map(t => t.id), ['g', 'w'])
    assert.strictEqual(dropped.length, 1)
    assert.strictEqual(dropped[0].trade.id, 'x')
    assert.deepStrictEqual(dropped[0].issueTypes, ['invalid-quantity'])
  })

  it('summarizes a mixed dataset with counts and dangling links', () => {
    const good = clean({ id: 'g' })
    const bad = clean({ id: 'x', quantity: 0, stopLoss: undefined, fee: undefined })
    const dup = clean({ id: 'y' }) // same economics as good? No — same as clean defaults; good has same defaults -> pair (g,y)
    const summary = validateDataset([good, bad, dup], {
      portfolioNames: ['Growth'],
      journalEntries: [
        { id: 'j1', tradeId: 'g' },
        { id: 'j2', tradeId: 'ghost' },
      ],
    })
    assert.strictEqual(summary.datasetSize, 3)
    assert.ok(summary.byType['invalid-quantity'] === 1)
    assert.ok(summary.byType['suspected-duplicate'] === 1)
    assert.ok(summary.byType['dangling-journal-link'] === 1)
    assert.strictEqual(summary.bySeverity.error, 1)
    assert.ok(summary.bySeverity.warning >= 2)
    assert.ok(summary.issueCount === summary.issues.length)
    assert.ok(summary.generatedAt.length > 0)
    const dupIssue = summary.issues.find(i => i.type === 'suspected-duplicate')
    assert.ok(dupIssue && dupIssue.resolution.includes('never auto-delete'))
  })

  it('is clean for an empty dataset', () => {
    const s = validateDataset([])
    assert.deepStrictEqual(s, {
      datasetSize: 0,
      issueCount: 0,
      bySeverity: { error: 0, warning: 0, info: 0 },
      byType: {},
      issues: [],
      generatedAt: s.generatedAt,
    })
  })
})
