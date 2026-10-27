/**
 * Extraction validation — shared rules for AI-extracted trade data.
 *
 * Pure functions with no DOM access: imported by the browser client
 * (src/lib/screenshotImport.ts) and by node test scripts. server.mjs keeps
 * an inline copy of these rules because it cannot import browser modules;
 * keep the two implementations in sync.
 *
 * Policy: validation NEVER corrects AI values. It only produces warnings
 * that the UI surfaces and resolves through mandatory user review.
 */

// Requires at least one letter so pure-digit strings never normalize.
const SYMBOL_PATTERN = /^(?=.*[A-Z])[A-Z0-9]{1,12}(?:\/[A-Z0-9]{1,12})?$/

/**
 * Symbol normalization — PRESERVES the instrument shown in the screenshot.
 *
 * The screenshot is the source of truth: a chart reading `EURUSD` must yield
 * `EURUSD`, not `EUR/USD`, and `NAS100` / `US30` / `XAUUSD` must survive intact.
 * Only whitespace is trimmed and case is uppercased (the same casing the trade
 * store uses everywhere else). Separators present in the image are kept as-is;
 * no separator is ever added or removed.
 *
 * Returns null when the symbol cannot be read as a plausible instrument.
 * @param {string | null} raw
 * @returns {string | null}
 */
export const normalizeSymbol = (raw) => {
  if (!raw || typeof raw !== 'string') return null
  const cleaned = raw.trim().toUpperCase()
  if (!cleaned) return null
  return SYMBOL_PATTERN.test(cleaned) ? cleaned : null
}

/** @param {number} v */
const decimals = (v) => {
  const s = String(v)
  const i = s.indexOf('.')
  return i < 0 ? 0 : s.length - i - 1
}

/**
 * Maximum conventional decimal places per symbol class.
 * @param {string | null} symbol
 * @returns {number}
 */
export const maxDecimalsFor = (symbol) => {
  if (!symbol) return 5
  const s = symbol.toUpperCase()
  if (/JPY/.test(s)) return 3
  if (/^(XAU|XAG|GOLD|SILVER)/.test(s)) return 2
  if (/^(BTC|ETH|XRP|SOL|ADA|LTC|DOGE|BNB|TRX|DOT|AVAX|LINK|MATIC)/.test(s)) return 2
  if (/(USD|EUR|GBP|JPY|CAD|AUD|NZD|CHF)/.test(s)) return 5
  return 2
}

/**
 * Validate extracted trade fields against trading-domain rules.
 *
 * Detects: entry/SL/TP inconsistent with direction, current price mistaken for
 * entry, impossible values, duplicate prices, malformed symbols, incorrect
 * decimal precision, impossible R:R, inconsistent risk/reward amounts, an
 * unknown order type, and a missing direction.
 *
 * Nothing is ever auto-corrected — the numbers stay exactly as the model read
 * them and the user resolves every issue in review.
 *
 * @param {{ symbol?: string | null, pair?: string | null, direction: 'BUY' | 'SELL' | 'buy' | 'sell' | null, entry: number | null, stopLoss: number | null, takeProfit: number | null, currentPrice?: number | null, riskReward?: number | null, riskAmount?: number | null, rewardAmount?: number | null, orderType?: string | null }} ex
 * @returns {Array<{ field: string, message: string }>}
 */
export const validateExtraction = (ex) => {
  const issues = []
  const symbol = ex.symbol ?? ex.pair ?? null
  const direction = ex.direction ? ex.direction.toUpperCase() : null
  const { entry, stopLoss, takeProfit } = ex
  const currentPrice = ex.currentPrice ?? null
  const riskReward = ex.riskReward ?? null
  const riskAmount = ex.riskAmount ?? null
  const rewardAmount = ex.rewardAmount ?? null

  const normalized = normalizeSymbol(symbol)
  if (!normalized) {
    issues.push({ field: 'symbol', message: `Malformed symbol "${symbol === null ? 'null' : symbol}".` })
  }

  const priceFields = [
    ['entry', entry],
    ['stopLoss', stopLoss],
    ['takeProfit', takeProfit],
    ['currentPrice', currentPrice],
  ]
  for (const [field, v] of priceFields) {
    if (v !== null && !(v > 0)) {
      issues.push({ field, message: `${field} must be a positive number (got ${v}).` })
    } else if (v !== null && v > 1e9) {
      issues.push({ field, message: `${field} is implausibly large (${v}).` })
    }
  }

  if (normalized) {
    const classMax = maxDecimalsFor(normalized)
    for (const [field, v] of priceFields) {
      if (v === null) continue
      // Sub-dollar instruments are conventionally quoted with more decimals
      // (XRPUSD 0.12345), so the 2-decimal class cap must not apply to them.
      const max = classMax === 2 && v > 0 && v < 1 ? 5 : classMax
      if (decimals(v) > max) {
        issues.push({
          field,
          message: `${field} has ${decimals(v)} decimals; ${normalized} conventionally uses at most ${max}.`,
        })
      }
    }
  }

  for (let i = 0; i < priceFields.length; i += 1) {
    for (let j = i + 1; j < priceFields.length; j += 1) {
      const [fi, vi] = priceFields[i]
      const [fj, vj] = priceFields[j]
      if (vi !== null && vj !== null && vi === vj) {
        issues.push({ field: fj, message: `${fj} duplicates ${fi} (${vi}).` })
      }
    }
  }

  // The documented failure mode: a live price silently used as the entry.
  // These are reported, never rearranged or "fixed".
  if (currentPrice !== null && entry !== null && currentPrice === entry) {
    issues.push({
      field: 'entry',
      message: `Entry (${entry}) is identical to the visible current price — confirm it was not substituted.`,
    })
  }
  if (currentPrice !== null && stopLoss !== null && currentPrice === stopLoss) {
    issues.push({
      field: 'stopLoss',
      message: `Stop loss (${stopLoss}) is identical to the visible current price — confirm it was not substituted.`,
    })
  }
  if (currentPrice !== null && takeProfit !== null && currentPrice === takeProfit) {
    issues.push({
      field: 'takeProfit',
      message: `Take profit (${takeProfit}) is identical to the visible current price — confirm it was not substituted.`,
    })
  }

  if (direction && entry !== null && entry > 0) {
    if (direction === 'BUY') {
      if (stopLoss !== null && stopLoss >= entry) {
        issues.push({ field: 'stopLoss', message: `Long trade: stop loss (${stopLoss}) must be below entry (${entry}).` })
      }
      if (takeProfit !== null && takeProfit <= entry) {
        issues.push({ field: 'takeProfit', message: `Long trade: take profit (${takeProfit}) must be above entry (${entry}).` })
      }
    } else {
      if (stopLoss !== null && stopLoss <= entry) {
        issues.push({ field: 'stopLoss', message: `Short trade: stop loss (${stopLoss}) must be above entry (${entry}).` })
      }
      if (takeProfit !== null && takeProfit >= entry) {
        issues.push({ field: 'takeProfit', message: `Short trade: take profit (${takeProfit}) must be below entry (${entry}).` })
      }
    }
  }

  if (entry !== null && stopLoss !== null && takeProfit !== null) {
    const risk = Math.abs(entry - stopLoss)
    const reward = Math.abs(takeProfit - entry)
    if (risk === 0) {
      issues.push({ field: 'riskReward', message: 'Risk is zero — entry equals stop loss.' })
    } else {
      const rr = reward / risk
      if (!(rr > 0) || !Number.isFinite(rr)) {
        issues.push({ field: 'riskReward', message: `Impossible R:R from entry/SL/TP (risk ${risk}, reward ${reward}).` })
      } else if (riskReward !== null && riskReward > 0) {
        const diff = Math.abs(rr - riskReward) / riskReward
        if (diff > 0.25) {
          issues.push({
            field: 'riskReward',
            message: `Reported R:R (${riskReward}) inconsistent with entry/SL/TP (computed ${rr.toFixed(2)}).`,
          })
        }
      }
    }
  }

  // Cash risk / reward figures printed on the tool must agree with the prices.
  if (riskAmount !== null && rewardAmount !== null && riskAmount > 0) {
    const rr = rewardAmount / riskAmount
    if (!Number.isFinite(rr) || rr <= 0) {
      issues.push({
        field: 'rewardAmount',
        message: `Impossible reward (${rewardAmount}) against risk (${riskAmount}).`,
      })
    } else if (riskReward !== null && riskReward > 0) {
      const diff = Math.abs(rr - riskReward) / riskReward
      if (diff > 0.25) {
        issues.push({
          field: 'riskReward',
          message: `Reported R:R (${riskReward}) inconsistent with the visible risk/reward amounts (computed ${rr.toFixed(2)}).`,
        })
      }
    }
  }

  if (ex.orderType) {
    const ot = String(ex.orderType).trim().toUpperCase()
    if (!['MARKET', 'LIMIT', 'STOP', 'STOP LIMIT'].includes(ot)) {
      issues.push({
        field: 'orderType',
        message: `Unrecognized order type "${ex.orderType}".`,
      })
    }
  }

  if (!direction && priceFields.some(([, v]) => v !== null)) {
    issues.push({ field: 'direction', message: 'Direction not determined — select long or short.' })
  }

  return issues
}
