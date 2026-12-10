import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  transcribeAudio, TranscriptionError, TRANSCRIBE_FUNCTION_NAME, VOICE_TRANSCRIBE_TIMEOUT_MS,
} from '../voiceTranscription'
import type { VoiceTimingEvent } from '../voiceTiming'

type InvokeResult = { data?: unknown; error?: unknown }
type Capture = { body?: unknown; name?: string; timeout?: number }
const fakeClient = (result: InvokeResult, capture?: Capture, invoke?: (name: string, options: any) => Promise<InvokeResult>) => ({
  functions: {
    invoke: async (name: string, options: { body: unknown; timeout?: number }) => {
      if (capture) { capture.name = name; capture.body = options.body; capture.timeout = options.timeout }
      return invoke ? invoke(name, options) : result
    },
  },
}) as any

const expectCode = async (promise: Promise<unknown>, code: string): Promise<void> => {
  try {
    await promise
  } catch (e) {
    assert.ok(e instanceof TranscriptionError, 'expected a TranscriptionError')
    assert.equal(e.code, code)
    return
  }
  throw new Error(`expected rejection with code ${code}`)
}

describe('OpenAI transcription client', () => {
  it('uploads the blob as multipart form data with a bounded timeout', async () => {
    const capture: Capture = {}
    const text = await transcribeAudio(
      new Blob(['audio'], { type: 'audio/webm' }),
      fakeClient({ data: { ok: true, text: '  I bought CADJPY.  ' } }, capture),
    )
    assert.equal(text, 'I bought CADJPY.')
    assert.equal(capture.name, TRANSCRIBE_FUNCTION_NAME)
    assert.equal(capture.timeout, VOICE_TRANSCRIBE_TIMEOUT_MS)
    assert.ok(capture.body instanceof FormData)
    assert.ok((capture.body as FormData).get('audio'))
  })

  it('completes a short recording without artificial waits', async () => {
    const events: VoiceTimingEvent[] = []
    const started = Date.now()
    await transcribeAudio(
      new Blob(['audio'], { type: 'audio/webm' }),
      fakeClient({ data: { ok: true, text: 'CADJPY and USDJPY were correlated.' } }),
      { onTiming: event => events.push(event) },
    )
    assert.ok(Date.now() - started < 500, 'no multi-minute wait for a fast response')
    assert.deepEqual(events.map(event => event.stage), ['validate', 'request', 'parse'])
    assert.ok(events.every(event => event.status === 'ok'))
  })

  it('maps transport/unauthorised/rate-limit errors to typed codes', async () => {
    await expectCode(transcribeAudio(new Blob(['x']), fakeClient({ error: { status: 429 } })), 'rate_limited')
    await expectCode(transcribeAudio(new Blob(['x']), fakeClient({ error: { status: 401 } })), 'unauthenticated')
    await expectCode(
      transcribeAudio(new Blob(['x']), { functions: { invoke: async () => { throw new Error('offline') } } } as any),
      'transcription_unavailable',
    )
  })

  it('maps provider failures and empty transcripts to typed codes', async () => {
    await expectCode(
      transcribeAudio(new Blob(['x']), fakeClient({ data: { ok: false, error: 'provider_error' } })),
      'provider_error',
    )
    await expectCode(
      transcribeAudio(new Blob(['x']), fakeClient({ data: { ok: true, text: '   ' } })),
      'empty_transcript',
    )
  })

  it('rejects a slow request at the deadline instead of waiting for the browser timeout', async () => {
    const events: VoiceTimingEvent[] = []
    await expectCode(
      transcribeAudio(
        new Blob(['audio'], { type: 'audio/webm' }),
        fakeClient({}, undefined, async () => {
          await new Promise(resolve => setTimeout(resolve, 80))
          // Mimic the SDK aborting an over-deadline fetch.
          throw new Error('aborted')
        }),
        { timeoutMs: 10, onTiming: event => events.push(event) },
      ),
      'transcription_timeout',
    )
    const failure = events.find(event => event.status === 'error')
    assert.equal(failure?.errorCode, 'transcription_timeout')
  })

  it('rejects empty audio and never silently discards an oversized recording', async () => {
    await expectCode(
      transcribeAudio(new Blob([]), fakeClient({ data: { ok: true, text: 'x' } })),
      'empty_audio',
    )
    await expectCode(
      transcribeAudio({ size: 26 * 1024 * 1024, type: 'audio/webm' } as Blob, fakeClient({ data: { ok: true, text: 'x' } })),
      'audio_too_large',
    )
  })
})
