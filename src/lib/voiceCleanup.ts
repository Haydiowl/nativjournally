import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseClient } from './supabase/client'
import { createVoiceTiming, makeTimingSink, type VoiceTimingSink } from './voiceTiming'

/**
 * Voice cleanup integration.
 *
 * Sends the raw speech transcript to the `cleanup-transcript` Supabase Edge
 * Function. On any failure it returns the raw transcript AND reports the
 * fallback so the UI never presents an uncleaned transcript as fully refined.
 */
export const VOICE_CLEANUP_FUNCTION_NAME = 'cleanup-transcript'
export const VOICE_CLEANUP_TIMEOUT_MS = 30_000

export interface CleanupOptions {
  timeoutMs?: number
  onTiming?: VoiceTimingSink
}

export interface CleanupResult {
  text: string
  /** True when no successful AI cleanup response was used. */
  fallback: boolean
  errorCode?: string
}

export const cleanupTranscriptDetailed = async (
  transcript: string,
  supabase?: SupabaseClient,
  options: CleanupOptions = {},
): Promise<CleanupResult> => {
  const timing = createVoiceTiming()
  const emit = makeTimingSink(options.onTiming)
  const trimmed = (transcript || '').trim()
  if (!trimmed) return { text: transcript, fallback: true, errorCode: 'empty_transcript' }

  const timeoutMs = options.timeoutMs ?? VOICE_CLEANUP_TIMEOUT_MS
  try {
    const client = supabase ?? getSupabaseClient()
    const { data, error } = await client.functions.invoke(VOICE_CLEANUP_FUNCTION_NAME, {
      body: { transcript: trimmed },
      timeout: timeoutMs,
    })
    if (error) {
      const status = (error as { status?: number })?.status
      const code = status ? `invoke_error_${status}` : 'invoke_error'
      emit(timing.mark('request', 'error', code))
      return { text: trimmed, fallback: true, errorCode: code }
    }

    const payload = data as { cleaned_text?: string; fallback?: boolean; error?: string } | null
    const cleaned = typeof payload?.cleaned_text === 'string' ? payload.cleaned_text.trim() : ''
    const serverFallback = Boolean(payload?.fallback) || typeof payload?.error === 'string'
    const errorCode = typeof payload?.error === 'string' ? payload.error : serverFallback ? 'provider_fallback' : undefined
    const fallback = serverFallback || !cleaned
    emit(timing.mark('request', fallback ? 'error' : 'ok', fallback ? errorCode || 'no_cleaned_text' : undefined))
    return { text: cleaned || trimmed, fallback, ...(fallback ? { errorCode: errorCode || 'no_cleaned_text' } : {}) }
  } catch (e) {
    const code = timing.elapsedMs() >= timeoutMs - 50 ? 'cleanup_timeout' : 'cleanup_unavailable'
    emit(timing.mark('request', 'error', code))
    return { text: trimmed, fallback: true, errorCode: code }
  }
}

/** Backwards-compatible string API — callers that only need text keep working. */
export const cleanupTranscript = async (
  transcript: string,
  supabase?: SupabaseClient,
  options: CleanupOptions = {},
): Promise<string> => (await cleanupTranscriptDetailed(transcript, supabase, options)).text
