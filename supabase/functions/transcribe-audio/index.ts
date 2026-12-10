/**
 * Supabase Edge Function: transcribe-audio
 *
 * Secure server-side OpenAI file transcription for Monovise voice journaling.
 * - Authenticates the caller with the same user-JWT contract as cleanup-transcript.
 * - Accepts multipart/form-data `{ audio: File }` (max 25 MB, supported formats).
 * - Calls POST https://api.openai.com/v1/audio/transcriptions with `gpt-transcribe`
 *   and prompt/keyword hints from the shared trading vocabulary.
 * - Returns `{ ok: true, text }`. The client keeps this as the RAW transcript;
 *   refinement is a separate stage.
 *
 * Required runtime secret: `OPENAI_API_KEY` (never exposed to the browser).
 */
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { verifyUserToken, extractBearerToken, AuthError } from '../_shared/verifyUserToken.ts'
import { TRANSCRIPTION_PROMPT, TRANSCRIPTION_KEYWORDS } from '../_shared/tradingVocabulary.ts'

const MODEL = 'gpt-transcribe'
const MAX_AUDIO_BYTES = 25 * 1024 * 1024
const OPENAI_TIMEOUT_MS = 60_000
const ALLOWED_MIME = new Set([
  'audio/webm', 'audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp3',
  'audio/mp4', 'audio/x-m4a', 'audio/ogg', 'audio/flac', 'audio/mpga',
])
const ALLOWED_EXT = new Set(['webm', 'wav', 'mp3', 'mp4', 'm4a', 'ogg', 'flac', 'mpeg', 'mpga'])

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** Duration/status only — never audio, transcripts, tokens or personal data. */
const timingLog = (stage: string, startedAt: number, status: 'ok' | 'error', errorCode?: string) => {
  console.log('[MONOVISE-VOICE-TIMING]', JSON.stringify({
    function: 'transcribe-audio',
    stage,
    duration_ms: Math.max(0, Date.now() - startedAt),
    status,
    ...(errorCode ? { error_code: errorCode } : {}),
  }))
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
        'access-control-allow-methods': 'POST, OPTIONS',
      },
    })
  }
  if (req.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)

  const startedAt = Date.now()
  try {
    await verifyUserToken(extractBearerToken(req))
    timingLog('auth', startedAt, 'ok')

    const contentType = req.headers.get('content-type') || ''
    if (!contentType.toLowerCase().includes('multipart/form-data')) {
      return json({ ok: false, error: 'invalid_request' }, 400)
    }

    const form = await req.formData().catch(() => null)
    const audio = form?.get('audio')
    if (!(audio instanceof File)) return json({ ok: false, error: 'invalid_audio' }, 400)
    if (audio.size === 0) return json({ ok: false, error: 'invalid_audio' }, 400)
    if (audio.size > MAX_AUDIO_BYTES) return json({ ok: false, error: 'audio_too_large' }, 413)

    const mime = (audio.type || '').split(';')[0].trim().toLowerCase()
    const ext = (audio.name.split('.').pop() || '').toLowerCase()
    if (!ALLOWED_MIME.has(mime) && !ALLOWED_EXT.has(ext)) {
      timingLog('validate', startedAt, 'error', 'unsupported_audio_format')
      return json({ ok: false, error: 'unsupported_audio_format' }, 415)
    }
    timingLog('validate', startedAt, 'ok')

    const openaiKey = Deno.env.get('OPENAI_API_KEY') || ''
    if (!openaiKey) return json({ ok: false, error: 'transcription_unconfigured' }, 503)

    const payload = new FormData()
    const fileName = `voice-note.${ALLOWED_EXT.has(ext) ? ext : 'webm'}`
    payload.append('file', new File([audio], fileName, { type: mime || 'audio/webm' }))
    payload.append('model', MODEL)
    payload.append('prompt', TRANSCRIPTION_PROMPT)
    payload.append('languages[]', 'en')
    for (const keyword of TRANSCRIPTION_KEYWORDS) payload.append('keywords[]', keyword)

    const providerStart = Date.now()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS)
    let response: Response
    try {
      response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { authorization: `Bearer ${openaiKey}` },
        body: payload,
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timeout)
    }
    timingLog('provider', providerStart, response.ok ? 'ok' : 'error', response.ok ? undefined : `provider_status_${response.status}`)

    if (!response.ok) {
      // Do not echo provider bodies: they may contain request metadata.
      if (response.status === 429) return json({ ok: false, error: 'rate_limited' }, 429)
      if (response.status === 400 || response.status === 415 || response.status === 422) {
        return json({ ok: false, error: 'invalid_audio' }, 400)
      }
      if (response.status === 401 || response.status === 403) {
        return json({ ok: false, error: 'provider_auth_error' }, 502)
      }
      return json({ ok: false, error: 'provider_error' }, 502)
    }

    const data = await response.json().catch(() => null)
    const text = typeof data?.text === 'string' ? data.text.trim() : ''
    if (!text) {
      timingLog('parse', startedAt, 'error', 'empty_transcript')
      return json({ ok: false, error: 'empty_transcript' }, 422)
    }
    timingLog('total', startedAt, 'ok')
    return json({ ok: true, text })
  } catch (e) {
    const code = e instanceof AuthError ? e.code : 'transcription_failed'
    timingLog('failed', startedAt, 'error', code)
    if (e instanceof AuthError) return json({ ok: false, error: e.code, message: e.message }, e.status)
    return json({ ok: false, error: 'transcription_failed', message: 'Transcription failed.' }, 500)
  }
}

serve(handler)
