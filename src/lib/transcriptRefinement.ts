import type { SupabaseClient } from '@supabase/supabase-js'
import { cleanupTranscript } from './voiceCleanup'
import { normalizeTradingTerms } from './tradingVocabulary'
import type { VoiceTimingSink } from './voiceTiming'

/**
 * Raw → refined transcript pipeline.
 *
 * The raw transcript is never mutated: this function returns a new string and
 * falls back to the (normalised) raw transcript on any refinement failure.
 */
export interface RefineOptions {
  supabase?: SupabaseClient
  /** Bounded cleanup deadline; falls back to the raw transcript when exceeded. */
  timeoutMs?: number
  onTiming?: VoiceTimingSink
  /** Test seam: inject a cleanup implementation without changing production code. */
  cleanup?: (raw: string) => Promise<string>
}

export const refineTranscript = async (raw: string, options: RefineOptions = {}): Promise<string> => {
  const original = (raw || '').trim()
  if (!original) return original

  let candidate = original
  try {
    candidate = options.cleanup
      ? await options.cleanup(original)
      : await cleanupTranscript(original, options.supabase, {
        timeoutMs: options.timeoutMs,
        onTiming: options.onTiming,
      })
  } catch {
    // Cleanup is optional: a valid raw transcript must still be insertable.
    candidate = original
  }

  const refined = normalizeTradingTerms((candidate || '').trim())
  return refined || normalizeTradingTerms(original) || original
}
