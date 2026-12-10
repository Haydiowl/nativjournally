/**
 * Central trading vocabulary for Monovise voice journaling.
 *
 * Single source of truth used by:
 *  - the OpenAI transcription request (prompt + keyword hints),
 *  - deterministic, context-aware post-recognition normalisation,
 *  - the transcript-refinement stage.
 *
 * Rules: hints are hints, not required output. Never invent a symbol that was
 * not supported by the audio; never change a direction, price or percentage.
 */

export const CURRENCY_PAIRS = [
  'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'USDCAD', 'AUDUSD', 'NZDUSD',
  'EURJPY', 'GBPJPY', 'CADJPY', 'AUDJPY', 'NZDJPY', 'CHFJPY', 'EURGBP',
  'EURAUD', 'GBPAUD', 'GBPCAD', 'EURCAD', 'XAUUSD', 'XAGUSD',
  // Additional common instruments — easy to extend.
  'EURNZD', 'GBPNZD', 'AUDNZD', 'CADCHF', 'AUDCAD', 'NZDCAD', 'EURCHF',
  'GBPCHF', 'USDCNH', 'USDMXN', 'USDNOK', 'USDSEK', 'USDZAR', 'USDNGN',
] as const

/** Spoken form → canonical display form. Only explicit abbreviations live here. */
export const TRADING_ABBREVIATIONS: Record<string, string> = {
  FOMO: 'FOMO',
  BOS: 'BOS',
  CHOCH: 'CHOCH',
  SFP: 'SFP',
  FVG: 'FVG',
  RR: 'R:R',
  RRR: 'R:R',
}

export const TRADING_TERMS = [
  'buy', 'sell', 'long', 'short', 'entry', 'entry criteria', 'exit', 'stop loss', 'take profit',
  'risk management', 'position', 'position sizing', 'lot size', 'drawdown', 'win rate',
  'risk to reward ratio', 'support', 'resistance', 'liquidity', 'market structure',
  'order block', 'fair value gap', 'break of structure', 'swing failure pattern',
  'breakout', 'retest', 'supply', 'demand', 'bullish', 'bearish', 'trading session',
  'correlation', 'impulse', 'overtrading', 'consistently profitable',
  'losing trade', 'winning trade', 'emotional trading', 'revenge trading',
  'trading discipline', 'fear of missing out',
] as const

/**
 * Common spoken forms of currency pairs. Longest phrases are matched first so
 * "Canadian dollar yen" never becomes "dollar yen". These are hints for the
 * transcription prompt and conservative, context-gated normalisation — never
 * applied to ordinary English.
 */
export const SPOKEN_PAIR_FORMS: ReadonlyArray<{ phrase: string; pair: string }> = [
  { phrase: 'Canadian dollar yen', pair: 'CADJPY' },
  { phrase: 'US dollar Canadian dollar', pair: 'USDCAD' },
  { phrase: 'US dollar Swiss franc', pair: 'USDCHF' },
  { phrase: 'Australian dollar US dollar', pair: 'AUDUSD' },
  { phrase: 'British pound US dollar', pair: 'GBPUSD' },
  { phrase: 'British pound yen', pair: 'GBPJPY' },
  { phrase: 'New Zealand dollar US dollar', pair: 'NZDUSD' },
  { phrase: 'US dollar yen', pair: 'USDJPY' },
  { phrase: 'Swiss franc yen', pair: 'CHFJPY' },
  { phrase: 'dollar yen', pair: 'USDJPY' },
  { phrase: 'pound yen', pair: 'GBPJPY' },
  { phrase: 'euro dollar', pair: 'EURUSD' },
  { phrase: 'euro yen', pair: 'EURJPY' },
  { phrase: 'aussie dollar', pair: 'AUDUSD' },
  { phrase: 'kiwi dollar', pair: 'NZDUSD' },
  { phrase: 'gold dollar', pair: 'XAUUSD' },
  { phrase: 'silver dollar', pair: 'XAGUSD' },
]

/**
 * Narrow, context-gated corrections for well-known phrases that speech-to-text
 * routinely mangles. Never applied outside trading context and never extended
 * to unfamiliar words. Longest phrases are matched first.
 */
export const SPOKEN_CORRECTION_PHRASES: ReadonlyArray<{ from: string; to: string }> = [
  { from: 'beating field of missing out', to: 'battling the fear of missing out (FOMO)' },
  { from: 'beating fear of missing out', to: 'battling the fear of missing out (FOMO)' },
  { from: 'field of missing out', to: 'fear of missing out' },
]

const PAIR_SET = new Set<string>(CURRENCY_PAIRS)
const ABBR_KEYS = new Set<string>(Object.keys(TRADING_ABBREVIATIONS))

/** Terms whose presence makes a letter-sequence reading as a symbol plausible. */
const CONTEXT_TERMS = [
  'trade', 'trades', 'traded', 'trading', 'trader', 'buy', 'bought', 'sell', 'sold',
  'long', 'short', 'entry', 'exit',
  'stop loss', 'take profit', 'profit', 'loss', 'losses', 'market', 'pair', 'forex',
  'price', 'support', 'resistance', 'liquidity', 'risk', 'pip', 'lot', 'session',
  'candle', 'chart', 'analyse', 'analyze', 'analysis', 'fomo', 'structure',
  'breakout', 'retest', 'drawdown', 'win rate', 'correlation', 'overtrading',
  'consistently profitable', 'order block', 'fair value gap', 'impulse',
]

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Exact known pairs (case-insensitive), plus spoken 3+3 forms such as
 * "CAD jpy". Only a known pair is ever rewritten.
 */
const SPACED_PAIR_PATTERN = CURRENCY_PAIRS
  .map(pair => `\\b${pair.slice(0, 3)}[\\s.\\-]+${pair.slice(3)}\\b`)
  .join('|')
const EXACT_PAIR_RE = new RegExp(
  `\\b(?:${CURRENCY_PAIRS.map(escapeRegExp).join('|')})\\b|${SPACED_PAIR_PATTERN}`,
  'gi',
)

/**
 * Letter-by-letter speech, matched only against dictionary entries so ordinary
 * words (and articles such as "a") are never absorbed into a symbol.
 * Examples: "c a d j p y", "b o s", "r r".
 */
const SYMBOL_KEYS = [...CURRENCY_PAIRS, ...ABBR_KEYS].sort((a, b) => b.length - a.length)
const SPOKEN_SYMBOL_RE = new RegExp(
  `\\b(?:${SYMBOL_KEYS.map(key => key.split('').join('[\\s.\\-]+')).join('|')})\\b`,
  'gi',
)

/** Terms that make a phrase reading as a currency pair plausible. */
const PAIR_CONTEXT_TERMS = [
  'pair', 'pairs', 'correlated', 'correlation', 'forex', 'fx', 'market',
  'trade', 'trades', 'traded', 'trading', 'currency', 'currencies',
  'entry', 'exit', 'stop loss', 'take profit', 'profit', 'loss', 'losses', 'losing', 'price', 'chart',
]

const SPOKEN_PAIR_PATTERN = [...SPOKEN_PAIR_FORMS]
  .sort((a, b) => b.phrase.length - a.phrase.length)
  .map(form => form.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|')
const SPOKEN_PAIR_RE = new RegExp(`\\b(?:${SPOKEN_PAIR_PATTERN})\\b`, 'gi')
const SPOKEN_PAIR_BY_PHRASE = new Map(SPOKEN_PAIR_FORMS.map(form => [form.phrase.toLowerCase(), form.pair]))

const CORRECTION_PATTERN = [...SPOKEN_CORRECTION_PHRASES]
  .sort((a, b) => b.from.length - a.from.length)
  .map(entry => entry.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|')
const CORRECTION_RE = new RegExp(`\\b(?:${CORRECTION_PATTERN})\\b`, 'gi')
const CORRECTION_BY_PHRASE = new Map(SPOKEN_CORRECTION_PHRASES.map(entry => [entry.from.toLowerCase(), entry.to]))

/** A supported base currency followed by misheard "gpy"/"g p y" in trade context. */
const MALFORMED_YEN_RE = /\b(EUR|GBP|USD|AUD|NZD|CAD|CHF)[\s.\-]+g(?:[\s.\-]*)p(?:[\s.\-]*)y\b/gi

/** A spoken phrase becomes a symbol only near explicit pair/trading language. */
const nearPairContext = (text: string, index: number, length: number): boolean => {
  const window = text.slice(Math.max(0, index - 60), Math.min(text.length, index + length + 60))
  return PAIR_CONTEXT_TERMS.some(term => new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i').test(window))
}

export const isTradingContext = (text: string): boolean => {
  if (!text) return false
  return CONTEXT_TERMS.some(term => new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i').test(text))
}

/** Normalise recognised domain terms without inventing or reinterpreting audio. */
export const normalizeTradingTerms = (text: string): string => {
  if (!text) return text
  const trading = isTradingContext(text)
  let out = text

  // Common spoken pair phrases, only near explicit pair/trading context.
  if (trading) {
    out = out.replace(SPOKEN_PAIR_RE, (match, offset: number) => {
      const pair = SPOKEN_PAIR_BY_PHRASE.get(match.toLowerCase())
      if (!pair || !nearPairContext(out, offset, match.length)) return match
      return pair
    })
  }

  // Misheard yen leg: "GBP gpy" → GBPJPY, only with a supported base and
  // explicit pair/trade context nearby (never a similarity-only guess).
  if (trading) {
    out = out.replace(MALFORMED_YEN_RE, (match, base: string, offset: number) => {
      const pair = `${base.toUpperCase()}JPY`
      if (!PAIR_SET.has(pair) || !nearPairContext(out, offset, match.length)) return match
      return pair
    })
  }

  // Spoken/exact pair spellings → canonical uppercase symbols.
  out = out.replace(EXACT_PAIR_RE, (match) => {
    const symbol = match.replace(/[\s.\-]/g, '').toUpperCase()
    return PAIR_SET.has(symbol) ? symbol : match
  })

  if (trading) {
    out = out.replace(SPOKEN_SYMBOL_RE, (match) => {
      const joined = match.replace(/[\s.\-]/g, '').toUpperCase()
      if (PAIR_SET.has(joined)) return joined
      if (ABBR_KEYS.has(joined)) return TRADING_ABBREVIATIONS[joined]
      return match
    })

    // Explicit spoken expansions of known abbreviations only.
    out = out.replace(/\bfear of missing out\b/gi, 'FOMO')
    out = out.replace(/\bchange of character\b/gi, 'CHOCH')
    out = out.replace(/\bfair value gap\b/gi, 'FVG')

    // Well-known mangled phrases, corrected only in trading context and after
    // the abbreviation expansions so "fear of missing out" stays readable.
    out = out.replace(CORRECTION_RE, (match, offset: number) => {
      const replacement = CORRECTION_BY_PHRASE.get(match.toLowerCase())
      if (!replacement) return match
      // These phrases are unambiguous domain idiom; no extra pair context needed.
      return replacement
    })
  }

  // R:R is a ratio notation, never a currency pair.
  out = out.replace(/\br\s*:\s*r\b/gi, 'R:R')
  return out
}

/** Concise context sent with the audio transcription request. */
export const TRANSCRIPTION_PROMPT = [
  'Private trading journal voice note in conversational English, including Nigerian English pronunciation. The speaker discusses trades, entry criteria, stop loss, take profit, risk management, correlation, BOS, SFP, FOMO and market structure.',
  `Symbols are spoken letter by letter ("C A D J P Y" = CADJPY) or by name: ${SPOKEN_PAIR_FORMS.slice(0, 8).map(form => `"${form.phrase}" = ${form.pair}`).join('; ')}.`,
  `Supported symbols: ${CURRENCY_PAIRS.join(', ')}. Correlated pairs such as CADJPY and USDJPY are often mentioned together.`,
  'Common recognition errors in this domain: in trade context "GBP gpy" means GBPJPY and "field of missing out" means "fear of missing out" (FOMO). Use the surrounding conversation, do not guess from similarity alone.',
  'Transcribe only words actually spoken. Preserve natural speech, filler words, repetition, numbers, prices, percentages and trade direction. Do not correct grammar or insert unspoken trading terms.',
].join(' ')

/** Literal keyword hints (no newlines or angle brackets — API constraint). */
const KEYWORD_SPOKEN_FORMS = [
  'dollar yen', 'Canadian dollar yen', 'pound yen', 'euro dollar', 'aussie dollar',
  'gold dollar', 'silver dollar', 'euro yen', 'kiwi dollar',
  'US dollar Swiss franc', 'US dollar Canadian dollar', 'British pound yen',
]

/** Curated high-value terms; the full dictionary remains in TRADING_TERMS. */
const KEYWORD_TERMS = [
  'stop loss', 'take profit', 'entry', 'entry criteria', 'exit', 'risk management',
  'position', 'position sizing', 'lot size', 'support', 'resistance', 'liquidity',
  'market structure', 'order block', 'fair value gap', 'break of structure',
  'swing failure pattern', 'breakout', 'retest', 'fear of missing out',
  'emotional trading', 'revenge trading', 'overtrading', 'trading discipline',
  'losing trade', 'winning trade', 'correlation', 'consistently profitable',
]

export const TRANSCRIPTION_KEYWORDS: string[] = [
  ...CURRENCY_PAIRS,
  ...KEYWORD_SPOKEN_FORMS,
  'FOMO', 'BOS', 'CHOCH', 'SFP', 'FVG', 'R:R',
  ...KEYWORD_TERMS,
].slice(0, 80)
