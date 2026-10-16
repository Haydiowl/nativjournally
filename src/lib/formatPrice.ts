/**
 * Price formatting for instrument prices.
 *
 * Trade prices are NOT money amounts: a 5-decimal forex entry (1.08542) must
 * never render as 1.09, because that misreports the value the trader entered.
 * Two decimals stay the default so equities and indices look exactly as before
 * (185.5 -> "185.50"); extra decimals are shown only when the stored value
 * genuinely has them.
 *
 * Money figures (P&L, fees, balances) are conventionally 2dp and must keep
 * using `toFixed(2)` — this helper is for prices only.
 */
export const formatPrice = (value: number): string => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  const raw = String(value)
  const dot = raw.indexOf('.')
  if (dot < 0 || !raw.includes('e')) {
    const decimals = dot < 0 ? 0 : raw.length - dot - 1
    if (decimals <= 2) return value.toFixed(2)
  }
  return raw
}

/** `formatPrice` with a leading `$`, for the common inline case. */
export const formatPriceUsd = (value: number): string => `$${formatPrice(value)}`