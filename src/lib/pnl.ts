import type { Trade } from '../data/trades'
import { findForexInstrument } from './positionCalculator/forexInstruments'
import { findFuturesContract } from './positionCalculator/futuresContracts'
import { resolveRate } from './positionCalculator/rates'
import { INSTRUMENTS } from '../data/instruments'

/**
 * Central P&L calculation service (Correction Phase 3).
 *
 * Every displayed or stored P&L figure in nativJournal derives from this
 * module. The formulas are instrument-aware and deterministic:
 *
 *  - Forex (and metals modelled as lots/units): the trade quantity is a LOT
 *    count. P&L = signed price move × (lots × units-per-lot), computed in the
 *    pair's QUOTE currency, then converted to the account currency via
 *    `resolveRate` (static reference rates — clearly labelled, never a
 *    fabricated live feed).
 *  - Futures: the quantity is a CONTRACT count. P&L = signed price move ×
 *    point-value × contracts, using verified CME tick/point values.
 *  - Everything else (stocks, crypto spot, commodity/index CFDs, and any
 *    unrecognised symbol): the quantity is a UNIT count, so
 *    P&L = signed price move × quantity. This matches how the app has always
 *    treated share-style instruments, so historical stock trades are unchanged.
 *  - Deriv synthetic indices have no verified contract multiplier in this app,
 *    so they return an explicit unsupported result instead of a fabricated
 *    number.
 *
 * Conventions (documented, applied everywhere):
 *  - Account currency is USD (the app formats every money value in USD).
 *  - `pnl` (stored and displayed) is NET P&L: gross minus the trade's `fee`,
 *    when a fee is recorded. Trades without a fee are unaffected.
 *  - `pnlPercent` is the PRICE-RETURN percentage (signed price move ÷ entry
 *    price), the app's historical convention. It is not return-on-capital.
 *  - Open trades contribute 0 realized P&L. Unrealized P&L needs a current
 *    market price, which Trade records do not store — so it is not supported
 *    rather than guessed.
 *  - Unsupported instruments keep their previously stored P&L in display
 *    paths (`pnlFor`) and are flagged, never silently zeroed.
 */

export const ACCOUNT_CURRENCY = 'USD' as const

export type PnlMethod = 'forex-lots' | 'futures-points' | 'share-units' | 'unsupported'

export interface TradePnlResult {
  supported: boolean
  method: PnlMethod
  /** Signed price move (exit − entry for longs, reversed for shorts). */
  priceMove: number | null
  /** Gross P&L in USD before fees. Null when unsupported or not closed. */
  grossPnl: number | null
  /** Net P&L in USD after fees. Null when unsupported or not closed. */
  netPnl: number | null
  /** Price-return percentage (signed). Null when unsupported or not closed. */
  pnlPercent: number | null
  /** Quote currency the raw P&L was computed in before conversion. */
  quoteCurrency: string | null
  /** How the quote→account rate was obtained, when conversion applied. */
  rateSource: 'same-currency' | 'manual' | 'reference' | 'unavailable' | null
  /** Set when supported === false. */
  reason?: string
  /** True when the trade is still open (no realized P&L). */
  open: boolean
}

const roundMoney = (v: number): number => Math.round(v * 100) / 100
/** Kill float dust without destroying instrument precision (forex needs 5dp). */
export const cleanPrice = (v: number): number =>
  Number.isFinite(v) ? Number(v.toFixed(8)) : v

const SYNTHETIC_CATEGORY = 'Deriv Synthetic Indices'

const syntheticBySymbol = new Map(INSTRUMENTS.map(i => [i.symbol, i]))

/**
 * Signed (exit − entry) for the trade's direction.
 * buy: long — profits when exit > entry. sell: short — profits when exit < entry.
 */
export const signedMove = (side: Trade['side'], entry: number, exit: number): number =>
  side === 'buy' ? exit - entry : entry - exit

/**
 * Compute the full P&L picture for one trade from its stored inputs.
 * Pure: no store access, no formatting, no side effects.
 */
export function computeTradePnl(
  trade: Pick<Trade, 'symbol' | 'side' | 'quantity' | 'entryPrice' | 'exitPrice' | 'status' | 'fee'>,
  accountCurrency: typeof ACCOUNT_CURRENCY = ACCOUNT_CURRENCY
): TradePnlResult {
  const open = trade.status !== 'closed' || !(trade.exitPrice > 0)
  const base = { open } as const

  if (open) {
    return {
      supported: true,
      method: 'share-units',
      priceMove: null,
      grossPnl: null,
      netPnl: null,
      pnlPercent: null,
      quoteCurrency: null,
      rateSource: null,
      ...base,
    }
  }

  const entry = trade.entryPrice
  const exit = trade.exitPrice
  const qty = trade.quantity
  const move = signedMove(trade.side, entry, exit)
  const fee = typeof trade.fee === 'number' && Number.isFinite(trade.fee) ? trade.fee : 0

  const unsupported = (reason: string): TradePnlResult => ({
    supported: false,
    method: 'unsupported',
    priceMove: move,
    grossPnl: null,
    netPnl: null,
    pnlPercent: null,
    quoteCurrency: null,
    rateSource: null,
    reason,
    ...base,
  })

  if (!(entry > 0) || !(qty > 0)) {
    return unsupported('missing-or-invalid-inputs')
  }

  const finish = (
    method: PnlMethod,
    gross: number,
    quoteCurrency: string | null,
    rateSource: TradePnlResult['rateSource']
  ): TradePnlResult => ({
    supported: true,
    method,
    priceMove: move,
    grossPnl: gross,
    netPnl: gross - fee,
    pnlPercent: (move / entry) * 100,
    quoteCurrency,
    rateSource,
    ...base,
  })

  // ── Forex / metals (lot-denominated, verified pip conventions) ──────────
  const fx = findForexInstrument(trade.symbol)
  if (fx) {
    const units = qty * fx.unitsPerLot
    const grossQuote = move * units
    if (fx.quote === accountCurrency) {
      return finish('forex-lots', grossQuote, fx.quote, 'same-currency')
    }
    const rate = resolveRate(fx.quote, accountCurrency)
    if (rate.source === 'unavailable' || !Number.isFinite(rate.rate)) {
      return unsupported(`no-conversion-rate-${fx.quote}-to-${accountCurrency}`)
    }
    return finish('forex-lots', grossQuote * rate.rate, fx.quote, rate.source)
  }

  // ── Futures (contract-denominated, verified point values) ───────────────
  const fut = findFuturesContract(trade.symbol)
  if (fut) {
    return finish('futures-points', move * fut.pointValue * qty, accountCurrency, 'same-currency')
  }

  // ── Deriv synthetic indices: no verified multiplier → never guess ───────
  const instrument = syntheticBySymbol.get(trade.symbol)
  if (instrument && instrument.category === SYNTHETIC_CATEGORY) {
    return unsupported('missing-contract-multiplier')
  }

  // ── Share/unit-denominated (stocks, crypto spot, CFDs, unknown symbols) ─
  return finish('share-units', move * qty, accountCurrency, 'same-currency')
}

/**
 * Derived pnl/pnlPercent for storage or display.
 * Supported trades get freshly computed values; unsupported instruments keep
 * their previously stored figures (data is never destroyed or invented).
 */
export function withDerivedPnl<T extends Pick<Trade, 'symbol' | 'side' | 'quantity' | 'entryPrice' | 'exitPrice' | 'status' | 'fee' | 'pnl' | 'pnlPercent'>>(trade: T): T {
  const r = computeTradePnl(trade)
  if (!r.supported) return { ...trade }
  if (!r.open) {
    return { ...trade, pnl: roundMoney(r.netPnl as number), pnlPercent: roundMoney(r.pnlPercent as number) }
  }
  return { ...trade, pnl: 0, pnlPercent: 0 }
}

/** P&L to display/aggregate: computed when supported, stored value otherwise. */
export function pnlFor(trade: Trade): number {
  const r = computeTradePnl(trade)
  if (!r.supported) return trade.pnl
  return r.open ? 0 : roundMoney(r.netPnl as number)
}

/** Price-return percentage following the documented convention. */
export function pnlPercentFor(trade: Trade): number {
  const r = computeTradePnl(trade)
  if (!r.supported) return trade.pnlPercent
  return r.open ? 0 : roundMoney(r.pnlPercent as number)
}

/**
 * Currency-denominated risk from the stop loss, using the same
 * instrument maths as P&L. Null when no usable stop is recorded.
 */
export function computeTradeRisk(
  trade: Pick<Trade, 'symbol' | 'side' | 'quantity' | 'entryPrice' | 'stopLoss' | 'status'>,
  accountCurrency: typeof ACCOUNT_CURRENCY = ACCOUNT_CURRENCY
): number | null {
  const sl = trade.stopLoss
  if (sl == null || !(sl > 0) || !(trade.entryPrice > 0) || !(trade.quantity > 0)) return null
  const dist = Math.abs(trade.entryPrice - sl)
  const fx = findForexInstrument(trade.symbol)
  if (fx) {
    const units = trade.quantity * fx.unitsPerLot
    const riskQuote = dist * units
    if (fx.quote === accountCurrency) return riskQuote
    const rate = resolveRate(fx.quote, accountCurrency)
    if (rate.source === 'unavailable' || !Number.isFinite(rate.rate)) return null
    return riskQuote * rate.rate
  }
  const fut = findFuturesContract(trade.symbol)
  if (fut) return dist * fut.pointValue * trade.quantity
  const instrument = syntheticBySymbol.get(trade.symbol)
  if (instrument && instrument.category === SYNTHETIC_CATEGORY) return null
  return dist * trade.quantity
}

/** R-multiple on NET P&L over currency risk. Null when risk is unknown. */
export function rMultipleFor(trade: Trade): number | null {
  if (trade.status !== 'closed') return null
  const risk = computeTradeRisk(trade)
  if (risk == null || !(risk > 0)) return null
  return pnlFor(trade) / risk
}
