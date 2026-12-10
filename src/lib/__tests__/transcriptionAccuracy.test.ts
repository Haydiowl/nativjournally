import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeTradingTerms, TRANSCRIPTION_PROMPT, TRANSCRIPTION_KEYWORDS,
} from '../../../supabase/functions/_shared/tradingVocabulary.ts'
import { refineTranscript } from '../transcriptRefinement'

const FAILED_CASE = 'Yesterday I took two losing trades on CAD jpy and usdt provide a new dispers were correlated but I ignored that because I was afraid of missing out I need to become more discipline and stop making I\'ll stop taking trades that do not meet my entry criteria'

const echo = async (text: string) => text

describe('failed real-world case (text regression — not audio verification)', () => {
  it('normalises CADJPY but never invents USDJPY from the ambiguous token', () => {
    const out = normalizeTradingTerms(FAILED_CASE)
    assert.ok(out.includes('CADJPY'))
    assert.ok(out.includes('usdt'))
    assert.ok(!out.includes('USDJPY'))
    assert.ok(out.includes('were correlated'))
    assert.ok(out.includes('entry criteria'))
    assert.ok(out.includes('discipline'))
  })

  it('keeps the raw transcript recoverable when cleanup fails', async () => {
    const out = await refineTranscript(FAILED_CASE, { cleanup: async () => { throw new Error('cleanup down') } })
    assert.ok(out.includes('CADJPY'))
    assert.ok(out.includes('usdt'))
    assert.ok(!out.includes('USDJPY'))
    assert.ok(out.includes('afraid of missing out'))
  })

  it('accepts a corrected result without rewriting it (simulated text cleanup)', async () => {
    const simulatedCleaned = 'Yesterday, I took two losing trades on CADJPY and USDJPY. I knew these two pairs were correlated, but I ignored that because I was afraid of missing out. I need to become more disciplined and stop taking trades that do not meet my entry criteria.'
    assert.equal(await refineTranscript(FAILED_CASE, { cleanup: async () => simulatedCleaned }), simulatedCleaned)
  })
})

describe('common spoken currency-pair forms', () => {
  const cases: Array<[string, string]> = [
    ['I traded CAD JPY today.', 'CADJPY'],
    ['I traded Canadian dollar yen today.', 'CADJPY'],
    ['I traded USD JPY today.', 'USDJPY'],
    ['I traded dollar yen today.', 'USDJPY'],
    ['I traded GBP JPY today.', 'GBPJPY'],
    ['I traded pound yen today.', 'GBPJPY'],
    ['I traded EUR USD today.', 'EURUSD'],
    ['I traded euro dollar today.', 'EURUSD'],
    ['I traded AUD USD today.', 'AUDUSD'],
    ['I traded aussie dollar today.', 'AUDUSD'],
    ['I traded XAU USD today.', 'XAUUSD'],
    ['I traded gold dollar today.', 'XAUUSD'],
  ]

  for (const [spoken, expected] of cases) {
    it(`normalises "${spoken}" to ${expected}`, () => {
      assert.ok(normalizeTradingTerms(spoken).includes(expected), spoken)
    })
  }

  it('normalises two spoken pairs mentioned with correlation', () => {
    const raw = 'Yesterday I took two losses on Canadian dollar yen and dollar yen; these two pairs were correlated.'
    const out = normalizeTradingTerms(raw)
    assert.ok(out.includes('CADJPY'))
    assert.ok(out.includes('USDJPY'))
    assert.ok(out.includes('correlated'))
  })

  it('keeps every existing symbol available', () => {
    assert.ok(normalizeTradingTerms('I watched EURGBP, EURAUD, GBPAUD, GBPCAD, EURCAD, NZDJPY, CHFJPY and XAGUSD.')
      .includes('XAGUSD'))
  })
})

describe('context gating and ordinary English', () => {
  it('does not turn ordinary phrases into pairs', () => {
    assert.equal(normalizeTradingTerms('I found a gold dollar coin.'), 'I found a gold dollar coin.')
    assert.equal(normalizeTradingTerms('I bought a gold dollar coin at the shop.'), 'I bought a gold dollar coin at the shop.')
    assert.equal(normalizeTradingTerms('The speaker said dollar yen.'), 'The speaker said dollar yen.')
  })

  it('preserves trading terms mixed into ordinary conversation', () => {
    const raw = 'I had lunch with a friend, then checked the market; my stop loss and entry criteria were fine.'
    assert.equal(normalizeTradingTerms(raw), raw)
  })

  it('preserves polarity, numbers and direction', async () => {
    const raw = 'I cannot say I am consistently profitable but I did not lose; I bought CAD jpy at 1.2345 with 2.5% risk, not a sell.'
    const out = await refineTranscript(raw, { cleanup: echo })
    assert.equal(out, 'I cannot say I am consistently profitable but I did not lose; I bought CADJPY at 1.2345 with 2.5% risk, not a sell.')
  })
})

describe('punctuation, capitalisation and prompt hints', () => {
  it('passes punctuation and capitalisation from cleanup through unchanged', async () => {
    const raw = 'i took CAD jpy and usd jpy today i lost'
    const cleaned = 'Today, I took CADJPY and USDJPY; I lost.'
    assert.equal(await refineTranscript(raw, { cleanup: async () => cleaned }), cleaned)
  })

  it('provides concise supported hints without invalid characters', () => {
    assert.ok(TRANSCRIPTION_PROMPT.includes('CADJPY and USDJPY'))
    assert.ok(TRANSCRIPTION_PROMPT.includes('dollar yen'))
    assert.ok(TRANSCRIPTION_PROMPT.includes('FOMO'))
    assert.ok(TRANSCRIPTION_PROMPT.includes('entry criteria'))
    assert.ok(TRANSCRIPTION_KEYWORDS.includes('dollar yen'))
    assert.ok(TRANSCRIPTION_KEYWORDS.includes('gold dollar'))
    assert.ok(TRANSCRIPTION_KEYWORDS.includes('stop loss'))
    assert.ok(TRANSCRIPTION_KEYWORDS.length <= 80)
    for (const keyword of TRANSCRIPTION_KEYWORDS) {
      assert.ok(!/[<>\r\n]/.test(keyword), `invalid keyword: ${keyword}`)
    }
  })
})
