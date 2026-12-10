import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseClient } from './supabase/client'
import { createVoiceTiming, makeTimingSink, type VoiceTimingSink } from './voiceTiming'

/**
 * Voice cleanup integration.
 *
 * Sends the raw speech transcript to the `cleanup-transcript` Supabase Edge
 * Function and returns the cleaned text. Falls back to the raw transcript when
 * the function errors, times out, is unconfigured, or returns no cleaned text.
 */
export const VOICE_CLEANUP_FUNCTION_NAME = 'cleanup-transcript'
export const VOICE_CLEANUP_TIMEOUT_MS = 30_000

export interface CleanupOptions {
  timeoutMs?: number
  onTiming?: VoiceTimingSink
}

export const cleanupTranscript = async (
  transcript: string,
  supabase?: SupabaseClient,
  options: CleanupOptions = {},
): Promise<string> => {
  const timing = createVoiceTiming()
  const emit = makeTimingSink(options.onTiming)
  const trimmed = (transcript || '').trim()
  if (!trimmed) return transcript

  const timeoutMs = options.timeoutMs ?? VOICE_CLEANUP_TIMEOUT_MS
  try {
    const client = supabase ?? getSupabaseClient()
    const { data, error } = await client.functions.invoke(VOICE_CLEANUP_FUNCTION_NAME, {
      body: { transcript: trimmed },
      timeout: timeoutMs,
    })
    if (error || !data?.cleaned_text) {
      emit(timing.mark('request', 'error', (error as { status?: number })?.status ? 'invoke_error' : 'no_cleaned_text'))
      return trimmed
    }
    const cleaned = typeof data.cleaned_text === 'string' ? data.cleaned_text.trim() : ''
    emit(timing.mark('request'))
    return cleaned || trimmed
  } catch (e) {
    const code = timing.elapsedMs() >= timeoutMs - 50 ? 'cleanup_timeout' : 'cleanup_unavailable'
    emit(timing.mark('request', 'error', code))
    return trimmed
  }
}
