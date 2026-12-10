import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { refineTranscript } from '../transcriptRefinement'

const echo = async (text: string) => text

describe('raw/refined transcript pipeline', () => {
  it('returns a refined copy without mutating the raw transcript', async () => {
    const raw = 'I took a buy on g b p j p y today.'
    const refined = await refineTranscript(raw, { cleanup: echo })
    assert.equal(refined, 'I took a buy on GBPJPY today.')
    assert.equal(raw, 'I took a buy on g b p j p y today.')
  })

  it('falls back to the raw transcript when cleanup throws', async () => {
    const raw = 'usdgpy and CAD jpy were volatile.'
    const out = await refineTranscript(raw, { cleanup: async () => { throw new Error('provider down') } })
    assert.equal(out, 'usdgpy and CADJPY were volatile.')
    assert.ok(out.includes('usdgpy'))
  })

  it('falls back to the raw transcript when cleanup returns nothing', async () => {
    const raw = 'I took a buy on eur usd.'
    assert.equal(await refineTranscript(raw, { cleanup: async () => '' }), 'I took a buy on EURUSD.')
  })

  it('passes through punctuation, capitalisation, grammar and paragraph output', async () => {
    const raw = 'today i was I was waiting for support and um ran r r below two to one'
    const cleaned = 'Today, I was waiting for support. My R:R was below 2:1.'
    assert.equal(await refineTranscript(raw, { cleanup: async () => cleaned }), cleaned)
  })

  it('removes filler and repetition through the cleanup stage result', async () => {
    const raw = 'I was I was actually waiting for the market to reach support.'
    const cleaned = 'I was actually waiting for the market to reach support.'
    assert.equal(await refineTranscript(raw, { cleanup: async () => cleaned }), cleaned)
  })

  it('keeps a self-correction as the speaker’s final wording', async () => {
    const raw = 'I entered the trade, sorry, I mean I was planning to enter around support.'
    const cleaned = 'I was planning to enter around support.'
    assert.equal(await refineTranscript(raw, { cleanup: async () => cleaned }), cleaned)
  })

  it('preserves meaningful hesitation and uncertainty', async () => {
    const raw = 'I think maybe I cannot escape a stop loss but I know for sure that I can become consistently profitable.'
    assert.equal(await refineTranscript(raw, { cleanup: echo }), raw)
  })

  it('preserves numbers, prices, percentages and financial direction', async () => {
    const raw = 'I bought GBPJPY at 1.2345 with 2.5% risk and a 50 pip stop loss, not a sell.'
    assert.equal(await refineTranscript(raw, { cleanup: echo }), raw)
  })

  it('does not invent wording for unclear speech', async () => {
    const raw = 'I cannotist I cannot escape from you know getting hit at um loss'
    const out = await refineTranscript(raw, { cleanup: echo })
    assert.equal(out, raw)
  })

  it('handles empty raw transcripts safely', async () => {
    assert.equal(await refineTranscript('   ', { cleanup: echo }), '')
  })
})

describe('supplied test cases as text regressions', () => {
  it('test case A: trading reflection keeps emotion and flags ambiguous wording', async () => {
    const raw = 'So yesterday I had um couple of losses on CAD jpy and usdgpy but because of fear of missing out I took the trade and it was so so painful'
    const out = await refineTranscript(raw, { cleanup: echo })
    assert.ok(out.includes('CADJPY'))
    assert.ok(out.includes('usdgpy'))
    assert.ok(out.includes('FOMO'))
    assert.ok(out.includes('painful'))
  })

  it('test case B: discipline, stop loss and consistently profitable survive refinement', async () => {
    const raw = 'I want to take trade that clicks my entry strategy and I cannot escape stop loss but I know for sure that I can come out Im consistently profitable in Trading'
    const out = await refineTranscript(raw, { cleanup: echo })
    assert.ok(out.includes('entry strategy'))
    assert.ok(out.includes('stop loss'))
    assert.ok(out.includes('cannot'))
    assert.ok(out.includes('consistently profitable'))
  })
})
