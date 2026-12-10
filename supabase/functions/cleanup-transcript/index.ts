/**
 * Supabase Edge Function: cleanup-transcript
 *
 * Phase 2/3 implementation of the approved AI cleanup design for the
 * Monovise voice journaling experience.
 *
 * - Authenticates the caller via Supabase user JWT (ES256/HS256, shared module).
 * - Accepts `{ transcript: string }`.
 * - Calls OpenAI `gpt-4o-mini` with a speech-cleanup system prompt.
 * - Returns `{ ok: true, cleaned_text }`.
 * - Falls back to the original transcript when the provider is unavailable or
 *   returns unusable output — never fabricate a cleaned result.
 *
 * Required runtime secret: `OPENAI_API_KEY` (Supabase Edge Function secrets).
 * No database schema change is required.
 */

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { verifyUserToken, extractBearerToken, AuthError } from '../_shared/verifyUserToken.ts'
import { CURRENCY_PAIRS, TRADING_TERMS } from '../_shared/tradingVocabulary.ts'

const CLEANUP_SYSTEM_PROMPT = [
  'You are a speech-transcript refinement assistant for a private trading journal. The user is reflecting on their own trades — never give trading advice or change their opinion.',
  'Produce clean, natural, readable journal text from the raw transcript. Keep the speaker’s conversational voice, including Nigerian English phrasing.',
  'Add punctuation that follows meaning (full stops, commas, question marks, apostrophes and colons where they help). Use capital letters for sentence starts, "I", proper nouns and recognised symbols. Split long speech into short paragraphs separated by a blank line.',
  'Correct obvious grammar mistakes and clear spelling or recognition errors only when the surrounding context strongly supports the correction. Examples: "more discipline" in "I need to become more discipline" means "more disciplined"; a corrupted word between "these two" and "were correlated" that follows two named pairs is likely "pairs". Apply such corrections only from context — never invent a currency pair, price, outcome or trade detail that the raw transcript does not support.',
  'Recognise common speech-to-text errors in trading reflections when the context is clear: "GBP gpy" beside USDJPY in a trade reflection means GBPJPY; "field of missing out" means "fear of missing out" (FOMO); "beating" in that phrase means "battling". Fix subject-verb agreement and tense ("those has a result of my emotional States" → "those losses were a result of my emotional state") using words already present in the transcript. Describe "two losses" as "two losing trades" only when the raw text clearly refers to trades.',
  'Keep first-person language and a natural conversational tone. Do not turn a casual reflection into formal or corporate writing, and never add trading advice, judgements or unspoken events.',
  'Remove filler words such as "um", "uh" and "you know" when they add no meaning. Remove accidental repeated words and resolve false starts or spoken self-corrections by keeping the speaker’s final wording. Preserve intentional emphasis and meaningful hesitation, apologies and uncertainty.',
  `Recognise trading language in context. Currency pairs: ${CURRENCY_PAIRS.join(', ')}. Abbreviations: FOMO (fear of missing out), BOS (break of structure), CHOCH, SFP (swing failure pattern), FVG, R:R. Terms: ${TRADING_TERMS.join(', ')}. Include emotional trading, revenge trading, overtrading and trading discipline when the speaker describes them. Letter-by-letter speech can be a symbol (for example "C A D J P Y" → CADJPY), but only when the trading context supports it. Never invent a pair or abbreviation that was not spoken.`,
  'CRITICAL — preserve meaning exactly. Never flip positive to negative or negative to positive; never change can to cannot, did to did not, profitable to unprofitable, buy to sell, long to short, entry to exit, or winning to losing. Never change any number, price, percentage, currency pair, date, quantity or financial amount. Preserve questions, doubts, opinions and personal reflections.',
  'When a phrase is genuinely unclear, keep the closest wording actually present in the raw transcript. Do not complete an unclear thought using assumptions and do not add unspoken events, outcomes or explanations.',
  'Ambiguous ticker-like tokens must stay as spoken unless the surrounding words make the intended supported pair unambiguous. Never guess a pair from similarity alone — an unrecognised token is not evidence for a different instrument.',
  'Return only the refined transcript as plain text in the structured field — no commentary, labels or Markdown.',
].join('\n')

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** Duration/status only — never audio, transcripts, tokens or personal data. */
const CLEANUP_PROVIDER_TIMEOUT_MS = 25_000
const timingLog = (stage: string, startedAt: number, status: 'ok' | 'error', errorCode?: string) => {
  console.log('[MONOVISE-VOICE-TIMING]', JSON.stringify({
    function: 'cleanup-transcript',
    stage,
    duration_ms: Math.max(0, Date.now() - startedAt),
    status,
    ...(errorCode ? { error_code: errorCode } : {}),
  }))
}

const handler = async (req: Request): Promise<Response> => {
  const method = req.method
  if (method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
        'access-control-allow-methods': 'POST, OPTIONS',
      },
    })
  }
  if (method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)

  const startedAt = Date.now()
  const token = extractBearerToken(req)
  try {
    const auth = await verifyUserToken(token)
    timingLog('auth', startedAt, 'ok')
    const userId = auth.userId ?? null
    void userId // user context validated; provider call uses server-held secret

    const body = await req.json().catch(() => null)
    const transcript = body && typeof body === 'object' ? (body as Record<string, unknown>).transcript : null
    if (typeof transcript !== 'string' || transcript.trim().length === 0) {
      timingLog('validate', startedAt, 'error', 'invalid_transcript')
      return json({ ok: false, error: 'invalid_transcript' }, 400)
    }
    timingLog('validate', startedAt, 'ok')

    const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || ''
    const openaiKey = Deno.env.get('OPENAI_API_KEY') || ''
    if (!supabaseUrl || !anonKey || !openaiKey) {
      // Cleanup provider not configured: signal fallback to the caller.
      return json({ ok: true, cleaned_text: transcript, error: 'cleanup_unconfigured', fallback: true })
    }

    const supabase = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } })

    const providerStart = Date.now()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), CLEANUP_PROVIDER_TIMEOUT_MS)
    let completion: Response
    try {
      completion = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${openaiKey}` },
        signal: controller.signal,
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0.2,
          max_tokens: 1024,
          messages: [
            { role: 'system', content: CLEANUP_SYSTEM_PROMPT },
            { role: 'user', content: transcript },
          ],
        }),
      })
    } catch {
      // A stalled refinement must not block a valid raw transcript.
      timingLog('provider', providerStart, 'error', 'provider_timeout')
      return json({ ok: true, cleaned_text: transcript, error: 'provider_timeout', fallback: true })
    } finally {
      clearTimeout(timeout)
    }
    timingLog('provider', providerStart, completion.ok ? 'ok' : 'error', completion.ok ? undefined : `provider_status_${completion.status}`)

    if (!completion.ok) {
      return json({ ok: true, cleaned_text: transcript, error: 'provider_unavailable', fallback: true })
    }

    const data = await completion.json().catch(() => null)
    const cleaned: string = typeof data?.choices?.[0]?.message?.content === 'string' ? (data.choices[0].message.content as string).trim() : ''
    const cleanedText = cleaned || transcript
    timingLog('total', startedAt, 'ok')
    return json({ ok: true, cleaned_text: cleanedText })
  } catch (e) {
    const status = e instanceof AuthError ? e.status : 500
    const errorCode = e instanceof AuthError ? e.code : 'cleanup_failed'
    return json({ ok: false, error: errorCode, message: (e as Error).message || 'Cleanup failed' }, status)
  }
}

serve(handler)
