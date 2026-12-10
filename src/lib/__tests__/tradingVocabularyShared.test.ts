import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import * as shared from '../../../supabase/functions/_shared/tradingVocabulary.ts'
import * as facade from '../tradingVocabulary'

describe('shared Edge Function vocabulary', () => {
  it('is the same module instance exposed by the app facade', () => {
    assert.strictEqual(facade.CURRENCY_PAIRS, shared.CURRENCY_PAIRS)
    assert.strictEqual(facade.TRADING_ABBREVIATIONS, shared.TRADING_ABBREVIATIONS)
    assert.strictEqual(facade.TRADING_TERMS, shared.TRADING_TERMS)
    assert.strictEqual(facade.isTradingContext, shared.isTradingContext)
    assert.strictEqual(facade.normalizeTradingTerms, shared.normalizeTradingTerms)
    assert.strictEqual(facade.TRANSCRIPTION_PROMPT, shared.TRANSCRIPTION_PROMPT)
    assert.strictEqual(facade.TRANSCRIPTION_KEYWORDS, shared.TRANSCRIPTION_KEYWORDS)
  })

  it('preserves every required currency pair and symbol', () => {
    const required = ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'USDCAD', 'AUDUSD', 'NZDUSD',
      'EURJPY', 'GBPJPY', 'CADJPY', 'AUDJPY', 'NZDJPY', 'CHFJPY', 'EURGBP',
      'EURAUD', 'GBPAUD', 'GBPCAD', 'EURCAD', 'XAUUSD', 'XAGUSD']
    for (const pair of required) assert.ok(shared.CURRENCY_PAIRS.includes(pair as any), pair)
    assert.deepEqual(shared.CURRENCY_PAIRS, facade.CURRENCY_PAIRS)
  })

  it('preserves abbreviations and trading terms', () => {
    for (const abbr of ['FOMO', 'BOS', 'CHOCH', 'SFP', 'FVG', 'RR', 'RRR']) {
      assert.ok(abbr in shared.TRADING_ABBREVIATIONS, abbr)
    }
    for (const term of ['buy', 'sell', 'stop loss', 'take profit', 'consistently profitable']) {
      assert.ok(shared.TRADING_TERMS.includes(term as any), term)
    }
  })

  it('keeps context-aware normalisation rules intact', () => {
    assert.equal(
      shared.normalizeTradingTerms('I took a buy on g b p j p y today.'),
      'I took a buy on GBPJPY today.',
    )
    assert.equal(
      shared.normalizeTradingTerms('Because of fear of missing out I took the trade.'),
      'Because of FOMO I took the trade.',
    )
    assert.equal(
      shared.normalizeTradingTerms('I had losses on usdgpy yesterday.'),
      'I had losses on usdgpy yesterday.',
    )
    assert.equal(
      shared.normalizeTradingTerms('I went for a walk in the park.'),
      'I went for a walk in the park.',
    )
    assert.equal(
      shared.normalizeTradingTerms('I cannot say I am consistently profitable; I bought at 1.2345 with 2.5% risk.'),
      'I cannot say I am consistently profitable; I bought at 1.2345 with 2.5% risk.',
    )
    assert.equal(shared.isTradingContext('I traded EURUSD today.'), true)
    assert.equal(shared.isTradingContext('The weather was nice.'), false)
  })

  it('keeps the transcription prompt and keyword hints available to the function', () => {
    assert.ok(shared.TRANSCRIPTION_PROMPT.includes('CADJPY'))
    assert.ok(shared.TRANSCRIPTION_KEYWORDS.includes('CADJPY'))
    assert.ok(shared.TRANSCRIPTION_KEYWORDS.includes('FOMO'))
  })
})
