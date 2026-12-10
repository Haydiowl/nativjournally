/**
 * Stage-level timing for the voice pipeline.
 *
 * Events contain only stage names, durations, status and error codes — never
 * audio, transcripts, tokens or personal data.
 */
export type VoiceTimingEvent = {
  stage: string
  durationMs: number
  totalMs: number
  status: 'ok' | 'error'
  errorCode?: string
}

export type VoiceTimingSink = (event: VoiceTimingEvent) => void

const now = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()

export const createVoiceTiming = (startMs: number = now(), clock: () => number = now) => {
  let last = startMs
  const events: VoiceTimingEvent[] = []
  const mark = (stage: string, status: 'ok' | 'error' = 'ok', errorCode?: string): VoiceTimingEvent => {
    const at = clock()
    const event: VoiceTimingEvent = {
      stage,
      durationMs: Math.max(0, Math.round(at - last)),
      totalMs: Math.max(0, Math.round(at - startMs)),
      status,
      ...(errorCode ? { errorCode } : {}),
    }
    last = at
    events.push(event)
    return event
  }
  const elapsedMs = (): number => Math.max(0, clock() - last)
  return { mark, events, startMs, elapsedMs }
}

/** Upper bound for the whole recording → editor sequence (stages sum to ~108 s). */
export const VOICE_FINALIZE_TIMEOUT_MS = 120_000

/**
 * Safety net: guarantees the processing state is cleared even if an upstream
 * request ignores its own deadline. Never discards the recording — the caller
 * shows a recoverable error state instead.
 */
export const createFinalizationWatchdog = (
  onTimeout: () => void,
  timeoutMs: number = VOICE_FINALIZE_TIMEOUT_MS,
  scheduler: { set: (fn: () => void, ms: number) => any; clear: (id: any) => void } = {
    set: (fn, ms) => setTimeout(fn, ms),
    clear: id => clearTimeout(id),
  },
) => {
  let fired = false
  const id = scheduler.set(() => { fired = true; onTimeout() }, timeoutMs)
  return {
    fired: () => fired,
    cancel: () => scheduler.clear(id),
  }
}

export const logVoiceTiming = (event: VoiceTimingEvent): void => {
  console.debug('[MONOVISE-VOICE-TIMING]', JSON.stringify(event))
}

/** Test seam: inject a sink instead of writing timing events to the console. */
export const makeTimingSink = (custom?: VoiceTimingSink): VoiceTimingSink => custom ?? logVoiceTiming
