import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, Square, Loader2, Check, X } from 'lucide-react'
import { refineTranscriptDetailed } from '../../lib/transcriptRefinement'
import { transcribeAudio } from '../../lib/voiceTranscription'
import { createInsertGuard } from '../../lib/voiceInsertGuard'
import { createFinalizationWatchdog, createVoiceTiming, logVoiceTiming } from '../../lib/voiceTiming'

export type VoiceNoteState = 'idle' | 'recording' | 'processing' | 'completed' | 'error'

interface VoiceNoteProps {
  /**
   * Called once with the finished (refined) transcript. The host inserts it via
   * `JournalEditor.insertText`, which appends — typed text is never replaced.
   */
  onTranscribed: (text: string) => void
  disabled?: boolean
  /** Secondary input: focus the underlying journal editor for manual typing. */
  onRequestTyping?: () => void
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean
  interimResults: boolean
  lang: string
  start: () => void
  stop: () => void
  onresult: ((e: any) => void) | null
  onerror: ((e: any) => void) | null
  onend: (() => void) | null
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike

const getSpeechRecognition = (): SpeechRecognitionCtor | null => {
  if (typeof window === 'undefined') return null
  const w = window as unknown as Record<string, unknown>
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as SpeechRecognitionCtor | null
}

/** Compact orb diameter inside the journal writing container (reference: 64–88px desktop). */
const ORB_SIZE = 72

const NO_SPEECH_MESSAGE = 'No speech was detected, so nothing was inserted. Your recording is kept below — try again or type your notes.'

/**
 * Voice note for the journal — voice-first writing interface.
 *
 * Pipeline: record audio → secure OpenAI transcription (raw) → trading-aware
 * refinement (refined) → single append into the editor. Browser speech
 * recognition remains a fallback if OpenAI transcription is unavailable; the
 * raw transcript is never overwritten by refinement, and a cleanup failure
 * still inserts the raw transcript.
 */
const VoiceNote: React.FC<VoiceNoteProps> = ({ onTranscribed, disabled, onRequestTyping }) => {
  const [state, setState] = useState<VoiceNoteState>('idle')
  const [message, setMessage] = useState<string>('')
  const [elapsed, setElapsed] = useState(0)
  const [level, setLevel] = useState(0)
  const [audioUrl, setAudioUrl] = useState('')

  const stateRef = useRef<VoiceNoteState>('idle')
  const setStateBoth = useCallback((s: VoiceNoteState) => { stateRef.current = s; setState(s) }, [])
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const clipRef = useRef<Blob | null>(null)
  const clipPromiseRef = useRef<Promise<Blob | null> | null>(null)
  const clipResolveRef = useRef<((blob: Blob | null) => void) | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const finalTextRef = useRef('')
  const rawTranscriptRef = useRef('')
  const refinedRef = useRef('')
  const insertGuardRef = useRef(createInsertGuard())
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const levelDataRef = useRef<Uint8Array | null>(null)
  const rafRef = useRef<number | null>(null)
  const keyHoldRef = useRef(false)
  const finishingRef = useRef(false)
  const watchdogFiredRef = useRef(false)

  const stopTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
  }, [])

  const clearTimer = useCallback(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null }
  }, [])

  const stopLevel = useCallback(() => {
    if (rafRef.current != null) { cancelAnimationFrame(rafRef.current); rafRef.current = null }
    const ctx = audioCtxRef.current
    audioCtxRef.current = null
    analyserRef.current = null
    levelDataRef.current = null
    try { void ctx?.close() } catch { /* ignore */ }
    setLevel(0)
  }, [])

  const startLevel = useCallback((stream: MediaStream) => {
    try {
      const w = window as unknown as Record<string, unknown>
      const Ctor = (w.AudioContext ?? w.webkitAudioContext) as (new () => AudioContext) | undefined
      if (!Ctor) return
      const ctx = new Ctor()
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      source.connect(analyser)
      const data = new Uint8Array(analyser.fftSize)
      levelDataRef.current = data
      analyserRef.current = analyser
      audioCtxRef.current = ctx
      const tick = () => {
        try {
          analyser.getByteTimeDomainData(data)
          let sum = 0
          for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v }
          const rms = Math.sqrt(sum / data.length)
          setLevel(Math.min(1, rms * 4))
        } catch { /* best-effort level meter */ }
        rafRef.current = requestAnimationFrame(tick)
      }
      rafRef.current = requestAnimationFrame(tick)
    } catch { /* level monitoring is best-effort only */ }
  }, [])

  const clearAudioUrl = useCallback(() => {
    setAudioUrl(current => {
      if (current) { try { URL.revokeObjectURL(current) } catch { /* ignore */ } }
      return ''
    })
  }, [])

  useEffect(() => () => {
    clearTimer()
    stopLevel()
    try { recognitionRef.current?.stop() } catch { /* not started */ }
    stopTracks()
    if (audioUrl) { try { URL.revokeObjectURL(audioUrl) } catch { /* ignore */ } }
  }, [clearTimer, stopLevel, stopTracks, audioUrl])

  /** Error state with the original recording available for recovery. */
  const showError = useCallback((msg: string) => {
    setStateBoth('error')
    setMessage(msg)
    clearTimer()
    stopTracks()
    stopLevel()
    clearAudioUrl()
    if (clipRef.current) {
      try { setAudioUrl(URL.createObjectURL(clipRef.current)) } catch { /* playback unavailable */ }
    }
  }, [clearAudioUrl, clearTimer, setStateBoth, stopLevel, stopTracks])

  const fail = useCallback((msg: string) => {
    showError(msg)
  }, [showError])

  const startTimer = useCallback(() => {
    setElapsed(0)
    clearTimer()
    timerRef.current = setInterval(() => setElapsed(e => e + 1), 1000)
  }, [clearTimer])

  /** Raw → refined → exactly one insertion. Never overwrites the raw value. */
  const finishWith = useCallback(async (raw: string, timing?: ReturnType<typeof createVoiceTiming>) => {
    // A finalization deadline already surfaced a recoverable error; never
    // insert a late response after the user was told the request failed.
    if (watchdogFiredRef.current) return
    if (!insertGuardRef.current.canInsert()) return
    const original = (raw || '').trim()
    if (!original) {
      if (timing) logVoiceTiming(timing.mark('refine', 'error', 'no_speech'))
      showError(NO_SPEECH_MESSAGE)
      return
    }
    rawTranscriptRef.current = original
    setMessage('Refining your notes…')
    const result = await refineTranscriptDetailed(original, { onTiming: logVoiceTiming })
    if (timing) logVoiceTiming(timing.mark('cleanup'))
    if (!insertGuardRef.current.markInserted()) return
    refinedRef.current = result.text || original
    clearAudioUrl()
    setStateBoth('completed')
    setMessage(result.fallback
      ? 'Added to your notes. Original transcript kept — cleanup was unavailable.'
      : 'Added to your notes.')
    onTranscribed(refinedRef.current)
    if (timing) {
      logVoiceTiming(timing.mark('insert'))
      logVoiceTiming(timing.mark('total'))
    }
  }, [clearAudioUrl, onTranscribed, setStateBoth, showError])

  /** Re-refine the preserved raw transcript. Guarded so a double click cannot duplicate text. */
  const retryRefinement = useCallback(async () => {
    const raw = rawTranscriptRef.current.trim()
    if (!raw || !insertGuardRef.current.canInsert()) { showError(NO_SPEECH_MESSAGE); return }
    // A watchdog firing earlier must not permanently block a deliberate retry.
    watchdogFiredRef.current = false
    setStateBoth('processing')
    setMessage('Refining your notes…')
    await finishWith(raw)
  }, [finishWith, setStateBoth, showError])

  const start = useCallback(async () => {
    if (stateRef.current === 'recording' || stateRef.current === 'processing') return
    finishingRef.current = false
    watchdogFiredRef.current = false
    insertGuardRef.current.reset()
    rawTranscriptRef.current = ''
    refinedRef.current = ''
    finalTextRef.current = ''
    clipRef.current = null
    clearAudioUrl()
    setMessage('')

    const md = navigator.mediaDevices
    const MR = typeof window !== 'undefined' ? window.MediaRecorder : undefined
    if (!md?.getUserMedia || !MR) {
      fail('This browser cannot record audio. Type your notes instead — nothing you have written is affected.')
      return
    }

    setStateBoth('processing')
    try {
      const stream = await md.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []
      clipResolveRef.current = null
      clipPromiseRef.current = new Promise<Blob | null>(resolve => { clipResolveRef.current = resolve })

      const recorder = new MR(stream)
      recorder.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data) }
      recorder.onstop = () => {
        const clip = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        clipRef.current = clip
        const resolve = clipResolveRef.current
        clipResolveRef.current = null
        resolve?.(clip)
      }
      recorderRef.current = recorder
      recorder.start()
      startLevel(stream)
    } catch {
      fail('Microphone permission was denied. Type your notes instead — nothing you have written is affected.')
      return
    }

    const Ctor = getSpeechRecognition()
    if (!Ctor) {
      setStateBoth('recording')
      setMessage('Recording. Speech-to-text fallback is not supported in this browser — the recording will be transcribed on release.')
      startTimer()
      return
    }

    try {
      const rec = new Ctor()
      rec.continuous = true
      rec.interimResults = true
      rec.lang = 'en-US'
      rec.onresult = (e: any) => {
        let final = ''
        let interim = ''
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]
          if (r.isFinal) final += r[0].transcript
          else interim += r[0].transcript
        }
        if (final) {
          finalTextRef.current += `${final} `
          setMessage(`Recording… ${interim.trim() || finalTextRef.current.trim().slice(-60)}`)
        }
      }
      rec.onerror = (e: any) => {
        const code = e?.error
        if (code === 'no-speech' || code === 'aborted') return
        // Keep recording: OpenAI transcription remains available on release.
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setMessage('Recording… browser speech fallback is blocked; the recording will still be transcribed on release.')
        }
      }
      rec.onend = () => { /* finalisation happens after the audio blob is ready */ }
      rec.start()
      recognitionRef.current = rec
      setStateBoth('recording')
      setMessage('Recording…')
      startTimer()
    } catch {
      setStateBoth('recording')
      setMessage('Recording. OpenAI transcription will run on release.')
      startTimer()
    }
  }, [clearAudioUrl, fail, setStateBoth, startLevel, startTimer])

  const stop = useCallback(() => {
    if (stateRef.current !== 'recording') return
    const timing = createVoiceTiming()
    clearTimer()
    const rec = recognitionRef.current
    recognitionRef.current = null

    try { recorderRef.current?.stop() } catch { /* not started */ }
    recorderRef.current = null
    stopTracks()
    stopLevel()
    if (rec) {
      try { rec.onend = null; rec.onerror = null; rec.stop() } catch { /* already stopped */ }
    }

    setStateBoth('processing')
    setMessage('Transcribing…')

    const watchdog = createFinalizationWatchdog(() => {
      if (stateRef.current !== 'processing') return
      watchdogFiredRef.current = true
      logVoiceTiming(timing.mark('watchdog', 'error', 'finalize_deadline'))
      showError('Transcription is taking too long. Your recording is kept below — try again or type your notes.')
    })

    void (async () => {
      try {
        if (finishingRef.current) return
        finishingRef.current = true

        let clip: Blob | null = null
        try {
          clip = await Promise.race([
            clipPromiseRef.current ?? Promise.resolve<Blob | null>(null),
            new Promise<Blob | null>(resolve => setTimeout(() => resolve(null), 3000)),
          ])
        } catch { /* no clip available */ }
        logVoiceTiming(timing.mark('clip_ready', clip?.size ? 'ok' : 'error', clip?.size ? undefined : 'no_clip'))

        if (clip && clip.size > 0) {
          try {
            const raw = await transcribeAudio(clip, undefined, { onTiming: logVoiceTiming })
            await finishWith(raw, timing)
            return
          } catch (e) {
            // Fall through to the browser recogniser / recovery path.
            logVoiceTiming(timing.mark('transcribe_fallback', 'error', (e as { code?: string })?.code || 'transcribe_failed'))
          }
        }

        // Give late browser-speech results a brief moment, then use them as fallback.
        await new Promise<void>(resolve => setTimeout(resolve, 400))
        logVoiceTiming(timing.mark('browser_fallback_wait'))
        const fallback = finalTextRef.current.trim()
        if (fallback) await finishWith(fallback, timing)
        else {
          logVoiceTiming(timing.mark('failed', 'error', 'no_transcript'))
          showError('Transcription is unavailable right now. Your recording is kept below — try again or type your notes.')
        }
      } finally {
        watchdog.cancel()
      }
    })()
  }, [clearTimer, finishWith, setStateBoth, showError, stopLevel, stopTracks])

  const cancel = useCallback(() => {
    if (stateRef.current !== 'recording') return
    clearTimer()
    try { recognitionRef.current?.stop() } catch { /* not started */ }
    recognitionRef.current = null
    try { recorderRef.current?.stop() } catch { /* not started */ }
    recorderRef.current = null
    stopTracks()
    stopLevel()
    setElapsed(0)
    setLevel(0)
    finalTextRef.current = ''
    rawTranscriptRef.current = ''
    insertGuardRef.current.reset()
    watchdogFiredRef.current = false
    clearAudioUrl()
    clipRef.current = null
    setMessage('')
    setStateBoth('idle')
  }, [clearAudioUrl, clearTimer, setStateBoth, stopLevel, stopTracks])

  const onOrbPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* noop */ }
    if (disabled || stateRef.current === 'processing' || stateRef.current === 'recording') return
    void start()
  }

  const onOrbPointerUp = () => {
    if (stateRef.current === 'recording') stop()
  }

  const onOrbPointerCancel = () => { cancel() }

  const onOrbKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    if (keyHoldRef.current) return
    keyHoldRef.current = true
    if (stateRef.current === 'recording' || stateRef.current === 'processing') return
    void start()
  }

  const onOrbKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    if (!keyHoldRef.current) return
    keyHoldRef.current = false
    if (stateRef.current === 'recording') stop()
  }

  const recording = state === 'recording'
  const busy = state === 'processing'

  const orbStyle: React.CSSProperties = {
    width: ORB_SIZE,
    height: ORB_SIZE,
    borderRadius: 9999,
    background:
      state === 'recording'
        ? 'radial-gradient(circle at 32% 28%, rgba(239, 68, 68, 0.95) 0%, rgba(239, 68, 68, 0.4) 45%, rgba(239, 68, 68, 0.12) 100%)'
        : 'radial-gradient(circle at 32% 28%, #4b5563 0%, #374151 45%, #1f2937 100%)',
    border: state === 'recording' ? '1px solid rgba(239, 68, 68, 0.65)' : '1px solid rgba(98, 98, 98, 0.35)',
    boxShadow:
      state === 'recording'
        ? '0 0 0 5px rgba(239, 68, 68, 0.16), 0 12px 30px rgba(239, 68, 68, 0.2)'
        : '0 8px 22px rgba(0, 0, 0, 0.45), inset 0 2px 8px rgba(255, 255, 255, 0.14)',
  }

  const statusEl = (() => {
    switch (state) {
      case 'recording':
        return (
          <div className="flex items-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-3 py-1.5" data-testid="voice-status">
            <span className="text-xs font-medium tabular-nums text-red-400" data-testid="voice-elapsed">{`${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`}</span>
            <span className="flex h-4 items-end gap-[2px]" aria-hidden="true">
              {[0.45, 0.7, 0.95, 0.6, 0.8].map((f, i) => (
                <span key={i} className="w-1 rounded-sm bg-red-400/70" style={{ height: Math.max(2, Math.round(level * f * 10)) }} />
              ))}
            </span>
            <button
              type="button"
              onClick={cancel}
              aria-label="Cancel recording"
              className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs font-medium text-gray-500 transition-colors hover:border-red-500/50 hover:text-red-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel
            </button>
          </div>
        )
      case 'processing':
        return (
          <p className="flex items-center gap-1.5 text-xs text-gray-500" data-testid="voice-status">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {message || 'Transcribing…'}
          </p>
        )
      case 'completed':
        return (
          <p className="flex items-center gap-1.5 text-xs text-green-500" data-testid="voice-status">
            <Check className="h-3.5 w-3.5 animate-none" aria-hidden="true" />
            Added to your notes.
          </p>
        )
      case 'error':
        return (
          <div className="flex flex-col gap-1.5 rounded-md border border-red-500/50 bg-red-500/10 px-2.5 py-1.5">
            <div className="flex items-center gap-2">
              <p className="text-xs leading-snug text-red-400" data-testid="voice-message">{message}</p>
              {rawTranscriptRef.current.trim() && insertGuardRef.current.canInsert() && (
                <button
                  type="button"
                  onClick={() => void retryRefinement()}
                  className="shrink-0 rounded-md border border-line px-2 py-1 text-xs font-medium text-gray-600 transition-colors hover:border-red-500/50 hover:text-red-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                >
                  Retry transcription
                </button>
              )}
            </div>
            {audioUrl && <audio controls src={audioUrl} aria-label="Original recording" className="h-8 w-full max-w-xs" />}
          </div>
        )
      default:
        return null
    }
  })()

  return (
    <div className="flex w-full flex-col items-center gap-2" data-voice-state={state}>
      <div className="flex items-center gap-3">
        <button
          type="button"
          data-testid="voice-orb"
          aria-label={recording ? 'Stop recording' : 'Hold to talk and record voice note'}
          onPointerDown={onOrbPointerDown}
          onPointerUp={onOrbPointerUp}
          onPointerCancel={onOrbPointerCancel}
          onKeyDown={onOrbKeyDown}
          onKeyUp={onOrbKeyUp}
          disabled={disabled || busy}
          className="relative inline-flex shrink-0 items-center justify-center rounded-full border bg-elevated text-gray-500 shadow-[0_8px_22px_rgba(0,0,0,0.45)] transition-[transform] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:cursor-not-allowed disabled:opacity-60"
          style={{ ...orbStyle, touchAction: 'none' }}
        >
          {busy ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" /> : recording ? <Square className="h-3 w-3" aria-hidden="true" /> : <Mic className="h-6 w-6" aria-hidden="true" />}
        </button>
        {state === 'idle' && (
          <div className="flex flex-col items-start gap-0.5">
            <p className="text-xs text-gray-500">Hold to talk</p>
            {onRequestTyping && (
              <button
                type="button"
                onClick={onRequestTyping}
                className="text-xs font-medium text-primary-500 underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              >
                or type
              </button>
            )}
          </div>
        )}
      </div>
      {statusEl}
    </div>
  )
}

export default VoiceNote
