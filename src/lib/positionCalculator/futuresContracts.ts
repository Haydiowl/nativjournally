import type { FuturesContract } from './types'

/**
 * Futures contracts for the Position Calculator.
 *
 * Source: tick size, tick value and point value were read directly from the
 * FreeTradeJournal Position Calculator's own "specs" card for each of the 24
 * contracts it offers, on 2026-10-06 (the live reference at
 * https://www.freetradejournal.com/position-size-calculator). Those figures
 * follow CME contract specifications, e.g. ES = 0.25 tick / $12.50 per tick /
 * $50 per point; MNQ = 0.25 / $0.50 / $2.
 *
 * `pointValue` is always `tickValue * ticksPerPoint`; it is stored explicitly so
 * the specification table can display it without recomputation.
 *
 * Contract sizes are NOT universal: some brokers offer different tick values
 * (notably on index futures), so the UI carries a "verify against your broker"
 * note (§26/§27).
 */
const c = (
  symbol: string,
  name: string,
  tickSize: number,
  tickValue: number,
  ticksPerPoint: number
): FuturesContract => ({
  symbol,
  name,
  tickSize,
  tickValue,
  ticksPerPoint,
  pointValue: Number((tickValue * ticksPerPoint).toFixed(10)),
})

export const FUTURES_CONTRACTS: FuturesContract[] = [
  c('ES', 'E-mini S&P 500', 0.25, 12.5, 4),
  c('MES', 'Micro E-mini S&P 500', 0.25, 1.25, 4),
  c('NQ', 'E-mini Nasdaq-100', 0.25, 5, 4),
  c('MNQ', 'Micro E-mini Nasdaq-100', 0.25, 0.5, 4),
  c('YM', 'E-mini Dow', 1, 5, 1),
  c('MYM', 'Micro E-mini Dow', 1, 0.5, 1),
  c('RTY', 'E-mini Russell 2000', 0.1, 5, 10),
  c('M2K', 'Micro E-mini Russell 2000', 0.1, 0.5, 10),
  c('CL', 'Crude Oil', 0.01, 10, 100),
  c('MCL', 'Micro Crude Oil', 0.01, 1, 100),
  c('NG', 'Natural Gas', 0.001, 10, 1000),
  c('GC', 'Gold', 0.1, 10, 10),
  c('MGC', 'Micro Gold', 0.1, 1, 10),
  c('SI', 'Silver', 0.005, 25, 200),
  c('SIL', 'Micro Silver', 0.005, 5, 200),
  c('HG', 'Copper', 0.0005, 12.5, 2000),
  c('ZB', '30-Year T-Bond', 0.03125, 31.25, 32),
  c('ZN', '10-Year T-Note', 0.015625, 15.625, 64),
  c('6E', 'Euro FX', 0.00005, 6.25, 20000),
  c('6B', 'British Pound', 0.0001, 6.25, 10000),
  c('6J', 'Japanese Yen', 0.0000005, 6.25, 2000000),
  c('ZC', 'Corn', 0.25, 12.5, 4),
  c('ZS', 'Soybeans', 0.25, 12.5, 4),
  c('ZW', 'Wheat', 0.25, 12.5, 4),
]

const BY_SYMBOL = new Map(FUTURES_CONTRACTS.map(x => [x.symbol, x]))

export function findFuturesContract(symbol: string): FuturesContract | undefined {
  return BY_SYMBOL.get(symbol)
}
