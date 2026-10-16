import type { ForexInstrument } from './types'

/**
 * Forex instruments for the Position Calculator.
 *
 * Symbol list and names follow the FreeTradeJournal calculator's Forex
 * instrument list (26 symbols, read from the live reference on 2026-10-06).
 * `pipSize` and `unitsPerLot` are the standard market conventions:
 *
 * - Most pairs: pip = 0.0001, one standard lot = 100,000 base units.
 * - JPY-quoted pairs: pip = 0.01 (USDJPY, EURJPY, GBPJPY, CADJPY, CHFJPY, NZDJPY).
 * - Gold (XAUUSD): pip = 0.1 oz, one standard lot = 100 oz.
 * - Silver (XAGUSD): pip = 0.01 oz, one standard lot = 5,000 oz.
 *
 * Metals are modelled with their own units/pip rather than being treated as
 * ordinary pairs (§7). Broker contract sizes for metals and CFDs do vary, so the
 * UI carries a "verify against your broker" note (§26/§27).
 */
const pair = (symbol: string, base: ForexInstrument['base'], quote: ForexInstrument['quote']): ForexInstrument => ({
  symbol,
  group: 'Currency Pairs',
  base,
  quote,
  pipSize: quote === 'JPY' ? 0.01 : 0.0001,
  unitsPerLot: 100_000,
  lotIncrement: 0.01,
  unitsPerMiniLot: 10_000,
  unitsPerMicroLot: 1_000,
})

export const FOREX_INSTRUMENTS: ForexInstrument[] = [
  pair('EURUSD', 'EUR', 'USD'),
  pair('GBPUSD', 'GBP', 'USD'),
  pair('USDJPY', 'USD', 'JPY'),
  pair('USDCHF', 'USD', 'CHF'),
  pair('USDCAD', 'USD', 'CAD'),
  pair('AUDUSD', 'AUD', 'USD'),
  pair('NZDUSD', 'NZD', 'USD'),
  pair('EURGBP', 'EUR', 'GBP'),
  pair('EURJPY', 'EUR', 'JPY'),
  pair('GBPJPY', 'GBP', 'JPY'),
  pair('AUDJPY', 'AUD', 'JPY'),
  pair('CADJPY', 'CAD', 'JPY'),
  pair('CHFJPY', 'CHF', 'JPY'),
  pair('NZDJPY', 'NZD', 'JPY'),
  pair('EURAUD', 'EUR', 'AUD'),
  pair('EURCHF', 'EUR', 'CHF'),
  pair('EURCAD', 'EUR', 'CAD'),
  pair('EURNZD', 'EUR', 'NZD'),
  pair('GBPAUD', 'GBP', 'AUD'),
  pair('GBPCAD', 'GBP', 'CAD'),
  pair('GBPCHF', 'GBP', 'CHF'),
  pair('GBPNZD', 'GBP', 'NZD'),
  pair('AUDCAD', 'AUD', 'CAD'),
  pair('AUDNZD', 'AUD', 'NZD'),
  // Metals — quote currency is USD but units/pip differ from FX pairs.
  {
    symbol: 'XAUUSD',
    group: 'Metals',
    base: 'USD',
    quote: 'USD',
    pipSize: 0.1,
    unitsPerLot: 100,
    lotIncrement: 0.01,
    unitsPerMiniLot: 10,
    unitsPerMicroLot: 1,
    notes: 'Gold: one pip is 0.1 oz; one standard lot is 100 oz.',
  },
  {
    symbol: 'XAGUSD',
    group: 'Metals',
    base: 'USD',
    quote: 'USD',
    pipSize: 0.01,
    unitsPerLot: 5_000,
    lotIncrement: 0.01,
    unitsPerMiniLot: 500,
    unitsPerMicroLot: 50,
    notes: 'Silver: one pip is 0.01 oz; one standard lot is 5,000 oz.',
  },
]

const BY_SYMBOL = new Map(FOREX_INSTRUMENTS.map(i => [i.symbol, i]))

export function findForexInstrument(symbol: string): ForexInstrument | undefined {
  return BY_SYMBOL.get(symbol)
}
