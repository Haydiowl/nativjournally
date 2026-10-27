import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Trade } from '../../data/trades'
import {
  ALL_PORTFOLIOS,
  defaultLogPortfolio,
  resolvePortfolioAccount,
  resolveTradePortfolioId,
  tradePortfolio,
} from '../shellFilters'

const registry = [
  { id: 'default', name: 'Default Portfolio' },
  { id: 'p-growth', name: 'Growth' },
]

const trade = (over: Partial<Trade> = {}): Trade => ({
  id: 't1',
  date: '2026-09-10',
  symbol: 'AAPL',
  side: 'buy',
  quantity: 10,
  entryPrice: 100,
  exitPrice: 110,
  pnl: 100,
  pnlPercent: 10,
  strategy: 'S',
  notes: '',
  status: 'closed',
  tags: [],
  mistakes: [],
  ...over,
})

describe('resolvePortfolioAccount', () => {
  it('resolves live names, rejects unknown ones', () => {
    assert.deepStrictEqual(resolvePortfolioAccount(registry, 'Growth'), { id: 'p-growth', name: 'Growth' })
    assert.strictEqual(resolvePortfolioAccount(registry, 'Ghost'), null)
    assert.strictEqual(resolvePortfolioAccount(registry, 'growth'), null) // exact match only
  })
})

describe('resolveTradePortfolioId', () => {
  it('prefers the persisted id, resolves legacy names, defaults the rest', () => {
    assert.strictEqual(resolveTradePortfolioId(trade({ portfolioId: 'p-x', portfolio: 'Growth' }), registry), 'p-x')
    assert.strictEqual(resolveTradePortfolioId(trade({ portfolio: 'Growth' }), registry), 'p-growth')
    assert.strictEqual(resolveTradePortfolioId(trade({}), registry), 'default')
    assert.strictEqual(resolveTradePortfolioId(trade({ portfolio: 'Ghost' }), registry), null)
  })
})

describe('tradePortfolio (legacy name fallback, unchanged)', () => {
  it('falls back to Default Portfolio when absent', () => {
    assert.strictEqual(tradePortfolio(trade({})), 'Default Portfolio')
    assert.strictEqual(tradePortfolio(trade({ portfolio: 'Growth' })), 'Growth')
  })
})

describe('defaultLogPortfolio', () => {
  it('prefers the active shell portfolio when live', () => {
    assert.strictEqual(defaultLogPortfolio(registry, 'Growth', 'Default Portfolio'), 'Growth')
  })
  it('falls back to the settings default, then Default Portfolio', () => {
    assert.strictEqual(defaultLogPortfolio(registry, ALL_PORTFOLIOS, 'Growth'), 'Growth')
    assert.strictEqual(defaultLogPortfolio(registry, ALL_PORTFOLIOS, 'Ghost'), 'Default Portfolio')
    assert.strictEqual(defaultLogPortfolio(registry, 'Ghost', 'Ghost'), 'Default Portfolio')
    assert.strictEqual(defaultLogPortfolio([], ALL_PORTFOLIOS, 'Ghost'), 'Default Portfolio')
  })
})
