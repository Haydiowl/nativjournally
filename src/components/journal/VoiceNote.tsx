import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, Square, Loader2, RotateCcw, AlertTriangle, Check } from 'lucide-react'

export type VoiceNoteState = 'idle' | 'recording' | 'processing' | 'completed' | 'error'

interface VoiceNoteProps {
  /**
   * Called with the finished transcription. The host inserts it into the content
   * field via `insertText`, which appends — typed text is never replaced.
   */
  onTranscribed: (text: string) => void
  disabled?: boolean
}

/** Minimal shape of the browser SpeechRecognition API we rely on. */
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

const stateLabel: Record<VoiceNoteState, string> = {
  idle: 'Record a voice note',
  recording: 'Recording…',
  processing: 'Transcribing…',
  completed: 'Added to your notes',
  error: 'Voice note unavailable',
}

/**
 * Voice note for the journal (Phase 3 §4).
 *
 * Design rules taken straight from the brief:
 *  - Real capture only: `getUserMedia` + `MediaRecorder` for the recording, and
 *    the browser's own SpeechRecognition for transcription. Nothing is faked and
 *    no AI/transcription service is invented — the project has none, so the
 *    supported browser API is the honest approach.
 *  - Never destroys content: the transcript is handed to the host, which appends
 *    it. This component never touches the notes field itself.
 *  - Never silently loses anything: if capture or transcription fails, the
 *    recorded audio is kept in memory and the user is offered a download plus
 *    manual typing.
 *  - Clear state: idle / recording / processing / completed / error.
 */
const VoiceNote: React.FC<VoiceNoteProps> = ({ onTranscribed, disabled }) => {
  const [state, setState] = useState<VoiceNoteState>('idle')
  const [message, setMessage] = useState<string>('')
  const [elapsed, setElapsed] = useState(0)
  const [hasClip, setHasClip] = useState(false)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const clipRef = useRef<Blob | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const finalTextRef = useRef('')
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const stopTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
  }, [])

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  useEffect(() => () => {
    clearTimer()
    try { recognitionRef.current?.stop() } catch { /* not started */ }
    stopTracks()
  }, [clearTimer, stopTracks])

  const fail = useCallback((msg: string) => {
    setState('error')
    setMessage(msg)
    clearTimer()
    stopTracks()
  }, [clearTimer, stopTracks])

  const start = async () => {
    setMessage('')
    const md = navigator.mediaDevices
    const MR = typeof window !== 'undefined' ? window.MediaRecorder : undefined
    if (!md?.getUserMedia || !MR) {
      fail('This browser cannot record audio. Type your notes instead — nothing you have written is affected.')
      return
    }

    setState('processing')
    try {
      const stream = await md.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []

      const recorder = new MR(stream)
      recorder.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data) }
      recorder.onstop = () => {
        // Keep the clip: it is the user's recording and must not be thrown away.
        clipRef.current = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        setHasClip(true)
      }
      recorderRef.current = recorder
      recorder.start()
    } catch {
      fail('Microphone permission was denied. Type your notes instead — nothing you have written is affected.')
      return
    }

    // Transcription is best-effort and additive; recording still works without it.
    const Ctor = getSpeechRecognition()
    if (!Ctor) {
      setState('recording')
      setMessage('Recording. Speech-to-text is not supported in this browser, so type your notes below — the recording is kept.')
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
        fail(
          code === 'not-allowed' || code === 'service-not-allowed'
            ? 'Speech-to-text was blocked by the browser. Type your notes instead — nothing you have written is affected.'
            : `Speech-to-text failed (${code ?? 'unknown error'}). Your recording is kept below; type your notes instead.`,
        )
      }
      rec.onend = () => {
        // Finalising after an explicit stop is handled in stop().
      }
      rec.start()
      recognitionRef.current = rec
      setState('recording')
      setMessage('Recording…')
      startTimer()
    } catch {
      setState('recording')
      setMessage('Recording. Speech-to-text could not start, so type your notes below — the recording is kept.')
      startTimer()
    }
  }

  const startTimer = () => {
    setElapsed(0)
    clearTimer()
    timerRef.current = setInterval(() => setElapsed(e => e + 1), 1000)
  }

  const stop = () => {
    clearTimer()
    try { recorderRef.current?.stop() } catch { /* not started */ }
    recorderRef.current = null
    stopTracks()

    const rec = recognitionRef.current
    recognitionRef.current = null
    if (!rec) {
      // Recorded, but no transcription engine was available.
      setState('error')
      setMessage('Recording saved, but this browser cannot transcribe audio. Play it back and type your notes below.')
      return
    }

    setState('processing')
    setMessage('Transcribing…')
    // Give the engine a beat to emit its final result, then finish.
    rec.onend = () => finish()
    try { rec.stop() } catch { finish() }
    // Safety net: never hang in "processing" if the engine never fires onend.
    window.setTimeout(() => { if (recognitionRef.current === null) finish() }, 4000)
  }

  const finish = () => {
    const text = finalTextRef.current.trim()
    finalTextRef.current = ''
    if (text) {
      setState('completed')
      setMessage('Added to your notes.')
      onTranscribed(text)
    } else {
      setState('error')
      setMessage('No speech was detected, so nothing was inserted. Your recording is kept below — try again or type your notes.')
    }
  }

  const reset = () => {
    clearTimer()
    try { recognitionRef.current?.stop() } catch { /* not started */ }
    recognitionRef.current = null
    stopTracks()
    recorderRef.current = null
    chunksRef.current = []
    clipRef.current = null
    setHasClip(false)
    setElapsed(0)
    setMessage('')
    setState('idle')
  }

  const downloadClip = () => {
    const clip = clipRef.current
    if (!clip) return
    const url = URL.createObjectURL(clip)
    const a = document.createElement('a')
    a.href = url
    a.download = 'voice-note.webm'
    a.click()
    URL.revokeObjectURL(url)
  }

  const recording = state === 'recording'
  const busy = state === 'processing'
  const tone =
    state === 'error'
      ? 'border-red-500/50 bg-red-500/10 text-red-400'
      : recording
        ? 'border-red-500/60 bg-red-500/10 text-red-400'
        : state === 'completed'
          ? 'border-green-600/50 bg-green-600/10 text-green-500'
          : 'border-line bg-elevated text-gray-500'

  return (
    <div className="rounded-lg border border-line bg-panel p-3" data-voice-state={state}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled || busy}
          onClick={recording ? stop : start}
          aria-label={recording ? 'Stop recording' : 'Record voice note'}
          data-testid="voice-record"
          className={[
            'inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-50',
            recording
              ? 'bg-red-600 text-white hover:bg-red-500'
              : 'border border-line bg-elevated text-gray-900 hover:border-gray-400',
          ].join(' ')}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : recording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          {recording ? 'Stop' : busy ? 'Processing…' : 'Record'}
        </button>

        <span className="flex items-center gap-1.5 text-xs" role="status" aria-live="polite">
          {state === 'error' && <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
          {state === 'completed' && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
          <span className="font-medium">{stateLabel[state]}</span>
          {recording && <span className="tabular-nums text-gray-400">{`0:${String(elapsed).padStart(2, '0')}`}</span>}
        </span>

        {(recording || busy || state === 'completed') && (
          <button
            type="button"
            onClick={reset}
            aria-label="Reset voice note"
            className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-xs text-gray-500 transition-colors hover:bg-elevated hover:text-gray-900"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
        )}

        {hasClip && (
          <button
            type="button"
            onClick={downloadClip}
            className="inline-flex h-9 items-center rounded-md px-2 text-xs text-gray-500 underline-offset-2 transition-colors hover:text-gray-900 hover:underline"
          >
            Download recording
          </button>
        )}
      </div>

      {message && (
        <p className={`mt-2 rounded-md border px-2.5 py-1.5 text-xs leading-snug ${tone}`} data-testid="voice-message">
          {message}
        </p>
      )}
    </div>
  )
}

export default VoiceNote