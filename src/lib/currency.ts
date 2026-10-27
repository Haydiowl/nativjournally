import { resolveRate, type RateOverrides } from './positionCalculator/rates'
import type { CurrencyCode } from './positionCalculator/types'
import { formatMoney } from './positionCalculator/format'

/**
 * Display conversion for USD-denominated stored amounts (Phase 2).
 *
 * The single traceable path from stored money to presented money:
 * - Stored trade P&L/fees are USD (lib/pnl.ts); starting balances are
 *   user-entered numbers documented as USD-denominated.
 * - This layer converts USD → display currency and NOTHING ELSE. It never
 *   writes back, never rounds (full precision through; `formatMoney` rounds
 *   once at the display boundary), and never converts twice — callers pass
 *   source-unit USD values and receive display values.
 * - When no rate exists, the ORIGINAL USD amount is returned with
 *   `converted: false` so the UI shows real dollars plus a limitation note
 *   instead of a fabricated figure or NaN.
 */

export type ConversionSource = 'same' | 'manual' | 'reference' | 'unavailable'

export interface Conversion {
  /** Converted amount at full precision (or the original USD when unconverted). */
  value: number
  converted: boolean
  source: ConversionSource
  rate: number | null
  /** Human trace, e.g. "USD → NGN @ 1538.461538 (Static reference — not live)". */
  rateLabel: string
}

export function convertFromUsd(
  valueUsd: number,
  to: CurrencyCode,
  overrides: RateOverrides = {}
): Conversion {
  if (!Number.isFinite(valueUsd)) {
    return { value: NaN, converted: false, source: 'unavailable', rate: null, rateLabel: 'Invalid amount' }
  }
  if (to === 'USD') {
    return { value: valueUsd, converted: false, source: 'same', rate: 1, rateLabel: 'USD (no conversion)' }
  }
  const r = resolveRate('USD', to, overrides)
  if (r.source === 'unavailable' || !Number.isFinite(r.rate)) {
    return {
      value: valueUsd,
      converted: false,
      source: 'unavailable',
      rate: null,
      rateLabel: `USD → ${to}: rate unavailable`,
    }
  }
  const source: ConversionSource = r.source === 'manual' ? 'manual' : 'reference'
  const label =
    source === 'manual'
      ? `USD → ${to} @ ${r.rate} (manually supplied)`
      : `USD → ${to} @ ${r.rate} (Static reference — not live)`
  return { value: valueUsd * (r.rate as number), converted: true, source, rate: r.rate as number, rateLabel: label }
}

export interface DisplayMoney {
  /** Final display string in the target currency's own precision. */
  text: string
  converted: boolean
  source: ConversionSource
  rateLabel: string
  originalUsd: number
}

/** Convert-then-format in one step; unconverted amounts render as USD. */
export function formatAccountMoney(
  valueUsd: number,
  currency: CurrencyCode,
  overrides: RateOverrides = {},
  signed = false
): DisplayMoney {
  const c = convertFromUsd(valueUsd, currency, overrides)
  return {
    text: formatMoney(c.value, c.converted ? currency : 'USD', signed),
    converted: c.converted,
    source: c.source,
    rateLabel: c.rateLabel,
    originalUsd: valueUsd,
  }
}
