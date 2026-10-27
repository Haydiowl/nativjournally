import type { CurrencyCode, ExchangeRate } from './types'

/**
 * Exchange-rate access for currency conversion (§11, §43).
 *
 * nativJournal has no live rate provider, so this module deliberately does NOT
 * invent one and never calls a network API while the user types. Instead it
 * resolves a rate from one of three clearly-labelled sources:
 *
 *  - `manual`    — a rate the user typed in. Highest trust of the three.
 *  - `reference` — a static, hard-coded reference value. It is NOT live and the
 *                   UI labels it as such, so the calculator can never appear
 *                   more accurate than its data.
 *  - `unavailable` — no rate is known, so no position size is produced at all
 *                   rather than a wrong one being shown.
 *
 * `REFERENCE_RATES` are USD-per-1-unit-of-currency midpoints used only as a
 * clearly-labelled fallback. Replace this table with a real provider to upgrade
 * the source to a genuine feed; no other code needs to change.
 */
export const REFERENCE_RATES: Partial<Record<CurrencyCode, number>> = {
  USD: 1,
  EUR: 1.08,
  GBP: 1.27,
  JPY: 0.0067,
  AUD: 0.66,
  CAD: 0.73,
  CHF: 1.12,
  NZD: 0.61,
  // Phase 2: approximate USD-per-unit midpoints for the preferred-currency
  // list (currency pegs are exact: AED 3.6725, SAR 3.75, HKD 7.8 per USD).
  // Floating rates drift — every consumer labels these "static reference, not
  // live", and a manual override always wins. Codes without an entry resolve
  // to 'unavailable' instead of a fabricated number.
  NGN: 0.00065,
  CNY: 0.14,
  INR: 0.0116,
  ZAR: 0.055,
  KES: 0.0078,
  GHS: 0.083,
  AED: 0.2723,
  SAR: 0.2667,
  SGD: 0.74,
  HKD: 0.1282,
  BRL: 0.18,
  MXN: 0.059,
}

export const RATE_SOURCE_LABEL: Record<ExchangeRate['source'], string> = {
  manual: 'Manually supplied',
  reference: 'Static reference — not live',
  unavailable: 'Unavailable',
}

export interface RateOverrides {
  /** `${FROM}${TO}` → user-supplied rate. */
  [pair: string]: number | undefined
}

/** True when the pair needs no conversion because quote === account. */
export function isSameCurrency(quote: CurrencyCode, account: CurrencyCode): boolean {
  return quote === account
}

/**
 * Resolve how many units of `to` equal 1 unit of `from`.
 * Rates are cross-derived through USD when no direct value is supplied.
 */
export function resolveRate(
  from: CurrencyCode,
  to: CurrencyCode,
  overrides: RateOverrides = {}
): ExchangeRate {
  if (from === to) return { rate: 1, source: 'manual' }

  const directKey = `${from}${to}`
  const direct = overrides[directKey]
  if (typeof direct === 'number' && Number.isFinite(direct) && direct > 0) {
    return { rate: direct, source: 'manual' }
  }

  const inverseKey = `${to}${from}`
  const inverse = overrides[inverseKey]
  if (typeof inverse === 'number' && Number.isFinite(inverse) && inverse > 0) {
    return { rate: 1 / inverse, source: 'manual' }
  }

  const usdPerFrom = REFERENCE_RATES[from]
  const usdPerTo = REFERENCE_RATES[to]
  if (
    Number.isFinite(usdPerFrom) &&
    Number.isFinite(usdPerTo) &&
    usdPerFrom > 0 &&
    usdPerTo > 0
  ) {
    return {
      rate: usdPerFrom / usdPerTo,
      source: 'reference',
      note: 'Static reference rate, not a live quote.',
    }
  }

  return {
    rate: NaN,
    source: 'unavailable',
    note: 'No exchange rate is available for this currency pair.',
  }
}

/** Human-readable description of how a rate was obtained. */
export function describeRate(rate: ExchangeRate, pairLabel: string): string {
  if (rate.source === 'unavailable') return `${pairLabel}: rate unavailable`
  const suffix = RATE_SOURCE_LABEL[rate.source]
  return `${pairLabel}: ${rate.rate.toFixed(6)} (${suffix})`
}
