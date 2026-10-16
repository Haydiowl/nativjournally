/**
 * Position Calculator — shared types (Phase Final §33).
 *
 * All configuration and calculation concerns live under this folder so the
 * engine stays free of UI and browser state (§34).
 */

export type MarketMode = 'forex' | 'futures' | 'cfd'

export type RiskMode = 'percent' | 'fixed'

export type CurrencyCode =
  | 'USD' | 'EUR' | 'GBP' | 'JPY' | 'AUD' | 'CAD' | 'CHF' | 'NZD'
  | 'NGN' | 'CNY' | 'INR' | 'ZAR' | 'KES' | 'GHS' | 'AED' | 'SAR'
  | 'SGD' | 'HKD' | 'BRL' | 'MXN'
  | 'SEK' | 'NOK' | 'DKK' | 'PLN' | 'THB' | 'MYR' | 'PHP' | 'ILS' | 'TRY' | 'EGP'

export const SUPPORTED_CURRENCIES: CurrencyCode[] = [
  'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD',
  'NGN', 'CNY', 'INR', 'ZAR', 'KES', 'GHS', 'AED', 'SAR',
  'SGD', 'HKD', 'BRL', 'MXN',
  'SEK', 'NOK', 'DKK', 'PLN', 'THB', 'MYR', 'PHP', 'ILS', 'TRY', 'EGP',
]

/** How an exchange rate used for conversion was obtained (§11). */
export type RateSource = 'reference' | 'manual' | 'unavailable'

export interface ExchangeRate {
  /** Units of `to` per 1 unit of `from`. */
  rate: number
  source: RateSource
  /** Set when the rate is not trustworthy enough to calculate with. */
  note?: string
}

/** A tradeable Forex instrument. Metals are modelled explicitly, not as pairs. */
export interface ForexInstrument {
  symbol: string
  /** Grouping used by the selector; metals are their own group (§7). */
  group: 'Currency Pairs' | 'Metals'
  base: CurrencyCode
  quote: CurrencyCode
  /** Price move that equals one pip. */
  pipSize: number
  /** Base-currency units in one standard lot. */
  unitsPerLot: number
  /** Supported position-size increment, in lots. */
  lotIncrement: number
  /** Units in one mini lot / one micro lot, for display. */
  unitsPerMiniLot?: number
  unitsPerMicroLot?: number
  /** Pip size is derived for display but stated explicitly for clarity. */
  notes?: string
}

export interface FuturesContract {
  symbol: string
  name: string
  /** Smallest price increment. */
  tickSize: number
  /** Account-currency value of one tick, for one contract. */
  tickValue: number
  /** Account-currency value of one full point (1.00 of price). */
  pointValue: number
  /** Ticks that make up one point. */
  ticksPerPoint: number
}

/**
 * Verified Deriv CFD contract specification (Correction Phase 5).
 *
 * Applies to Deriv synthetic indices and Deriv crypto CFDs whose published
 * calc_mode is "CFD" / "CFD Leverage". Profit/loss model:
 *   P&L (USD) = volume × contractSize × price change.
 */
export interface CfdSpec {
  symbol: string
  /** Instrument name exactly as published in Deriv's pricing feed. */
  derivName: string
  family: 'crypto' | 'synthetic'
  /** Underlying units per 1.00 volume (Deriv MT5 contract size). */
  contractSize: number
  /** Published minimum volume (ROW feed; region note lives beside the entry). */
  volumeMin: number
  /** Published maximum single-ticket volume. */
  volumeLimit: number
  /** Smallest quoted price increment (Deriv pip_size / point_size). */
  pipSize: number
  /** Quoted price decimals (Deriv digits). */
  digits: number
}

export interface CalculatorInputs {
  mode: MarketMode
  accountCurrency: CurrencyCode
  accountBalance: number
  riskMode: RiskMode
  /** Percent of balance (when riskMode === 'percent'), else ignored. */
  riskPercent: number
  /** Absolute account-currency amount (when riskMode === 'fixed'). */
  riskFixed: number
  /** Forex: instrument symbol. Futures: contract symbol. CFD: catalog symbol. */
  symbol: string
  /**
   * Forex: stop distance in pips. Futures: stop distance in ticks.
   * CFD: stop distance in price points, or in ticks when stopUnit is 'ticks'.
   */
  stop: number
  /** Optional. Same unit as `stop`. */
  takeProfit: number | null
  /** Futures: points vs ticks. CFD: points (price units) vs ticks (pip multiples). */
  stopUnit: 'ticks' | 'points'
}

export interface RiskLevelRow {
  percent: number
  riskAmount: number
  lots: number | null
  contracts: number | null
  /** CFD volume at this risk level (null for other kinds). */
  volume: number | null
}

export interface ProfitTargetRow {
  rMultiple: number
  /** Distance in pips (forex), ticks (futures), or price points (CFD). */
  distance: number
  /** Account-currency profit at the rounded position size. */
  profit: number
}

export interface ForexResult {
  kind: 'forex'
  instrument: ForexInstrument
  targetRisk: number
  /** Exact, unrounded lots. */
  rawLots: number
  /** Rounded DOWN to the instrument increment — never above target risk. */
  lots: number
  miniLots: number
  microLots: number
  units: number
  /** Account-currency risk at the rounded size. */
  actualRisk: number
  /** Account-currency value of one pip at the rounded size. */
  pipValueAtSize: number
  /** Account-currency value of one pip for one standard lot. */
  pipValuePerLot: number | null
  riskPerStandardLot: number
  riskReward: number | null
  levels: RiskLevelRow[]
  targets: ProfitTargetRow[]
  /** Present when a conversion was required for the account currency. */
  conversion?: { pair: string; rate: number; source: RateSource }
}

export interface FuturesResult {
  kind: 'futures'
  contract: FuturesContract
  targetRisk: number
  rawContracts: number
  /** Always a whole number, rounded DOWN. */
  contracts: number
  actualRisk: number
  /** Account-currency risk of one contract at the entered stop. */
  riskPerContract: number
  stopTicks: number
  riskReward: number | null
  levels: RiskLevelRow[]
  targets: ProfitTargetRow[]
}

/**
 * Result for Deriv CFD instruments (crypto + synthetic indices).
 *
 * Volume is the MT5 trade volume ("lots" on the platform). Because contract
 * size is published per instrument, `underlyingUnits` states the equivalent
 * exposure (e.g. 0.35 BTC at contract size 1).
 */
export interface CfdResult {
  kind: 'cfd'
  spec: CfdSpec
  targetRisk: number
  /** Exact, unrounded volume. */
  rawVolume: number
  /** Rounded DOWN to multiples of the published minimum — never above target risk. */
  volume: number
  /** True when even one minimum-volume unit exceeds the target risk. */
  belowMin: boolean
  /** volume × contractSize — exposure in underlying units (BTC, index units…). */
  underlyingUnits: number
  /** Account-currency risk at the rounded volume. */
  actualRisk: number
  /** Account-currency risk of 1.00 volume at the entered stop. */
  riskPerVolume: number
  /** Stop distance converted to price units (points × 1.0 or ticks × pipSize). */
  stopPriceDistance: number
  riskReward: number | null
  levels: RiskLevelRow[]
  targets: ProfitTargetRow[]
}

export type CalculatorResult = ForexResult | FuturesResult | CfdResult

export interface ValidationIssue {
  field: keyof CalculatorInputs
  message: string
}
