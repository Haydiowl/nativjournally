import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseClient } from './supabase/client'
import { createVoiceTiming, makeTimingSink, type VoiceTimingSink } from './voiceTiming'

/** Server-side OpenAI transcription edge function. */
export const TRANSCRIBE_FUNCTION_NAME = 'transcribe-audio'
/** Slightly above the edge function's own 60 s provider deadline. */
export const VOICE_TRANSCRIBE_TIMEOUT_MS = 75_000
const MAX_AUDIO_BYTES = 25 * 1024 * 1024

export class TranscriptionError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'TranscriptionError'
    this.code = code
  }
}

export interface TranscribeOptions {
  timeoutMs?: number
  onTiming?: VoiceTimingSink
}

const extensionForMime = (mime: string): string => {
  const normalized = (mime || '').split(';')[0].trim().toLowerCase()
  if (normalized.includes('webm')) return 'webm'
  if (normalized.includes('mp4')) return 'm4a'
  if (normalized.includes('mpeg') || normalized.includes('mp3')) return 'mp3'
  if (normalized.includes('ogg')) return 'ogg'
  if (normalized.includes('wav')) return 'wav'
  if (normalized.includes('flac')) return 'flac'
  return 'webm'
}

/**
 * Upload a recorded audio blob for OpenAI transcription.
 * A bounded deadline prevents a stalled request from holding the UI for the
 * browser's default (multi-minute) network timeout. The caller can fall back
 * to the browser recogniser or the retained recording without losing audio.
 */
export const transcribeAudio = async (
  blob: Blob,
  supabase?: SupabaseClient,
  options: TranscribeOptions = {},
): Promise<string> => {
  const timing = createVoiceTiming()
  const emit = makeTimingSink(options.onTiming)
  const timeoutMs = options.timeoutMs ?? VOICE_TRANSCRIBE_TIMEOUT_MS

  if (!blob || blob.size === 0) {
    emit(timing.mark('validate', 'error', 'empty_audio'))
    throw new TranscriptionError('empty_audio', 'The recording is empty.')
  }
  if (blob.size > MAX_AUDIO_BYTES) {
    emit(timing.mark('validate', 'error', 'audio_too_large'))
    throw new TranscriptionError('audio_too_large', 'The recording is too large to transcribe.')
  }
  emit(timing.mark('validate'))

  const form = new FormData()
  form.append('audio', blob, `voice-note.${extensionForMime(blob.type)}`)

  let data: unknown
  let error: unknown
  try {
    const client = supabase ?? getSupabaseClient()
    const result = await client.functions.invoke(TRANSCRIBE_FUNCTION_NAME, { body: form, timeout: timeoutMs })
    data = result.data
    error = result.error
    emit(timing.mark('request', error ? 'error' : 'ok', error ? 'invoke_error' : undefined))
  } catch (e) {
    const timedOut = timing.elapsedMs() >= timeoutMs - 50
    const code = timedOut ? 'transcription_timeout' : 'transcription_unavailable'
    emit(timing.mark('request', 'error', code))
    throw new TranscriptionError(code, (e as Error)?.message || 'Transcription service unavailable.')
  }

  if (error) {
    const status = (error as { status?: number })?.status
    const code = status === 429 ? 'rate_limited' : status === 401 || status === 403 ? 'unauthenticated' : 'transcription_failed'
    throw new TranscriptionError(code, 'Transcription service rejected the request.')
  }

  const body = data as { ok?: boolean; text?: string; error?: string } | null
  const text = typeof body?.text === 'string' ? body.text.trim() : ''
  if (!body?.ok || !text) {
    emit(timing.mark('parse', 'error', body?.error || 'empty_transcript'))
    throw new TranscriptionError(body?.error || 'empty_transcript', 'No transcript was returned for this recording.')
  }
  emit(timing.mark('parse'))
  return text
}
