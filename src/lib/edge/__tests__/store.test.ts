import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { useTradeStore } from '../../../store/useTradeStore'
import { validateExperimentInput } from '../../../data/experiments'

/**
 * Store-level lifecycle for experiments + reviews (Phase 5).
 *
 * Runs against the real zustand store in Node (localStorage is absent, so
 * the store boots empty Ashley demo trades — assertions use explicit ids
 * and per-test records, never global counts).
 */
const state = () => useTradeStore.getState()

const expInput = (over: Record<string, unknown> = {}) => ({
  name: 'Follow the plan',
  description: '',
  hypothesis: 'Plan-following is associated with better R.',
  behaviorChange: 'Answer the plan question on every trade.',
  adherenceSignal: { kind: 'plan-yes' } as const,
  baselineFrom: '2026-08-01',
  baselineTo: '2026-08-31',
  targetTrades: 10 as number | null,
  targetEndDate: null,
  startDate: '2026-09-01',
  endDate: null,
  portfolio: 'all',
  ...over,
})

const emptyBaseline = {
  eligible: 0, total: 0, average: 0, winRate: 0, wins: 0, losses: 0,
  avgR: null, rCount: 0, maxDrawdown: 0, maxDrawdownPct: 0,
  grossProfit: 0, grossLoss: 0, feeTotal: 0, mistakeCount: 0, adherence: null,
}

describe('experiment lifecycle in the store', () => {
  it('creates planned with frozen baseline + history, then walks the lifecycle', () => {
    const created = state().addExperiment(expInput(), emptyBaseline)
    assert.strictEqual(created.status, 'planned')
    assert.deepStrictEqual(created.baseline, emptyBaseline)
    assert.strictEqual(created.history.length, 1)

    assert.strictEqual(state().setExperimentStatus(created.id, 'completed'), false) // planned -> completed illegal
    assert.strictEqual(state().setExperimentStatus(created.id, 'active'), true)
    assert.strictEqual(state().setExperimentStatus(created.id, 'paused', 'vacation'), true)
    assert.strictEqual(state().setExperimentStatus(created.id, 'active'), true)
    assert.strictEqual(state().setExperimentStatus(created.id, 'completed'), true)

    const done = state().experiments.find(e => e.id === created.id)
    assert.strictEqual(done?.status, 'completed')
    assert.ok((done?.completedAt ?? '').length > 0)
    assert.ok((done?.endDate ?? '').length > 0) // frozen at completion
    assert.strictEqual(done?.history.length, 5)
    assert.deepStrictEqual(done?.history.map(h => h.to), ['planned', 'active', 'paused', 'active', 'completed'])
    assert.strictEqual(done?.history[2].note, 'vacation')

    assert.strictEqual(state().setExperimentStatus(created.id, 'active'), false) // terminal
    assert.strictEqual(state().updateExperiment(created.id, { conclusion: 'Inconclusive.' }), true)
    assert.strictEqual(state().experiments.find(e => e.id === created.id)?.conclusion, 'Inconclusive.')
    assert.strictEqual(state().deleteExperiment(created.id), true)
    assert.strictEqual(state().experiments.some(e => e.id === created.id), false)
    assert.strictEqual(state().deleteExperiment(created.id), false)
  })

  it('abandons without deleting history', () => {
    const created = state().addExperiment(expInput({ name: 'Abandon me' }), emptyBaseline)
    assert.strictEqual(state().setExperimentStatus(created.id, 'abandoned'), true)
    const gone = state().experiments.find(e => e.id === created.id)
    assert.strictEqual(gone?.status, 'abandoned')
    assert.strictEqual(gone?.history.length, 2)
    assert.strictEqual(state().deleteExperiment(created.id), true)
  })

  it('rejects unknown ids', () => {
    assert.strictEqual(state().setExperimentStatus('nope', 'active'), false)
    assert.strictEqual(state().updateExperiment('nope', { name: 'x' }), false)
  })
})

describe('reviews in the store', () => {
  it('saves frozen snapshots, edits notes only, links journal entries', () => {
    const snap = {
      weekStart: '2026-09-07', weekEnd: '2026-09-13', tradeIds: ['a'], count: 1,
      net: 100, winRate: 100, wins: 1, losses: 0, profitFactor: null, avgR: null,
      rCount: 0, maxDrawdown: 0, feeTotal: 0, feeMissing: 0, mistakeCounts: [],
      bestStrategy: null, worstStrategy: null,
      adherence: { adherent: 1, evaluated: 1, unknown: 0, rate: 100 },
      experimentStates: [], journalLinked: 0, journalTotal: 0,
      priority: { title: 'T', reason: 'R' },
    }
    const saved = state().saveReview({ weekStart: '2026-09-07', weekEnd: '2026-09-13', portfolio: 'all', snapshot: snap, notes: 'draft' })
    assert.strictEqual(saved.snapshot.net, 100)
    assert.strictEqual(state().updateReview(saved.id, { notes: 'final', journalEntryId: 'je-1' }), true)
    const back = state().reviews.find(r => r.id === saved.id)
    assert.strictEqual(back?.notes, 'final')
    assert.strictEqual(back?.journalEntryId, 'je-1')
    assert.strictEqual(back?.snapshot.net, 100) // snapshot untouched by edits
    assert.strictEqual(state().deleteReview(saved.id), true)
    assert.strictEqual(state().updateReview(saved.id, { notes: 'x' }), false)
  })
})

describe('input validation parity', () => {
  it('the store trusts validated input; the validator rejects junk', () => {
    assert.deepStrictEqual(validateExperimentInput(expInput()), [])
    assert.ok(validateExperimentInput(expInput({ name: '' })).length > 0)
  })
})
