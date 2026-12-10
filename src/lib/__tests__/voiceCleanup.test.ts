import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanupTranscript, VOICE_CLEANUP_FUNCTION_NAME, VOICE_CLEANUP_TIMEOUT_MS,
} from '../voiceCleanup'
import type { VoiceTimingEvent } from '../voiceTiming'

type Capture = { name?: string; body?: unknown; timeout?: number }
const clientWith = (invoke: (name: string, options: any) => Promise<{ data?: unknown; error?: unknown }>, capture?: Capture) => ({
  functions: { invoke: async (name: string, options: any) => {
    if (capture) { capture.name = name; capture.body = options.body; capture.timeout = options.timeout }
    return invoke(name, options)
  } },
}) as any

describe('cleanup timeout and raw fallback', () => {
  it('passes a bounded timeout to the edge function and returns cleaned text', async () => {
    const capture: Capture = {}
    const out = await cleanupTranscript('I took CAD jpy.',
      clientWith(async () => ({ data: { cleaned_text: 'I took CADJPY.' } }), capture))
    assert.equal(out, 'I took CADJPY.')
    assert.equal(capture.name, VOICE_CLEANUP_FUNCTION_NAME)
    assert.equal(capture.timeout, VOICE_CLEANUP_TIMEOUT_MS)
  })

  it('returns the raw transcript when the function reports an error', async () => {
    const raw = 'I took CAD jpy.'
    const out = await cleanupTranscript(raw, clientWith(async () => ({ error: { status: 500 } })))
    assert.equal(out, raw)
  })

  it('returns the raw transcript when the provider returns no cleaned text', async () => {
    const raw = 'I took CAD jpy.'
    const out = await cleanupTranscript(raw, clientWith(async () => ({ data: { cleaned_text: '' } })))
    assert.equal(out, raw)
  })

  it('falls back promptly when a slow response exceeds the deadline', async () => {
    const raw = 'Yesterday I took two losing trades.'
    const events: VoiceTimingEvent[] = []
    const out = await cleanupTranscript(raw,
      clientWith(async () => {
        await new Promise(resolve => setTimeout(resolve, 80))
        // Mimic the SDK aborting an over-deadline fetch.
        throw new Error('aborted')
      }),
      { timeoutMs: 10, onTiming: event => events.push(event) },
    )
    assert.equal(out, raw)
    const failure = events.find(event => event.status === 'error')
    assert.equal(failure?.errorCode, 'cleanup_timeout')
  })

  it('returns an empty transcript unchanged', async () => {
    assert.equal(await cleanupTranscript('   ', clientWith(async () => ({ data: {} }))), '   ')
  })
})
