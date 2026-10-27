/**
 * Verified Deriv CFD contract specifications (Correction Phase 5).
 *
 * Every entry was read from Deriv's own live pricing feed — the same data
 * behind the published trading-specifications tables:
 *   https://deriv-static-pricingfeedv2.firebaseio.com/n8n/row/prod/dynamic_trading_specs.json
 *   https://deriv-static-pricingfeedv2.firebaseio.com/n8n/eu/prod/dynamic_trading_specs.json
 * Feed snapshot used here: last_updated 2026-10-05, verified 2026-10-11.
 *
 * Model (verified against the feed's calc_mode + contract_size + the Deriv
 * multipliers documentation for P&L structure):
 *   Profit/Loss (USD) = volume × contract_size × price change
 * All entries settle in USD (profit_currency: USD), so no conversion applies.
 *
 * Minimum-volume note: Deriv publishes volume_min per account region and the
 * values differ for some instruments (EU vs ROW). The ROW feed is canonical
 * here because it covers the full catalog; per-entry comments record EU
 * differences. Check your own account region's minimum before trading.
 *
 * Volume-step note: Deriv's feed does not publish volume_step. Rounding is
 * therefore done in multiples of volume_min (see the engine): on MetaTrader 5
 * a symbol's minimum volume is always an exact multiple of its step, so every
 * multiple of the minimum is a valid, step-compliant volume on every region.
 * Your broker may allow finer steps than this calculator uses; it never
 * produces a size above the risk target or below the published minimum.
 */
import type { CfdSpec } from './types'

export const DERIV_SPECS: Record<string, CfdSpec> = {
  V10: { symbol: 'V10', derivName: 'Volatility 10 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.5, volumeLimit: 1280, pipSize: 0.001, digits: 3 },
  V25: { symbol: 'V25', derivName: 'Volatility 25 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.5, volumeLimit: 1000, pipSize: 0.001, digits: 3 },
  V50: { symbol: 'V50', derivName: 'Volatility 50 Index', family: 'synthetic', contractSize: 1, volumeMin: 4, volumeLimit: 12000, pipSize: 0.0001, digits: 4 },
  V75: { symbol: 'V75', derivName: 'Volatility 75 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.01, volumeLimit: 50, pipSize: 0.01, digits: 2 }, // EU feed differs — volume_min: EU 0.001 vs ROW 0.01
  V100: { symbol: 'V100', derivName: 'Volatility 100 Index', family: 'synthetic', contractSize: 1, volumeMin: 1, volumeLimit: 1000, pipSize: 0.01, digits: 2 },
  V10s: { symbol: 'V10s', derivName: 'Volatility 10 (1s) Index', family: 'synthetic', contractSize: 1, volumeMin: 0.5, volumeLimit: 810, pipSize: 0.01, digits: 2 },
  V25s: { symbol: 'V25s', derivName: 'Volatility 25 (1s) Index', family: 'synthetic', contractSize: 1, volumeMin: 0.005, volumeLimit: 4, pipSize: 0.01, digits: 2 },
  V50s: { symbol: 'V50s', derivName: 'Volatility 50 (1s) Index', family: 'synthetic', contractSize: 1, volumeMin: 0.005, volumeLimit: 6, pipSize: 0.01, digits: 2 },
  V75s: { symbol: 'V75s', derivName: 'Volatility 75 (1s) Index', family: 'synthetic', contractSize: 1, volumeMin: 0.05, volumeLimit: 240, pipSize: 0.01, digits: 2 },
  V100s: { symbol: 'V100s', derivName: 'Volatility 100 (1s) Index', family: 'synthetic', contractSize: 1, volumeMin: 1, volumeLimit: 900, pipSize: 0.01, digits: 2 },
  V250s: { symbol: 'V250s', derivName: 'Volatility 250 (1s) Index', family: 'synthetic', contractSize: 1, volumeMin: 10, volumeLimit: 50, pipSize: 1e-05, digits: 5 },
  BOOM50: { symbol: 'BOOM50', derivName: 'Boom 50 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.1, volumeLimit: 200, pipSize: 0.0001, digits: 4 },
  BOOM150: { symbol: 'BOOM150', derivName: 'Boom 150 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.5, volumeLimit: 1300, pipSize: 0.0001, digits: 4 },
  BOOM300: { symbol: 'BOOM300', derivName: 'Boom 300 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.5, volumeLimit: 1000, pipSize: 0.001, digits: 3 },
  BOOM500: { symbol: 'BOOM500', derivName: 'Boom 500 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.2, volumeLimit: 500, pipSize: 0.001, digits: 3 },
  BOOM600: { symbol: 'BOOM600', derivName: 'Boom 600 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.2, volumeLimit: 470, pipSize: 0.001, digits: 3 },
  BOOM900: { symbol: 'BOOM900', derivName: 'Boom 900 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.2, volumeLimit: 340, pipSize: 0.001, digits: 3 },
  BOOM1000: { symbol: 'BOOM1000', derivName: 'Boom 1000 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.2, volumeLimit: 250, pipSize: 0.0001, digits: 4 },
  CRASH50: { symbol: 'CRASH50', derivName: 'Crash 50 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.1, volumeLimit: 200, pipSize: 0.0001, digits: 4 },
  CRASH150: { symbol: 'CRASH150', derivName: 'Crash 150 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.5, volumeLimit: 1230, pipSize: 0.0001, digits: 4 },
  CRASH300: { symbol: 'CRASH300', derivName: 'Crash 300 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.5, volumeLimit: 515, pipSize: 0.001, digits: 3 },
  CRASH500: { symbol: 'CRASH500', derivName: 'Crash 500 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.2, volumeLimit: 730, pipSize: 0.001, digits: 3 },
  CRASH600: { symbol: 'CRASH600', derivName: 'Crash 600 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.2, volumeLimit: 100, pipSize: 0.001, digits: 3 },
  CRASH900: { symbol: 'CRASH900', derivName: 'Crash 900 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.2, volumeLimit: 160, pipSize: 0.001, digits: 3 },
  CRASH1000: { symbol: 'CRASH1000', derivName: 'Crash 1000 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.2, volumeLimit: 600, pipSize: 0.0001, digits: 4 },
  JUMP10: { symbol: 'JUMP10', derivName: 'Jump 10 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.01, volumeLimit: 20, pipSize: 0.01, digits: 2 },
  JUMP25: { symbol: 'JUMP25', derivName: 'Jump 25 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.01, volumeLimit: 7, pipSize: 0.01, digits: 2 },
  JUMP50: { symbol: 'JUMP50', derivName: 'Jump 50 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.01, volumeLimit: 10, pipSize: 0.01, digits: 2 },
  JUMP75: { symbol: 'JUMP75', derivName: 'Jump 75 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.01, volumeLimit: 20, pipSize: 0.01, digits: 2 },
  JUMP100: { symbol: 'JUMP100', derivName: 'Jump 100 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.1, volumeLimit: 380, pipSize: 0.01, digits: 2 }, // EU feed differs — volume_min: EU 0.01 vs ROW 0.1
  STEP: { symbol: 'STEP', derivName: 'Step Index', family: 'synthetic', contractSize: 10, volumeMin: 0.1, volumeLimit: 270, pipSize: 0.1, digits: 1 },
  STEP200: { symbol: 'STEP200', derivName: 'Step Index 200', family: 'synthetic', contractSize: 10, volumeMin: 0.1, volumeLimit: 70, pipSize: 0.1, digits: 1 },
  STEP300: { symbol: 'STEP300', derivName: 'Step Index 300', family: 'synthetic', contractSize: 10, volumeMin: 0.1, volumeLimit: 40, pipSize: 0.1, digits: 1 },
  STEP400: { symbol: 'STEP400', derivName: 'Step Index 400', family: 'synthetic', contractSize: 10, volumeMin: 0.1, volumeLimit: 45, pipSize: 0.1, digits: 1 },
  STEP500: { symbol: 'STEP500', derivName: 'Step Index 500', family: 'synthetic', contractSize: 10, volumeMin: 0.1, volumeLimit: 80, pipSize: 0.1, digits: 1 }, // EU feed differs — volume_min: EU 0.01 vs ROW 0.1
  RANGEBREAK100: { symbol: 'RANGEBREAK100', derivName: 'Range Break 100 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.01, volumeLimit: 15, pipSize: 0.1, digits: 1 },
  RANGEBREAK200: { symbol: 'RANGEBREAK200', derivName: 'Range Break 200 Index', family: 'synthetic', contractSize: 1, volumeMin: 0.01, volumeLimit: 20, pipSize: 0.1, digits: 1 },
  DSI10: { symbol: 'DSI10', derivName: 'Drift Switch Index 10', family: 'synthetic', contractSize: 1, volumeMin: 0.1, volumeLimit: 170, pipSize: 0.01, digits: 2 }, // EU feed differs — volume_min: EU 0.01 vs ROW 0.1
  DSI20: { symbol: 'DSI20', derivName: 'Drift Switch Index 20', family: 'synthetic', contractSize: 1, volumeMin: 0.1, volumeLimit: 190, pipSize: 0.01, digits: 2 }, // EU feed differs — volume_min: EU 0.01 vs ROW 0.1
  DSI30: { symbol: 'DSI30', derivName: 'Drift Switch Index 30', family: 'synthetic', contractSize: 1, volumeMin: 0.1, volumeLimit: 100, pipSize: 0.01, digits: 2 }, // EU feed differs — volume_min: EU 0.01 vs ROW 0.1
  VSWITCHLOW: { symbol: 'VSWITCHLOW', derivName: 'VolSwitch Low Vol Index', family: 'synthetic', contractSize: 1, volumeMin: 0.1, volumeLimit: 50, pipSize: 0.01, digits: 2 },
  VSWITCHMED: { symbol: 'VSWITCHMED', derivName: 'VolSwitch Medium Vol Index', family: 'synthetic', contractSize: 1, volumeMin: 0.1, volumeLimit: 30, pipSize: 0.01, digits: 2 },
  VSWITCHHIGH: { symbol: 'VSWITCHHIGH', derivName: 'VolSwitch High Vol Index', family: 'synthetic', contractSize: 1, volumeMin: 0.1, volumeLimit: 190, pipSize: 0.01, digits: 2 },
  BTCUSD: { symbol: 'BTCUSD', derivName: 'BTCUSD', family: 'crypto', contractSize: 1, volumeMin: 0.01, volumeLimit: 50, pipSize: 0.001, digits: 3 },
  ETHUSD: { symbol: 'ETHUSD', derivName: 'ETHUSD', family: 'crypto', contractSize: 1, volumeMin: 0.1, volumeLimit: 750, pipSize: 1e-05, digits: 5 },
  SOLUSD: { symbol: 'SOLUSD', derivName: 'SOLUSD', family: 'crypto', contractSize: 1, volumeMin: 0.5, volumeLimit: 600, pipSize: 0.001, digits: 3 },
  XRPUSD: { symbol: 'XRPUSD', derivName: 'XRPUSD', family: 'crypto', contractSize: 1, volumeMin: 100, volumeLimit: 500000, pipSize: 0.0001, digits: 4 }, // EU feed differs — volume_min: EU 500 vs ROW 100
  ADAUSD: { symbol: 'ADAUSD', derivName: 'ADAUSD', family: 'crypto', contractSize: 1, volumeMin: 200, volumeLimit: 30000, pipSize: 1e-05, digits: 5 },
}

/** Catalog symbol → verified spec, or null when none is published. */
export function findCfdSpec(symbol: string): CfdSpec | null {
  return DERIV_SPECS[symbol] ?? null
}

/** Provenance shown beside CFD results and specs. */
export const DERIV_SPECS_SOURCE =
  "Deriv's published pricing feed (trading-specifications data), ROW region, snapshot 2026-10-05; verified 2026-10-11."
