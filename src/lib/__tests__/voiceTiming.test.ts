import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createFinalizationWatchdog, createVoiceTiming, VOICE_FINALIZE_TIMEOUT_MS } from '../voiceTiming'

describe('voice stage timing', () => {
  it('records stage durations, totals, status and error codes only', () => {
    const clockValues = [10, 35]
    let index = 0
    const timing = createVoiceTiming(0, () => clockValues[index++] ?? 35)

    const first = timing.mark('clip_ready')
    const second = timing.mark('transcribe', 'error', 'transcription_timeout')

    assert.deepEqual(Object.keys(first).sort(), ['durationMs', 'stage', 'status', 'totalMs'])
    assert.equal(first.stage, 'clip_ready')
    assert.equal(first.durationMs, 10)
    assert.equal(first.totalMs, 10)
    assert.equal(first.status, 'ok')
    assert.equal(second.durationMs, 25)
    assert.equal(second.totalMs, 35)
    assert.equal(second.status, 'error')
    assert.equal(second.errorCode, 'transcription_timeout')
    assert.equal(timing.events.length, 2)
  })

  it('never includes free-form content in an event', () => {
    const timing = createVoiceTiming(0, () => 5)
    const serialized = JSON.stringify(timing.mark('cleanup', 'ok'))
    assert.ok(!/text|transcript|audio|token|Bearer/i.test(serialized))
  })
})

describe('finalization watchdog', () => {
  it('arms once, records firing, and cancels cleanly', () => {
    let callback: (() => void) | null = null
    let cleared: any = null
    let calls = 0
    const watchdog = createFinalizationWatchdog(
      () => { calls += 1 },
      VOICE_FINALIZE_TIMEOUT_MS,
      {
        set: (fn, ms) => { callback = fn; assert.equal(ms, VOICE_FINALIZE_TIMEOUT_MS); return 42 },
        clear: id => { cleared = id },
      },
    )
    assert.equal(watchdog.fired(), false)
    callback?.()
    assert.equal(watchdog.fired(), true)
    assert.equal(calls, 1)
    watchdog.cancel()
    assert.equal(cleared, 42)
  })

  it('clears the watchdog when finalization finishes first', () => {
    let cleared = false
    const watchdog = createFinalizationWatchdog(() => {}, 100, {
      set: () => 7,
      clear: () => { cleared = true },
    })
    watchdog.cancel()
    assert.equal(cleared, true)
    assert.equal(watchdog.fired(), false)
  })
})
