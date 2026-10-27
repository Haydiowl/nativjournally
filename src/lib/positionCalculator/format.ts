import type { CurrencyCode } from './types'
import { CURRENCIES, currencyMeta } from '../../data/currencies'

/**
 * Display formatting for the Position Calculator (§35).
 *
 * Formatting lives here so the engine keeps full precision and only the display
 * boundary rounds. Lots keep their configured increment (0.50 stays 0.50, it is
 * never shown as 1), and money is shown to cents because that is the precision
 * risk is actually tracked in.
 */

const CURRENCY_SIGN: Record<CurrencyCode, string> = Object.fromEntries(
  CURRENCIES.map(c => [c.code, c.symbol])
) as Record<CurrencyCode, string>

export function currencySymbol(code: CurrencyCode): string {
  return CURRENCY_SIGN[code] ?? `${code} `
}

/** Money in a currency's own precision. `signed` adds an explicit `+` to gains.
 * Sign placement follows the app-wide money() convention: `$-12.50`, `+$8.00`. */
export function formatMoney(value: number, currency: CurrencyCode = 'USD', signed = false): string {
  if (!Number.isFinite(value)) return '—'
  const decimals = currencyMeta(currency)?.decimals ?? 2
  const body = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
  if (value < 0) return `${currencySymbol(currency)}-${body}`
  if (signed && value > 0) return `+${currencySymbol(currency)}${body}`
  return `${currencySymbol(currency)}${body}`
}

/**
 * Lot size at the instrument's configured increment (2 decimals for 0.01 steps).
 * Never collapses a size: 1.00 renders as "1.00", not "1".
 */
export function formatLots(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return value.toFixed(2)
}

/**
 * CFD trade volume: Deriv minimums can be finer than 0.01 (e.g. 0.005), so
 * up to 4 decimals are kept and trailing zeros trimmed (0.5000 → "0.5",
 * 1000.0000 → "1000").
 */
export function formatVolume(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const [whole, frac] = value.toFixed(4).split('.')
  const trimmed = frac.replace(/0+$/, '')
  return trimmed ? `${whole}.${trimmed}` : whole
}

/** Whole-number contracts. */
export function formatContracts(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return String(Math.trunc(value))
}

/** Compact number for units, e.g. 50,000 */
export function formatUnits(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return Math.round(value).toLocaleString('en-US')
}

/** Pip/tick/point distances keep up to 4 decimals so metals show correctly;
 * sub-0.0001 values (e.g. 5-digit crypto pips) fall back to significant digits. */
export function formatDistance(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Number.isInteger(value)) return String(value)
  if (value !== 0 && Math.abs(value) < 0.0001) return String(Number(value.toPrecision(6)))
  return value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')
}

/** Percent with one decimal, e.g. 1.0 */
export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return `${value.toFixed(1)}%`
}

/** Ratio like "1 : 2" */
export function formatRatio(ratio: number | null): string {
  if (ratio === null || !Number.isFinite(ratio)) return '—'
  return `1 : ${Number(ratio.toFixed(4))}`
}

/** Raw spec numbers: strip trailing float noise (0.0000005 stays exact). */
export function formatSpecNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Number.isInteger(value)) return value.toLocaleString('en-US')
  return String(Number(value.toPrecision(12)))
}
