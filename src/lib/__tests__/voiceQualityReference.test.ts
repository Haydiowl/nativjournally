import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeTradingTerms } from '../../../supabase/functions/_shared/tradingVocabulary.ts'
import { cleanupTranscriptDetailed } from '../voiceCleanup'
import { refineTranscriptDetailed } from '../transcriptRefinement'

const REFERENCE_RAW = "yesterday I made sure I cut out two losses on GBP gpy and USDJPY and uh I noticed that those has a result of my emotional States I was actually beating field of missing out so I've learned my lesson and I'm using this as a medium to avoid this mistake later and future"

const echo = async (text: string) => text
const fakeClient = (invoke: (name: string, options: any) => Promise<{ data?: unknown; error?: unknown }>) => ({
  functions: { invoke: async (name: string, options: any) => invoke(name, options) },
}) as any

describe('Test A — forex pair recognition (deterministic text regression)', () => {
  it('normalises "GBP gpy" to GBPJPY while preserving USDJPY', () => {
    const out = normalizeTradingTerms(REFERENCE_RAW)
    assert.ok(out.includes('GBPJPY'), out)
    assert.ok(out.includes('USDJPY'), out)
    assert.ok(!out.toLowerCase().includes('gpy'), out)
  })

  it('does not corrupt other supported pairs', () => {
    const raw = 'I traded EURUSD, GBPUSD, AUDUSD, USDCAD and XAUUSD today.'
    assert.equal(normalizeTradingTerms(raw), raw)
  })

  it('does not rewrite a malformed token without trading context', () => {
    assert.equal(normalizeTradingTerms('I wrote GBP gpy on a piece of paper.'), 'I wrote GBP gpy on a piece of paper.')
  })
})

describe('Test B — trading terminology', () => {
  it('corrects "field of missing out" only in context', () => {
    const out = normalizeTradingTerms('I was beating field of missing out during the trade.')
    assert.ok(out.includes('fear of missing out'), out)
    assert.ok(out.includes('FOMO'), out)
    assert.ok(out.includes('battling'), out)
    assert.equal(normalizeTradingTerms('We walked through a field of grass.'), 'We walked through a field of grass.')
  })

  it('keeps FOMO and common trading terms intact', () => {
    const raw = 'FOMO, stop loss, take profit, entry, exit, position, risk management, BOS, SFP, liquidity, support and resistance.'
    assert.ok(normalizeTradingTerms(raw).includes('FOMO'))
    assert.ok(normalizeTradingTerms(raw).includes('SFP'))
    assert.ok(normalizeTradingTerms(raw).includes('stop loss'))
  })
})

describe('Test C — grammar, punctuation and capitalisation', () => {
  it('passes a cleanly corrected cleanup result through unchanged', async () => {
    const expected = 'Yesterday, I cut out two losing trades on GBPJPY and USDJPY.\n\nI noticed that those losses were a result of my emotional state.'
    const result = await refineTranscriptDetailed(REFERENCE_RAW, { cleanup: async () => expected })
    assert.equal(result.text, expected)
    assert.equal(result.fallback, false)
  })
})

describe('Test D — meaning preservation', () => {
  it('keeps polarity, direction, figures and first-person wording', async () => {
    const raw = 'I cannot say I am consistently profitable, but I did not lose; I bought USDJPY at 150.25 with 2.5% risk, not a sell.'
    const result = await refineTranscriptDetailed(raw, { cleanup: echo })
    assert.equal(result.text, raw)
    assert.ok(result.text.includes('cannot'))
    assert.ok(result.text.includes('did not lose'))
    assert.ok(result.text.includes('not a sell'))
    assert.ok(result.text.includes('150.25'))
    assert.ok(result.text.includes('2.5%'))
  })

  it('never invents a pair absent from the transcript', () => {
    const out = normalizeTradingTerms('I felt emotional after losing a trade.')
    assert.ok(!out.includes('JPY'))
    assert.ok(!out.includes('USD'))
  })
})

describe('Test E — cleanup failure is visible and raw text survives', () => {
  it('reports fallback when cleanup throws, keeping the normalised raw transcript', async () => {
    const result = await refineTranscriptDetailed(REFERENCE_RAW, { cleanup: async () => { throw new Error('offline') } })
    assert.equal(result.fallback, true)
    assert.equal(result.errorCode, 'cleanup_failed')
    assert.ok(result.text.includes('GBPJPY'))
    assert.ok(result.text.includes('USDJPY'))
    assert.ok(result.text.includes("I've learned my lesson"))
    assert.ok(!result.text.includes('those losses were'))
  })

  it('reports fallback when the function returns a provider fallback response', async () => {
    const result = await cleanupTranscriptDetailed('GBP gpy and USDJPY',
      fakeClient(async () => ({ data: { cleaned_text: 'GBP gpy and USDJPY', fallback: true, error: 'provider_timeout' } })))
    assert.equal(result.fallback, true)
    assert.equal(result.errorCode, 'provider_timeout')
    assert.equal(result.text, 'GBP gpy and USDJPY')
  })

  it('reports fallback on transport error and success on a cleaned response', async () => {
    const failed = await cleanupTranscriptDetailed('GBP gpy',
      fakeClient(async () => { throw new Error('network') }))
    assert.equal(failed.fallback, true)
    assert.equal(failed.text, 'GBP gpy')

    const ok = await cleanupTranscriptDetailed('GBP gpy',
      fakeClient(async () => ({ data: { cleaned_text: 'GBPJPY' } })))
    assert.equal(ok.fallback, false)
    assert.equal(ok.text, 'GBPJPY')
  })
})
