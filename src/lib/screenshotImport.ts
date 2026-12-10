import type { Trade } from '../data/trades'
import { normalizeSymbol, validateExtraction, type ExtractionLike, type ValidationIssue } from './extractionValidation.js'
import { authedFetch, AuthSessionRequiredError, AccountBlockedError } from './auth/authedFetch'

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

export type ExtractionStage = 'uploading' | 'processing' | 'analyzing' | 'extracting' | 'ready'

export const STAGE_LABELS: { stage: ExtractionStage; label: string }[] = [
  { stage: 'uploading', label: 'Uploading' },
  { stage: 'processing', label: 'Processing' },
  { stage: 'analyzing', label: 'Analyzing' },
  { stage: 'extracting', label: 'Extracting' },
  { stage: 'ready', label: 'Review Ready' },
]

export type DetectedOutcome = 'open' | 'win' | 'loss'

export interface DetectedTrade {
  pair: string | null
  direction: 'buy' | 'sell' | null
  entry: number | null
  stopLoss: number | null
  takeProfit: number | null
  exitPrice: number | null
  timeframe: string | null
  tradeDate: string | null
  positionSize: number | null
  outcome: DetectedOutcome
  notes: string
  imageUrl: string
  /** Live market price visible on the chart. Never used as the entry price. */
  currentPrice: number | null
  /** Cash risk printed on the position tool, when visible. */
  riskAmount: number | null
  /** Cash reward printed on the position tool, when visible. */
  rewardAmount: number | null
  /** Risk/reward ratio printed on the position tool, when visible. */
  riskReward: number | null
  /** Order type when the screenshot names one (market / limit / stop). */
  orderType: string | null
  /** Digits exactly as the model read them, when they carry more information
   *  than the parsed number (e.g. "1.16580" vs 1.1658). Review-only: never
   *  used to alter the value, and never used to invent a digit. */
  priceLiterals?: Record<string, string>
  /** Validation warnings from the extraction pipeline (server + client). */
  warnings: ValidationIssue[]
}

/**
 * Extraction service contract. No AI backend is connected, so analysis runs
 * through `MockExtractionService`, which simulates staged processing and
 * derives plausible values from the file. A real AI client can implement
 * this interface later without touching the import flow.
 */
export interface ExtractionService {
  analyze(
    file: File,
    onStage: (stage: ExtractionStage) => void,
    opts?: { signal?: AbortSignal }
  ): Promise<DetectedTrade | null>
}

const hashBytes = (bytes: Uint8Array): number => {
  let h = 2166136261
  const n = Math.min(bytes.length, 4096)
  for (let i = 0; i < n; i += 1) {
    h ^= bytes[i]
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const mulberry32 = (seed: number): (() => number) => {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PAIRS = ['BTC/USD', 'ETH/USD', 'XAU/USD', 'EUR/USD', 'AAPL', 'NVDA']
const TIMEFRAMES = ['M15', 'H1', 'H4', 'D1']

const round2 = (v: number): number => Math.round(v * 100) / 100
const wait = (ms: number): Promise<void> => new Promise(res => setTimeout(res, ms))

const readDimensions = (url: string): Promise<{ width: number; height: number }> =>
  new Promise(resolve => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => resolve({ width: 0, height: 0 })
    img.src = url
  })

const throwIfAborted = (signal?: AbortSignal): void => {
  if (signal?.aborted) {
    throw new DOMException('Extraction cancelled by the user.', 'AbortError')
  }
}

export class MockExtractionService implements ExtractionService {
  async analyze(
    file: File,
    onStage: (stage: ExtractionStage) => void,
    opts?: { signal?: AbortSignal }
  ): Promise<DetectedTrade | null> {
    const url = URL.createObjectURL(file)
    try {
      onStage('uploading')
      await wait(600)
      throwIfAborted(opts?.signal)
      onStage('processing')
      const buffer = new Uint8Array(await file.arrayBuffer())
      await wait(700)
      throwIfAborted(opts?.signal)
      onStage('analyzing')
      const { width, height } = await readDimensions(url)
      await wait(800)
      throwIfAborted(opts?.signal)
      if (width < 50 || height < 50) {
        return null
      }
      onStage('extracting')
      await wait(800)
      throwIfAborted(opts?.signal)
      const rand = mulberry32(hashBytes(buffer) ^ (width * 31 + height))
      const pair = PAIRS[Math.floor(rand() * PAIRS.length)]
      const direction = rand() > 0.45 ? 'buy' : 'sell'
      const base = 50 + rand() * 900
      const entry = round2(base)
      const risk = round2(base * (0.01 + rand() * 0.03))
      const reward = round2(risk * (1 + rand() * 2))
      const stopLoss = direction === 'buy' ? round2(entry - risk) : round2(entry + risk)
      const takeProfit = direction === 'buy' ? round2(entry + reward) : round2(entry - reward)
      const outcomeRoll = rand()
      const outcome: DetectedOutcome = outcomeRoll > 0.72 ? 'win' : outcomeRoll > 0.44 ? 'loss' : 'open'
      const exitPrice =
        outcome === 'open' ? null : outcome === 'win' ? takeProfit : stopLoss
      onStage('ready')
      const detection: DetectedTrade = {
        pair,
        direction,
        entry,
        stopLoss,
        takeProfit,
        exitPrice,
        timeframe: TIMEFRAMES[Math.floor(rand() * TIMEFRAMES.length)],
        tradeDate: null,
        positionSize: null,
        outcome,
        notes: `Detected from ${file.name}. Verify every field before confirming.`,
        imageUrl: url,
        currentPrice: null,
        riskAmount: null,
        rewardAmount: null,
        riskReward: null,
        orderType: null,
        priceLiterals: {},
        warnings: [],
      }
      detection.warnings = validateExtraction(detection)
      return detection
    } finally {
      // The object URL stays alive while the draft references it below.
    }
  }
}

/**
 * Test-only fixture service: returns a canned detection when
 * `window.__EXTRACTION_FIXTURE__` is set, so browser regression tests can
 * exercise the full upload → review → confirm flow without API quota.
 */
class FixtureExtractionService implements ExtractionService {
  private fixture: DetectedTrade

  constructor(fixture: DetectedTrade) {
    this.fixture = fixture
  }

  async analyze(_file: File, onStage: (stage: ExtractionStage) => void): Promise<DetectedTrade | null> {
    onStage('uploading')
    await wait(250)
    onStage('analyzing')
    await wait(250)
    onStage('ready')
    this.fixture.warnings = validateExtraction(this.fixture)
    return this.fixture
  }
}

export const getExtractionService = (): ExtractionService => {
  // Test hook: a fixture set on window wins, so regression tests are
  // deterministic without consuming API quota.
  if (typeof window !== 'undefined') {
    const fixture = (window as unknown as { __EXTRACTION_FIXTURE__?: DetectedTrade }).__EXTRACTION_FIXTURE__
    if (fixture) return new FixtureExtractionService(fixture)
  }
  // Explicit opt-in only: the real API is the production path when configured,
  // otherwise local development uses the mock. Never silently fall back.
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_USE_REAL_AI === 'true') {
    return new ApiExtractionService()
  }
  return new MockExtractionService()
}

export interface StructuredExtraction {
  symbol: string | null
  direction: 'BUY' | 'SELL' | null
  entry: number | null
  exit: number | null
  stopLoss: number | null
  takeProfit: number | null
  currentPrice: number | null
  timeframe: string | null
  tradeDate: string | null
  positionSize: number | null
  pnl: number | null
  riskReward: number | null
  riskAmount: number | null
  rewardAmount: number | null
  orderType: string | null
  notes: string | null
  confidence: number | null
  extractionWarnings: string[]
  /** Server signal that the position levels came back with mixed precision. */
  priceVerification?: { needed: boolean; reason: string | null }
  /** Verbatim digits the model wrote, e.g. { entry: "1.16580" }. Trailing zeros
   *  are lost by JSON.parse, so this preserves them for the review step. */
  priceLiterals?: Record<string, string>
}

const PRICE_KEYS = ['entry', 'stopLoss', 'takeProfit'] as const

/**
 * Fold a high-resolution re-read into the primary extraction.
 *
 * A verified value is adopted only when the crop actually established a
 * DIFFERENT number AND the result still satisfies LONG `SL<entry<TP` /
 * SHORT `SL>entry>TP`. Digits are never padded or rounded: if verification
 * disagrees but the result would be incoherent, the primary values stand and a
 * warning is raised for the user instead.
 */
export const mergeVerifiedPrices = (
  primary: StructuredExtraction,
  verified: StructuredExtraction | null
): { merged: StructuredExtraction; changed: string[]; rejected: string[] } => {
  const merged: StructuredExtraction = { ...primary }
  const changed: string[] = []
  const rejected: string[] = []
  if (!verified) return { merged, changed, rejected }

  for (const key of PRICE_KEYS) {
    const before = primary[key]
    const after = verified[key]
    if (after === null || typeof after !== 'number' || !(after > 0)) continue
    if (before !== null && after === before) continue
    merged[key] = after
    changed.push(key)
  }

  if (changed.length > 0) {
    const dir = primary.direction
    const { entry, stopLoss, takeProfit } = merged
    const coherent = entry !== null && (
      dir === 'BUY'
        ? (stopLoss === null || stopLoss < entry) && (takeProfit === null || takeProfit > entry)
        : dir === 'SELL'
          ? (stopLoss === null || stopLoss > entry) && (takeProfit === null || takeProfit < entry)
          : true
    )
    if (!coherent) {
      // The re-read cannot be trusted for a trade this shape — undo it.
      for (const key of changed) merged[key] = primary[key]
      return { merged: primary, changed: [], rejected: changed }
    }
  }
  return { merged, changed, rejected }
}

/**
 * Crop and upscale the region that carries the price labels.
 *
 * TradingView anchors the measurement tool and the price axis to the right-hand
 * side of the chart, so a right-hand crop keeps the labels while making each
 * glyph far larger for the vision model. Nothing is invented here: it is the
 * same pixels, only re-presented.
 */
export const buildPriceRegionCrop = async (file: File): Promise<string | null> => {
  try {
    const bitmapUrl = URL.createObjectURL(file)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('image decode failed'))
        el.src = bitmapUrl
      })
      const w = img.naturalWidth
      const h = img.naturalHeight
      if (w < 40 || h < 40) return null
      const sx = Math.floor(w * 0.55)
      const sw = w - sx
      const sh = Math.min(h, Math.floor(sw * 0.75))
      // Target roughly 1400px on the long edge: enough for small label text
      // without ballooning the payload.
      const scale = Math.min(3, 1400 / Math.max(sw, sh))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(sw * scale)
      canvas.height = Math.round(sh * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, sx, 0, sw, sh, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL('image/png')
    } finally {
      URL.revokeObjectURL(bitmapUrl)
    }
  } catch {
    return null
  }
}

/**
 * Production extraction path: forwards the screenshot to the same-origin
 * `/api/extract-trade` server route, which holds the OpenAI secret key.
 * The key never reaches the browser. Throws user-facing errors — the UI
 * shows them as-is and never substitutes mock data on failure.
 */
export class ApiExtractionService implements ExtractionService {
  async analyze(
    file: File,
    onStage: (stage: ExtractionStage) => void,
    opts?: { signal?: AbortSignal }
  ): Promise<DetectedTrade | null> {
    const url = URL.createObjectURL(file)
    try {
      onStage('uploading')
      const imageDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
        reader.onerror = () => reject(new Error('Could not read the image file.'))
        if (opts?.signal?.aborted) {
          reject(new DOMException('Extraction cancelled by the user.', 'AbortError'))
          return
        }
        opts?.signal?.addEventListener('abort', () => reject(new DOMException('Extraction cancelled by the user.', 'AbortError')), { once: true })
        reader.readAsDataURL(file)
      })
      onStage('processing')
      await wait(400)
      throwIfAborted(opts?.signal)
      onStage('analyzing')
      let response: Response
      try {
        response = await authedFetch('/api/extract-trade', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: imageDataUrl }),
          signal: opts?.signal,
        })
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') throw e
        if (e instanceof AuthSessionRequiredError) throw e
        if (e instanceof AccountBlockedError) throw e
        throw new Error('Cannot reach the analysis server. Check your connection and retry.')
      }
      throwIfAborted(opts?.signal)
      onStage('extracting')
      let payload: { ok: boolean; extraction?: StructuredExtraction; code?: string; error?: string }
      try {
        payload = await response.json()
      } catch {
        throw new Error('The analysis server returned an unreadable response.')
      }
      if (!response.ok || !payload.ok || !payload.extraction) {
        throw new Error(payload.error || 'Analysis failed. Retry with a clearer screenshot.');
      }
      const ex = payload.extraction
      // Targeted second look, ONLY when the server saw the position levels come
      // back with mixed decimal precision (a trailing-digit truncation). One
      // extra call at most, on a crop rather than the whole screenshot.
      let verified: StructuredExtraction | null = null
      let verifyNote = ''
      if (ex.priceVerification?.needed) {
        try {
          const crop = await buildPriceRegionCrop(file)
          if (crop) {
            const vr = await authedFetch('/api/verify-trade-prices', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ image: crop }),
              signal: opts?.signal,
            })
            const vp = await vr.json().catch(() => null)
            if (vp && vp.ok && vp.verification) verified = vp.verification as StructuredExtraction
          }
          if (!verified) verifyNote = ' A high-resolution re-read of the price labels could not confirm these values — check them against the screenshot.'
        } catch {
          // Verification is best-effort and never blocks the primary result.
          verifyNote = ' The high-resolution price check did not complete — check these values against the screenshot.'
        }
      }
      const notes = [
        ex.notes ?? '',
        ...(ex.extractionWarnings ?? []).map(w => `Warning: ${w}`),
        typeof ex.currentPrice === 'number' ? `Current market price at capture: ${ex.currentPrice}.` : '',
        verifyNote,
        typeof ex.pnl === 'number' ? `Reported P&L: ${ex.pnl}.` : '',
        typeof ex.riskReward === 'number' ? `Reported R:R ${ex.riskReward}.` : '',
        'AI-extracted — verify every field before confirming.',
      ]
        .filter(Boolean)
        .join(' ')
      onStage('ready')
      const { merged, changed, rejected } = mergeVerifiedPrices(ex, verified)
      const mergedWarnings = [
        ...(ex.extractionWarnings ?? []),
        ...(changed.length > 0
          ? [`Prices re-read at high resolution from the screenshot: ${changed.join(', ')}.`]
          : []),
        ...(rejected.length > 0
          ? [`A high-resolution re-read disagreed on ${rejected.join(', ')} but produced an inconsistent trade, so the original values were kept — please check them.`]
          : []),
      ]
      // Nulls are preserved — the review step requires the user to fill or
      // confirm every field. Nothing is invented on the model's behalf, and
      // the visible instrument is kept exactly as the screenshot shows it.
      const detection: DetectedTrade = {
        pair: normalizeSymbol(merged.symbol),
        direction: merged.direction === 'SELL' ? 'sell' : merged.direction === 'BUY' ? 'buy' : null,
        entry: merged.entry,
        stopLoss: merged.stopLoss,
        takeProfit: merged.takeProfit,
        exitPrice: merged.exit,
        timeframe: merged.timeframe,
        tradeDate: merged.tradeDate,
        positionSize: merged.positionSize,
        outcome: merged.exit !== null && merged.exit > 0 ? (merged.pnl !== null && merged.pnl < 0 ? 'loss' : 'win') : 'open',
        notes,
        imageUrl: url,
        currentPrice: merged.currentPrice,
        riskAmount: merged.riskAmount,
        rewardAmount: merged.rewardAmount,
        riskReward: merged.riskReward,
        orderType: merged.orderType,
        warnings: [],
      }
      detection.warnings = [
        ...mergedWarnings.map((message) => ({ field: 'model', message })),
        ...validateExtraction(detection),
      ]
      return detection
    } catch (e) {
      URL.revokeObjectURL(url)
      throw e instanceof Error ? e : new Error('Analysis failed.');
    }
  }
}

export const validateImageFile = (file: File): string | null => {
  const ext = file.name.split('.').pop()?.toLowerCase()
  const typeOk = ACCEPTED_IMAGE_TYPES.includes(file.type) || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext ?? '')
  if (!typeOk) return `'${file.name}' is not a supported image. Use PNG, JPG, WEBP or GIF.`
  if (file.size === 0) return `'${file.name}' is empty. Choose a chart screenshot.`
  if (file.size > MAX_IMAGE_BYTES) return `'${file.name}' exceeds the 5 MB limit.`
  return null
}

export interface ConfirmedDetection {
  pair: string
  direction: 'buy' | 'sell'
  entry: number
  stopLoss: number | null
  takeProfit: number | null
  exitPrice: number | null
  timeframe: string
  outcome: DetectedOutcome
  notes: string
  imageUrl: string
  date: string
  quantity: number
}

/**
 * Maps a confirmed detection onto the trade schema.
 *
 * Prices are stored EXACTLY as extracted or corrected by the user: a 5-decimal
 * forex entry (1.08542) must never be rounded to 1.09. Only derived money
 * figures (P&L, percentages) are rounded to cents, which is conventional.
 */
/**
 * Keep only the price literals that actually add information: a literal is
 * useful when its trailing zeros are not reproduced by the parsed number
 * ("1.16580" -> 1.1658). Nothing is rewritten and no digit is invented.
 */
export const meaningfulPriceLiterals = (
  values: { entry: number | null; stopLoss: number | null; takeProfit: number | null },
  literals: Record<string, string> | undefined
): Record<string, string> => {
  const out: Record<string, string> = {}
  if (!literals) return out
  for (const key of ['entry', 'stopLoss', 'takeProfit'] as const) {
    const raw = literals[key]
    const num = values[key]
    if (!raw || num === null) continue
    if (raw !== String(num)) out[key] = raw
  }
  return out
}

export const detectionToTrade = (
  d: ConfirmedDetection,
  portfolio: string,
  fileName: string,
  portfolioId?: string
): Omit<Trade, 'id'> => {
  const closed = d.exitPrice !== null && d.exitPrice > 0
  const diff = closed
    ? d.direction === 'buy'
      ? (d.exitPrice as number) - d.entry
      : d.entry - (d.exitPrice as number)
    : 0
  const pnl = round2(diff * d.quantity)
  const pnlPercent = d.entry > 0 ? round2((diff / d.entry) * 100) : 0
  const noteParts = [`Detected from ${fileName}.`, `Timeframe: ${d.timeframe}.`]
  if (d.notes) noteParts.push(d.notes)
  return {
    date: d.date,
    symbol: d.pair.toUpperCase(),
    side: d.direction,
    quantity: d.quantity,
    entryPrice: d.entry,
    exitPrice: closed ? (d.exitPrice as number) : 0,
    pnl: closed ? pnl : 0,
    pnlPercent: closed ? pnlPercent : 0,
    strategy: 'Screenshot',
    notes: noteParts.join(' '),
    status: closed ? 'closed' : 'open',
    tags: ['imported'],
    mistakes: [],
    portfolio,
    ...(portfolioId ? { portfolioId } : {}),
    source: 'screenshot',
    ...(d.timeframe ? { timeframe: d.timeframe } : {}),
    ...(d.stopLoss !== null && d.stopLoss > 0 ? { stopLoss: d.stopLoss } : {}),
    ...(d.takeProfit !== null && d.takeProfit > 0 ? { targets: [d.takeProfit] } : {}),
  }
}
