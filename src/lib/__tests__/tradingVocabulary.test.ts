import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  CURRENCY_PAIRS, TRANSCRIPTION_KEYWORDS, TRANSCRIPTION_PROMPT,
  isTradingContext, normalizeTradingTerms,
} from '../tradingVocabulary'

describe('central trading vocabulary', () => {
  it('contains every required currency pair and instrument', () => {
    const required = [
      'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'USDCAD', 'AUDUSD', 'NZDUSD',
      'EURJPY', 'GBPJPY', 'CADJPY', 'AUDJPY', 'NZDJPY', 'CHFJPY', 'EURGBP',
      'EURAUD', 'GBPAUD', 'GBPCAD', 'EURCAD', 'XAUUSD', 'XAGUSD',
    ]
    for (const pair of required) assert.ok(CURRENCY_PAIRS.includes(pair as any), pair)
    assert.strictEqual(new Set(CURRENCY_PAIRS).size, CURRENCY_PAIRS.length)
  })

  it('provides prompt/keyword hints without unsupported characters', () => {
    assert.ok(TRANSCRIPTION_PROMPT.includes('CADJPY'))
    assert.ok(TRANSCRIPTION_KEYWORDS.includes('GBPJPY'))
    assert.ok(TRANSCRIPTION_KEYWORDS.includes('FOMO'))
    assert.ok(TRANSCRIPTION_KEYWORDS.includes('stop loss'))
    for (const keyword of TRANSCRIPTION_KEYWORDS) {
      assert.ok(!/[<>\r\n]/.test(keyword), `invalid keyword: ${keyword}`)
    }
    assert.ok(TRANSCRIPTION_KEYWORDS.length <= 80)
  })
})

describe('currency pair recognition (context aware)', () => {
  it('normalises spoken letter-by-letter pairs in trading context', () => {
    assert.equal(normalizeTradingTerms('I took a buy on g b p j p y today.'), 'I took a buy on GBPJPY today.')
    assert.equal(normalizeTradingTerms('I was analysing A U D U S D before entering the trade.'), 'I was analysing AUDUSD before entering the trade.')
    assert.equal(normalizeTradingTerms('I made some profit trading c a d j p y today.'), 'I made some profit trading CADJPY today.')
  })

  it('normalises spaced and lowercase pair spellings and preserves uppercase pairs', () => {
    assert.equal(normalizeTradingTerms('Yesterday I traded cad jpy and eur usd.'), 'Yesterday I traded CADJPY and EURUSD.')
    assert.equal(normalizeTradingTerms('I watched USDJPY closely.'), 'I watched USDJPY closely.')
    assert.ok(normalizeTradingTerms('XAUUSD and XAGUSD were volatile today.').includes('XAUUSD'))
  })

  it('does not convert unknown or ambiguous letter sequences', () => {
    assert.equal(normalizeTradingTerms('I had losses on usdgpy yesterday.'), 'I had losses on usdgpy yesterday.')
    assert.equal(normalizeTradingTerms('I had a chat with my pal.'), 'I had a chat with my pal.')
    assert.equal(normalizeTradingTerms('The cat sat on the mat.'), 'The cat sat on the mat.')
  })

  it('requires context before treating letters as a symbol', () => {
    assert.equal(normalizeTradingTerms('My friend said c a d j p y.'), 'My friend said c a d j p y.')
  })
})

describe('trading abbreviation recognition', () => {
  it('normalises spoken abbreviations in trading context', () => {
    const input = 'Because of fear of missing out I took the trade; then I saw a b o s, c h o c h, s f p, f v g and r r.'
    const out = normalizeTradingTerms(input)
    assert.ok(out.includes('FOMO'))
    assert.ok(out.includes('BOS'))
    assert.ok(out.includes('CHOCH'))
    assert.ok(out.includes('SFP'))
    assert.ok(out.includes('FVG'))
    assert.ok(out.includes('R:R'))
  })

  it('does not invent abbreviations from ordinary words', () => {
    assert.equal(normalizeTradingTerms('I went for a walk in the park.'), 'I went for a walk in the park.')
  })
})

describe('meaning and figure preservation', () => {
  it('preserves numbers, prices, percentages, dates and direction', () => {
    const input = 'On 2026-12-08 I bought at 1.2345 with 2.5% risk, 50 pips, $1,200 and a stop loss.'
    assert.equal(normalizeTradingTerms(input), input)
  })

  it('never flips polarity or trading direction', () => {
    const input = 'I cannot say I am consistently profitable, but I did not lose the trade; I stayed long, not short.'
    assert.equal(normalizeTradingTerms(input), input)
  })

  it('preserves supplied test-case B wording about becoming profitable', () => {
    const raw = 'I know for sure that I can come out Im constantly profitable in Trading'
    const out = normalizeTradingTerms(raw)
    assert.ok(out.includes('can'))
    assert.ok(/profitab/i.test(out))
    assert.ok(!out.includes('cannot'))
  })

  it('detects trading context explicitly', () => {
    assert.equal(isTradingContext('I traded EURUSD today.'), true)
    assert.equal(isTradingContext('The weather was nice.'), false)
  })
})

describe('user-supplied test case A (text reference, not audio verification)', () => {
  it('recognises CADJPY and FOMO while preserving ambiguous usdgpy and emotion', () => {
    const raw = 'What up, how you doing? So yesterday I had um couple of losses on CAD jpy and usdgpy ideally I knew that these two ps are actually related and I hope not to have treated them together but because of fear of missing out uh which is formal I took the trade and it was so so painful'
    const out = normalizeTradingTerms(raw)
    assert.ok(out.includes('CADJPY'))
    assert.ok(out.includes('usdgpy'), 'ambiguous token must not be force-corrected without audio evidence')
    assert.ok(out.includes('FOMO'))
    assert.ok(out.includes('trade'))
    assert.ok(out.includes('painful'))
  })
})
