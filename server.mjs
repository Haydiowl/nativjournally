/**
 * Minimal production server for nativJournal.
 *
 * - Serves the static Vite build in ./dist
 * - Exposes POST /api/extract-trade, which forwards a chart screenshot to
 *   a vision-capable model via the OpenRouter unified API
 *   (https://openrouter.ai/api/v1) and returns normalized trade fields.
 *
 * The provider secret key lives ONLY in the OPENROUTER_API_KEY environment
 * variable on this server. It is never sent to, or readable by, the browser.
 *
 * Run:  OPENROUTER_API_KEY=sk-or-... node server.mjs   (PORT defaults to 3000)
 */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(__dirname, 'dist')
const PORT = Number(process.env.PORT || 3000)

// Minimal .env loader (no dependency): untracked local file only.
try {
  const envRaw = fs.readFileSync(path.join(__dirname, '.env'), 'utf8')
  for (const line of envRaw.split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (m && process.env[m[1]] === undefined) {
      let v = m[2]
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
      process.env[m[1]] = v
    }
  }
} catch {
  // No local .env — environment variables still apply.
}

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || ''
// Single router slug — OpenRouter itself selects an eligible free vision
// model. Do NOT maintain a manual list of free models here.
const OPENROUTER_MODEL = (process.env.OPENROUTER_MODEL || 'openrouter/free').trim() || 'openrouter/free'
const OPENROUTER_TIMEOUT_MS = 180000
const RETRY_DELAY_MS = 2000
const MAX_BODY_BYTES = 8 * 1024 * 1024

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
}

const EXTRACTION_PROMPT = `Extract the trade shown in this chart screenshot. The image is the source of truth: copy only what is visibly written, and use null for anything you cannot read. Never guess.

symbol: the instrument of the active chart or position, copied exactly as written (for example EURUSD, XAUUSD, GBPJPY, BTCUSD, NAS100, US30). Keep any "/" shown. Do not replace it with a general word such as GOLD or FOREX. null if unreadable.
direction: "BUY" for Long or Buy, "SELL" for Short or Sell, else null.
prices: if a position tool shows Entry, Stop and Target, copy those three labels. Copy every digit shown, including the last decimal. Ignore numbers that belong to other panels, axis ticks or other instruments.
currentPrice: the live market price, usually a coloured tag on the right-hand price axis or the last candle's close label. It is a separate number from Entry, Stop and Target, and it is never the entry. Copy it when it is legible; use null when it is not.
timeframe, position size, order type, risk/reward, risk, reward, date, P&L: copy only if written.

Return JSON only, with no explanation and no markdown. Numbers are JSON numbers or null.
{"symbol":string|null,"direction":"BUY"|"SELL"|null,"entry":number|null,"stopLoss":number|null,"takeProfit":number|null,"currentPrice":number|null,"exit":number|null,"timeframe":string|null,"tradeDate":"YYYY-MM-DD"|null,"positionSize":number|null,"orderType":string|null,"riskReward":number|null,"riskAmount":number|null,"rewardAmount":number|null,"pnl":number|null,"notes":string|null,"confidence":number|null,"extractionWarnings":string[]}`

// Second and final attempt. Kept short on purpose: brevity is what makes the
// routed free model answer with JSON instead of refusing or rambling.
const RETRY_PROMPT = `Read the trade values in this image and answer with JSON only - no explanation, no markdown, no code fence.
Copy the exact digits shown, including the last decimal. currentPrice is the live market price shown as a tag on the right-hand price axis; it is not the entry. Use null when a value is not shown. Never guess.
{"symbol":string|null,"direction":"BUY"|"SELL"|null,"entry":number|null,"stopLoss":number|null,"takeProfit":number|null,"currentPrice":number|null,"exit":number|null,"timeframe":string|null,"tradeDate":"YYYY-MM-DD"|null,"positionSize":number|null,"orderType":string|null,"riskReward":number|null,"riskAmount":number|null,"rewardAmount":number|null,"pnl":number|null,"notes":string|null,"confidence":number|null,"extractionWarnings":string[]}`

// Targeted re-read of an upscaled price-label crop. Minimal on purpose: it only
// has to transcribe the numbers in front of it.
const VERIFY_PROMPT = `Read the labelled prices in this image. Return JSON only, no explanation, no markdown.
Use the exact digits shown, including the final decimal. Use null when a value is not shown. Never guess.
{"symbol":string|null,"entry":number|null,"stopLoss":number|null,"takeProfit":number|null,"currentPrice":number|null}`

const sendJson = (res, status, obj) => {
  const body = JSON.stringify(obj)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(body)
}

const readBody = (req, res) =>
  new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', chunk => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Image payload exceeds the 8 MB limit.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })

const sanitizeExtraction = (raw) => {
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const str = v => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, 500) : null)
  // LONG/BUY and SHORT/SELL are exact synonyms. Mapping them is lossless
  // normalization of what the model read, not a correction or a guess, so a
  // tool labelled "Long Position" is not thrown away as unreadable.
  const dirRaw = typeof raw.direction === 'string' ? raw.direction.trim().toUpperCase() : ''
  const dir = dirRaw === 'BUY' || dirRaw === 'LONG' ? 'BUY' : dirRaw === 'SELL' || dirRaw === 'SHORT' ? 'SELL' : null
  const warnings = Array.isArray(raw.extractionWarnings)
    ? raw.extractionWarnings.filter(w => typeof w === 'string').map(w => w.slice(0, 300))
    : []
  return {
    symbol: str(raw.symbol),
    direction: dir,
    entry: num(raw.entry),
    exit: num(raw.exit),
    stopLoss: num(raw.stopLoss),
    takeProfit: num(raw.takeProfit),
    currentPrice: num(raw.currentPrice),
    timeframe: str(raw.timeframe),
    tradeDate: typeof raw.tradeDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.tradeDate) ? raw.tradeDate : null,
    positionSize: num(raw.positionSize),
    orderType: str(raw.orderType),
    pnl: num(raw.pnl),
    riskReward: num(raw.riskReward),
    riskAmount: num(raw.riskAmount),
    rewardAmount: num(raw.rewardAmount),
    notes: str(raw.notes),
    confidence: typeof raw.confidence === 'number' ? Math.min(100, Math.max(0, raw.confidence)) : null,
    extractionWarnings: warnings,
  }
}

const extractWithProvider = async (imageDataUrl, clientSignal) => {
  const match = imageDataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/)
  if (!match) {
    const err = new Error('Unsupported image encoding.')
    err.code = 'INVALID_REQUEST'
    throw err
  }
  if (clientSignal?.aborted) {
    const err = new Error('Extraction cancelled by the user.')
    err.code = 'CANCELLED'
    throw err
  }
  const [, mimeType, base64] = match
  // ONE retry, ever. The budget is deliberately shared: a retry is spent on the
  // first retryable outcome (an unusable response, or a transient provider
  // fault) and never compounded, so a single user action costs at most two
  // upstream calls. Quota, auth and bad requests fail immediately — retrying
  // them cannot succeed.
  let lastError = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) {
      await new Promise(res => setTimeout(res, RETRY_DELAY_MS))
    }
    if (clientSignal?.aborted) {
      const err = new Error('Extraction cancelled by the user.')
      err.code = 'CANCELLED'
      throw err
    }
    try {
      // The retry uses the short, explicitly-JSON prompt: long instruction
      // blocks are what provoke refusals and prose from the routed free model.
      const prompt = attempt === 0 ? EXTRACTION_PROMPT : RETRY_PROMPT
      const extraction = await attemptModel(OPENROUTER_MODEL, mimeType, base64, clientSignal, prompt)
      return { extraction, model: OPENROUTER_MODEL, attempts: attempt + 1 }
    } catch (e) {
      const retryable = e.code === 'INVALID_RESPONSE' || e.code === 'RATE_LIMITED' ||
        e.code === 'PROVIDER_UNAVAILABLE' || e.code === 'NETWORK_ERROR'
      if (!retryable) throw e
      lastError = e
    }
  }
  const err = new Error(
    lastError && lastError.code === 'INVALID_RESPONSE'
      ? 'The AI returned an unusable response twice. Try a clearer screenshot, or log the trade manually.'
      : 'AI extraction is temporarily unavailable. Please try again.'
  )
  err.code = lastError && lastError.code === 'INVALID_RESPONSE' ? 'INVALID_RESPONSE' : 'PROVIDER_UNAVAILABLE'
  err.cause = lastError
  throw err
}

/**
 * Pull a JSON object out of model text: direct parse, then fenced-block
 * parse. Anything else (prose, partial JSON, thinking traces) yields null,
 * which the caller turns into a controlled INVALID_RESPONSE — never an
 * unsafe brace scan that could extract incorrect values from prose.
 */
const extractJsonObject = (text) => {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  let parsed
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    return null
  }
  // A JSON array is valid JSON but is not an extraction — reject it so a
  // stray list can never become an all-null "successful" trade.
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  return parsed
}

/**
 * Decimal places exactly as the MODEL WROTE them.
 *
 * JSON.parse turns 1.16580 into the float 1.1658, destroying the evidence that
 * the model actually emitted five decimals. Reading the literals back out of the
 * raw response text keeps that evidence, which is what makes a trailing-digit
 * truncation detectable without ever guessing the missing digit.
 */
const readPriceLiterals = (text) => {
  const out = {}
  for (const key of ['entry', 'stopLoss', 'takeProfit', 'currentPrice', 'exit']) {
    const m = text.match(new RegExp(`"${key}"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`))
    if (!m) continue
    const dot = m[1].indexOf('.')
    out[key] = dot < 0 ? 0 : m[1].length - dot - 1
  }
  return out
}

/** The verbatim numeric text the model emitted, e.g. "1.16580". A trailing zero
 *  is invisible in the parsed float but is real evidence of what was read, so
 *  the review step shows it rather than silently normalising it away. */
const readPriceRaw = (text) => {
  const out = {}
  for (const key of ['entry', 'stopLoss', 'takeProfit', 'currentPrice']) {
    const m = text.match(new RegExp(`"${key}"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`))
    if (m) out[key] = m[1]
  }
  return out
}

/**
 * Decide whether a price-level re-read is warranted.
 *
 * The only signal used is decimal consistency BETWEEN the position levels: the
 * same widget prints all of them, so 1.17452 / 1.17890 / 1.1659 means the last
 * one was truncated somewhere between the image and the JSON. This is a
 * verification TRIGGER, never a user-facing verdict - it costs one extra call
 * only in that case, and it never changes a value by itself.
 */
const priceAmbiguity = (literals) => {
  const levels = ['entry', 'stopLoss', 'takeProfit']
    .filter(k => typeof literals[k] === 'number')
  if (levels.length < 2) return { needed: false, reason: null }
  const counts = levels.map(k => [k, literals[k]])
  const distinct = [...new Set(counts.map(([, n]) => n))]
  if (distinct.length <= 1) return { needed: false, reason: null }
  return {
    needed: true,
    reason: `Position levels were reported with mixed decimal precision (${counts.map(([k, n]) => `${k}: ${n}`).join(', ')}).`,
  }
}

/**
 * Inline copy of src/lib/extractionValidation.js (the server cannot import
 * browser modules). Keep both in sync. Returns warning strings.
 */
const validateExtraction = (ex) => {
  const warnings = []
  const { symbol, direction, entry, stopLoss, takeProfit, currentPrice, riskReward, riskAmount, rewardAmount, orderType } = ex

  const normalized = normalizeSymbol(symbol)
  if (!normalized) warnings.push(`Malformed symbol "${symbol === null ? 'null' : symbol}".`)

  const priceFields = [
    ['entry', entry],
    ['stopLoss', stopLoss],
    ['takeProfit', takeProfit],
    ['currentPrice', currentPrice],
  ]
  for (const [field, v] of priceFields) {
    if (v !== null && !(v > 0)) warnings.push(`${field} must be a positive number (got ${v}).`)
    else if (v !== null && v > 1e9) warnings.push(`${field} is implausibly large (${v}).`)
  }

  if (normalized) {
    const classMax = maxDecimalsFor(normalized)
    for (const [field, v] of priceFields) {
      if (v === null) continue
      // Sub-dollar instruments are conventionally quoted with more decimals
      // (XRPUSD 0.12345), so the 2-decimal class cap must not apply to them.
      const max = classMax === 2 && v > 0 && v < 1 ? 5 : classMax
      const d = String(v).split('.')[1]?.length ?? 0
      if (d > max) {
        warnings.push(`${field} has ${d} decimals; ${normalized} conventionally uses at most ${max}.`)
      }
    }
  }

  for (let i = 0; i < priceFields.length; i += 1) {
    for (let j = i + 1; j < priceFields.length; j += 1) {
      const [fi, vi] = priceFields[i]
      const [fj, vj] = priceFields[j]
      if (vi !== null && vj !== null && vi === vj) warnings.push(`${fj} duplicates ${fi} (${vi}).`)
    }
  }

  // The documented failure mode: a live price silently used as a trade price.
  if (currentPrice !== null && entry !== null && currentPrice === entry) {
    warnings.push(`Entry (${entry}) is identical to the visible current price — confirm it was not substituted.`)
  }
  if (currentPrice !== null && stopLoss !== null && currentPrice === stopLoss) {
    warnings.push(`Stop loss (${stopLoss}) is identical to the visible current price — confirm it was not substituted.`)
  }
  if (currentPrice !== null && takeProfit !== null && currentPrice === takeProfit) {
    warnings.push(`Take profit (${takeProfit}) is identical to the visible current price — confirm it was not substituted.`)
  }

  if (direction && entry !== null && entry > 0) {
    if (direction === 'BUY') {
      if (stopLoss !== null && stopLoss >= entry) {
        warnings.push(`Long trade: stop loss (${stopLoss}) must be below entry (${entry}).`)
      }
      if (takeProfit !== null && takeProfit <= entry) {
        warnings.push(`Long trade: take profit (${takeProfit}) must be above entry (${entry}).`)
      }
    } else {
      if (stopLoss !== null && stopLoss <= entry) {
        warnings.push(`Short trade: stop loss (${stopLoss}) must be above entry (${entry}).`)
      }
      if (takeProfit !== null && takeProfit >= entry) {
        warnings.push(`Short trade: take profit (${takeProfit}) must be below entry (${entry}).`)
      }
    }
  }

  if (entry !== null && stopLoss !== null && takeProfit !== null) {
    const risk = Math.abs(entry - stopLoss)
    const reward = Math.abs(takeProfit - entry)
    if (risk === 0) {
      warnings.push('Risk is zero — entry equals stop loss.')
    } else {
      const rr = reward / risk
      if (!(rr > 0) || !Number.isFinite(rr)) {
        warnings.push(`Impossible R:R from entry/SL/TP (risk ${risk}, reward ${reward}).`)
      } else if (riskReward !== null && riskReward > 0) {
        const diff = Math.abs(rr - riskReward) / riskReward
        if (diff > 0.25) {
          warnings.push(`Reported R:R (${riskReward}) inconsistent with entry/SL/TP (computed ${rr.toFixed(2)}).`)
        }
      }
    }
  }

  // Cash risk / reward printed on the tool must agree with the prices.
  if (riskAmount !== null && rewardAmount !== null && riskAmount > 0) {
    const rr = rewardAmount / riskAmount
    if (!Number.isFinite(rr) || rr <= 0) {
      warnings.push(`Impossible reward (${rewardAmount}) against risk (${riskAmount}).`)
    } else if (riskReward !== null && riskReward > 0) {
      const diff = Math.abs(rr - riskReward) / riskReward
      if (diff > 0.25) {
        warnings.push(`Reported R:R (${riskReward}) inconsistent with the visible risk/reward amounts (computed ${rr.toFixed(2)}).`)
      }
    }
  }

  if (orderType) {
    const ot = String(orderType).trim().toUpperCase()
    if (!['MARKET', 'LIMIT', 'STOP', 'STOP LIMIT'].includes(ot)) {
      warnings.push(`Unrecognized order type "${orderType}".`)
    }
  }

  if (!direction && priceFields.some(([, v]) => v !== null)) {
    warnings.push('Direction not determined — select long or short.')
  }
  return warnings
}

// Requires at least one letter so pure-digit strings never normalize.
// The visible instrument is preserved exactly: EURUSD stays EURUSD, NAS100 and
// US30 survive intact, and a separator shown in the image is kept. No separator
// is ever inserted or removed.
const SYMBOL_PATTERN = /^(?=.*[A-Z])[A-Z0-9]{1,12}(?:\/[A-Z0-9]{1,12})?$/

const normalizeSymbol = (raw) => {
  if (!raw || typeof raw !== 'string') return null
  const cleaned = raw.trim().toUpperCase()
  if (!cleaned) return null
  return SYMBOL_PATTERN.test(cleaned) ? cleaned : null
}

const maxDecimalsFor = (symbol) => {
  if (!symbol) return 5
  const s = symbol.toUpperCase()
  if (/JPY/.test(s)) return 3
  if (/^(XAU|XAG|GOLD|SILVER)/.test(s)) return 2
  if (/^(BTC|ETH|XRP|SOL|ADA|LTC|DOGE|BNB|TRX|DOT|AVAX|LINK|MATIC)/.test(s)) return 2
  if (/(USD|EUR|GBP|JPY|CAD|AUD|NZD|CHF)/.test(s)) return 5
  return 2
}

const readUpstreamDetail = async (upstream) => {
  try {
    const body = await upstream.clone().json()
    return JSON.stringify(body.error || body).slice(0, 500)
  } catch {
    return ''
  }
}

const attemptModel = async (model, mimeType, base64, clientSignal, prompt = EXTRACTION_PROMPT) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), OPENROUTER_TIMEOUT_MS)
  const onClientAbort = () => controller.abort()
  clientSignal?.addEventListener('abort', onClientAbort, { once: true })
  try {
    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://nativjournal.com/',
        'X-Title': 'nativJournal',
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64}` } },
            ],
          },
        ],
        // NOTE: no response_format — routed free models (incl. reasoning
        // variants) may burn the token budget thinking or reject the
        // constraint. The prompt demands JSON only and the parser below
        // strips fences. max_tokens leaves headroom for reasoning traces.
        max_tokens: 4000,
      }),
    })
    if (upstream.status === 400) {
      const err = new Error('Upstream rejected the request (invalid image or parameters).')
      err.code = 'INVALID_REQUEST'
      throw err
    }
    if (upstream.status === 404) {
      const err = new Error(`Model ${model} is not available.`)
      err.code = 'MODEL_UNAVAILABLE'
      throw err
    }
    if (upstream.status === 401 || upstream.status === 403) {
      const err = new Error('Upstream authentication failed. Check OPENROUTER_API_KEY.')
      err.code = 'AUTHENTICATION_ERROR'
      throw err
    }
    if (upstream.status === 402) {
      const err = new Error('AI extraction limit reached. Please try again when your OpenRouter quota resets.')
      err.code = 'QUOTA_EXCEEDED'
      throw err
    }
    if (upstream.status === 429) {
      // Distinguish account-level quota exhaustion (never retry) from
      // transient model/provider throttling (one retry is appropriate).
      const detail = await readUpstreamDetail(upstream)
      if (/quota|insufficient|billing|exhausted|allowance/i.test(detail)) {
        const err = new Error('AI extraction limit reached. Please try again when your OpenRouter quota resets.')
        err.code = 'QUOTA_EXCEEDED'
        throw err
      }
      const err = new Error('Upstream is temporarily throttled. Retrying…')
      err.code = 'RATE_LIMITED'
      throw err
    }
    if (upstream.status >= 500) {
      const err = new Error('Upstream is temporarily unavailable. Retrying…')
      err.code = 'PROVIDER_UNAVAILABLE'
      throw err
    }
    if (!upstream.ok) {
      const err = new Error(`Upstream provider error (HTTP ${upstream.status}).`)
      err.code = 'UNKNOWN_PROVIDER_ERROR'
      throw err
    }
    const payload = await upstream.json()
    let text = payload.choices?.[0]?.message?.content ?? ''
    if (Array.isArray(text)) {
      text = text.filter(p => p.type === 'text').map(p => p.text).join('')
    }
    if (typeof text !== 'string' || !text.trim()) {
      const err = new Error('Upstream returned an empty response.')
      err.code = 'INVALID_RESPONSE'
      throw err
    }
    const parsed = extractJsonObject(text)
    if (!parsed || typeof parsed !== 'object') {
      const err = new Error('Upstream returned malformed JSON.')
      err.code = 'INVALID_RESPONSE'
      throw err
    }
    const extraction = sanitizeExtraction(parsed)
    // Validation never corrects AI values — it appends warnings that the
    // client surfaces and resolves through mandatory user review.
    const issues = validateExtraction(extraction)
    if (issues.length > 0) {
      extraction.extractionWarnings = [...extraction.extractionWarnings, ...issues]
    }
    // Trailing-digit detection uses the digits the model actually wrote, which
    // JSON.parse would otherwise have rounded away.
    extraction.priceVerification = priceAmbiguity(readPriceLiterals(text))
    const raw = readPriceRaw(text)
    if (Object.keys(raw).length > 0) extraction.priceLiterals = raw
    return extraction
  } catch (e) {
    if (e.name === 'AbortError') {
      // User cancellation (client disconnect) is intentional — never report
      // it as a timeout or provider error.
      if (clientSignal?.aborted) {
        const err = new Error('Extraction cancelled by the user.')
        err.code = 'CANCELLED'
        throw err
      }
      const err = new Error('Upstream request timed out.')
      err.code = 'NETWORK_ERROR'
      throw err
    }
    if (e.code === 'ENOTFOUND' || e.code === 'EAI_AGAIN' || (e.cause && (e.cause.code === 'ENOTFOUND' || e.cause.code === 'EAI_AGAIN'))) {
      const err = new Error('Cannot reach the upstream API (DNS/network).')
      err.code = 'NETWORK_ERROR'
      throw err
    }
    throw e
  } finally {
    clearTimeout(timer)
    clientSignal?.removeEventListener('abort', onClientAbort)
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'POST' && req.url === '/api/extract-trade') {
      if (!OPENROUTER_API_KEY) {
        sendJson(res, 500, { ok: false, code: 'MISSING_KEY', error: 'OPENROUTER_API_KEY is not configured on the server.' })
        return
      }
      let body
      try {
        body = JSON.parse(await readBody(req, res))
      } catch (e) {
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: e.message || 'Invalid request body.' })
        return
      }
      const image = typeof body.image === 'string' ? body.image : ''
      if (!/^data:image\/(png|jpeg|webp|gif);base64,/.test(image)) {
        sendJson(res, 400, { ok: false, code: 'BAD_IMAGE', error: 'Provide a PNG, JPG, WEBP or GIF image as a data URL.' })
        return
      }
      try {
        // Per-request abort: if the browser disconnects (user Cancel), abort
        // the in-flight upstream call so a cancelled 3-minute request does
        // not keep burning quota. Scoped to THIS request only.
        const requestController = new AbortController()
        let settled = false
        req.on('close', () => {
          if (!settled && !res.writableEnded) requestController.abort()
        })
        const { extraction, model } = await extractWithProvider(image, requestController.signal)
        settled = true
        if (res.writableEnded) return
        sendJson(res, 200, { ok: true, extraction, model })
      } catch (e) {
        // Cancelled requests have no client to answer — just stop quietly.
        if (e.code === 'CANCELLED' || res.writableEnded || res.destroyed) return
        const status = e.code === 'AUTHENTICATION_ERROR' ? 502 : e.code === 'INVALID_REQUEST' || e.code === 'BAD_IMAGE' ? 400 : 502
        sendJson(res, status, { ok: false, code: e.code || 'UNKNOWN_PROVIDER_ERROR', error: e.message })
      }
      return
    }
    if (req.method === 'POST' && req.url === '/api/verify-trade-prices') {
      if (!OPENROUTER_API_KEY) {
        sendJson(res, 500, { ok: false, code: 'MISSING_KEY', error: 'OPENROUTER_API_KEY is not configured on the server.' })
        return
      }
      let body
      try {
        body = JSON.parse(await readBody(req, res))
      } catch (e) {
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: e.message || 'Invalid request body.' })
        return
      }
      const image = typeof body.image === 'string' ? body.image : ''
      if (!/^data:image\/(png|jpeg|webp|gif);base64,/.test(image)) {
        sendJson(res, 400, { ok: false, code: 'BAD_IMAGE', error: 'Provide a PNG, JPG, WEBP or GIF image as a data URL.' })
        return
      }
      try {
        const requestController = new AbortController()
        let settled = false
        req.on('close', () => {
          if (!settled && !res.writableEnded) requestController.abort()
        })
        // Single attempt, no retry: verification is already a targeted extra
        // call, and a failure simply leaves the primary values untouched.
        const extraction = await attemptModel(OPENROUTER_MODEL, 'image/png', image.split(',')[1], requestController.signal, VERIFY_PROMPT)
        settled = true
        if (res.writableEnded) return
        sendJson(res, 200, {
          ok: true,
          verification: {
            symbol: extraction.symbol,
            entry: extraction.entry,
            stopLoss: extraction.stopLoss,
            takeProfit: extraction.takeProfit,
            currentPrice: extraction.currentPrice,
          },
        })
      } catch (e) {
        if (e.code === 'CANCELLED' || res.writableEnded || res.destroyed) return
        // Verification is best-effort: report the failure, never fake a value.
        sendJson(res, 200, { ok: false, code: e.code || 'VERIFY_FAILED', error: e.message, verification: null })
      }
      return
    }
    if (req.method === 'GET' && req.url === '/api/health') {
      sendJson(res, 200, { ok: true, ai: Boolean(OPENROUTER_API_KEY), provider: 'openrouter', model: OPENROUTER_MODEL })
      return
    }
    let pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    if (pathname.endsWith('/')) pathname += 'index.html'
    let file = path.normalize(path.join(DIST, pathname))
    if (!file.startsWith(DIST)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(DIST, 'index.html')
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  } catch {
    if (!res.headersSent) sendJson(res, 500, { ok: false, code: 'SERVER', error: 'Unexpected server error.' })
  }
})

server.listen(PORT, () => {
  console.log(`nativJournal server on http://localhost:${PORT} (AI extraction ${OPENROUTER_API_KEY ? `enabled via OpenRouter [${OPENROUTER_MODEL}]` : 'disabled — set OPENROUTER_API_KEY'})`)
})
