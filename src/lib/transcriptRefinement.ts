import type { SupabaseClient } from '@supabase/supabase-js'
import { cleanupTranscriptDetailed, type CleanupResult } from './voiceCleanup'
import { normalizeTradingTerms } from './tradingVocabulary'
import type { VoiceTimingSink } from './voiceTiming'

/**
 * Raw → refined transcript pipeline.
 *
 * The raw transcript is never mutated: this function returns a new value and
 * falls back to the (normalised) raw transcript on any refinement failure,
 * reporting that fallback so the UI can be honest about what was inserted.
 */
export interface RefineOptions {
  supabase?: SupabaseClient
  /** Bounded cleanup deadline; falls back to the raw transcript when exceeded. */
  timeoutMs?: number
  onTiming?: VoiceTimingSink
  /** Test seam: inject a cleanup implementation without changing production code. */
  cleanup?: (raw: string) => Promise<string>
}

export interface RefineResult {
  text: string
  fallback: boolean
  errorCode?: string
}

export const refineTranscriptDetailed = async (raw: string, options: RefineOptions = {}): Promise<RefineResult> => {
  const original = (raw || '').trim()
  if (!original) return { text: original, fallback: true, errorCode: 'empty_transcript' }

  let cleanup: CleanupResult = { text: original, fallback: false }
  try {
    cleanup = options.cleanup
      ? { text: await options.cleanup(original), fallback: false }
      : await cleanupTranscriptDetailed(original, options.supabase, {
        timeoutMs: options.timeoutMs,
        onTiming: options.onTiming,
      })
  } catch {
    cleanup = { text: original, fallback: true, errorCode: 'cleanup_failed' }
  }

  const candidate = normalizeTradingTerms((cleanup.text || '').trim())
  const rawFallback = normalizeTradingTerms(original)
  const text = candidate || rawFallback || original
  return {
    text,
    fallback: cleanup.fallback || !candidate,
    ...(cleanup.errorCode ? { errorCode: cleanup.errorCode } : {}),
  }
}

/** Backwards-compatible string API used by existing callers and tests. */
export const refineTranscript = async (raw: string, options: RefineOptions = {}): Promise<string> =>
  (await refineTranscriptDetailed(raw, options)).text
