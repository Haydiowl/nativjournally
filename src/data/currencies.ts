import type { CurrencyCode } from '../lib/positionCalculator/types'

/**
 * ISO 4217 currency metadata (Phase 2 — preferred currency selection).
 *
 * Codes follow ISO 4217 (maintained by SIX); names are the standard English
 * currency names. Symbols use the app's existing disambiguation convention
 * (A$, C$, NZ$): where glyphs overlap, a code prefix keeps every label
 * unambiguous (CN¥ vs ¥, S$/HK$/MX$/R$ families, KSh/GH₵/AED/SAR words).
 *
 * `decimals` is display precision: 0 for zero-decimal JPY, 2 everywhere else
 * in scope (no 3-decimal units like BHD/KWD are included).
 *
 * `hasReferenceRate` marks the 20 codes the app can convert WITHOUT user
 * input (static USD-per-unit reference table in rates.ts, explicitly
 * labelled non-live). Codes without one resolve through the existing manual
 * override or the honest 'unavailable' path — never a fabricated rate.
 */
export interface CurrencyMeta {
  code: CurrencyCode
  name: string
  /** Unambiguous display prefix, including any trailing space. */
  symbol: string
  decimals: number
  hasReferenceRate: boolean
}

export const CURRENCIES: CurrencyMeta[] = [
  { code: 'USD', name: 'US Dollar', symbol: '$', decimals: 2, hasReferenceRate: true },
  { code: 'EUR', name: 'Euro', symbol: '€', decimals: 2, hasReferenceRate: true },
  { code: 'GBP', name: 'British Pound', symbol: '£', decimals: 2, hasReferenceRate: true },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', decimals: 0, hasReferenceRate: true },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', decimals: 2, hasReferenceRate: true },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$', decimals: 2, hasReferenceRate: true },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF ', decimals: 2, hasReferenceRate: true },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', decimals: 2, hasReferenceRate: true },
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', decimals: 2, hasReferenceRate: true },
  { code: 'CNY', name: 'Chinese Yuan', symbol: 'CN¥', decimals: 2, hasReferenceRate: true },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', decimals: 2, hasReferenceRate: true },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R', decimals: 2, hasReferenceRate: true },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh ', decimals: 2, hasReferenceRate: true },
  { code: 'GHS', name: 'Ghanaian Cedi', symbol: 'GH₵', decimals: 2, hasReferenceRate: true },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED ', decimals: 2, hasReferenceRate: true },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR ', decimals: 2, hasReferenceRate: true },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', decimals: 2, hasReferenceRate: true },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', decimals: 2, hasReferenceRate: true },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', decimals: 2, hasReferenceRate: true },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$', decimals: 2, hasReferenceRate: true },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr ', decimals: 2, hasReferenceRate: false },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr ', decimals: 2, hasReferenceRate: false },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr ', decimals: 2, hasReferenceRate: false },
  { code: 'PLN', name: 'Polish Zloty', symbol: 'zł ', decimals: 2, hasReferenceRate: false },
  { code: 'THB', name: 'Thai Baht', symbol: '฿', decimals: 2, hasReferenceRate: false },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM ', decimals: 2, hasReferenceRate: false },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱', decimals: 2, hasReferenceRate: false },
  { code: 'ILS', name: 'Israeli Shekel', symbol: '₪', decimals: 2, hasReferenceRate: false },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺', decimals: 2, hasReferenceRate: false },
  { code: 'EGP', name: 'Egyptian Pound', symbol: 'E£ ', decimals: 2, hasReferenceRate: false },
]

const BY_CODE = new Map<CurrencyCode, CurrencyMeta>(CURRENCIES.map(c => [c.code, c]))

export const currencyMeta = (code: string): CurrencyMeta | undefined =>
  BY_CODE.get(code as CurrencyCode)

/** Dropdown label: readable name plus unambiguous ISO code. */
export const currencyLabel = (code: CurrencyCode): string => {
  const meta = BY_CODE.get(code)
  return meta ? `${meta.name} (${meta.code})` : code
}
