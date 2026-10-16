/**
 * Centralized instrument catalog — the single registry used by every instrument
 * picker in the application (Manual Log Trade, Screenshot Import review, Edit
 * Trade, Position Calculator, Alerts) so no page carries its own list.
 *
 * The list is deliberately static and ordered: it is a convenience catalog, not
 * user data. Symbols are stored exactly as written here (no normalisation),
 * because C6 requires the exact visible symbol to survive round-tripping.
 *
 * Deriv synthetic indices (Phase 2) were verified against Deriv's own
 * documentation (deriv.com/markets/derived-indices, docs.deriv.com synthetic
 * indices ebook, traders-academy.deriv.com). Instrument *names* are verified;
 * contract specifications for calculator sizing (contract size, minimum
 * volume, pip size) live in `lib/positionCalculator/derivSpecs.ts`, read from
 * Deriv's published pricing feed (Correction Phase 5). Instruments without a
 * verified entry there show a "specifications unavailable" state in the
 * Position Calculator instead of inventing numbers.
 */
export type InstrumentCategory =
  | 'Currency Pairs'
  | 'Indices'
  | 'Crypto'
  | 'Metals'
  | 'Deriv Synthetic Indices'
  | 'Futures'
  | 'Commodities'
  | 'Stocks'
  // Kept for future verified instruments; no entries yet, so not tabbed.
  | 'Other Deriv'

export interface Instrument {
  symbol: string
  label: string
  /** "Your journal" is a presentation-only group for off-catalog symbols. */
  category: InstrumentCategory | 'Your journal'
  /** Recognised alternative codes matched by search (e.g. Deriv API symbols). */
  aliases?: string
  /** Optional instrument-specific specifications (verified only). */
  pipSize?: number
  unitsPerLot?: number
  lotIncrement?: number
  notes?: string
}

/** Tab order drives both the tab strip and the default open group. */
export const INSTRUMENT_CATEGORIES: InstrumentCategory[] = [
  'Currency Pairs',
  'Indices',
  'Crypto',
  'Metals',
  'Deriv Synthetic Indices',
  'Futures',
  'Commodities',
  'Stocks',
]

export const INSTRUMENTS: Instrument[] = [
  // Currency pairs — the 24 pairs with verified pip conventions in
  // lib/positionCalculator/forexInstruments.ts (majors first, then crosses).
  { symbol: 'EURUSD', label: 'Euro / US Dollar', category: 'Currency Pairs' },
  { symbol: 'GBPUSD', label: 'British Pound / US Dollar', category: 'Currency Pairs' },
  { symbol: 'USDJPY', label: 'US Dollar / Japanese Yen', category: 'Currency Pairs' },
  { symbol: 'USDCHF', label: 'US Dollar / Swiss Franc', category: 'Currency Pairs' },
  { symbol: 'USDCAD', label: 'US Dollar / Canadian Dollar', category: 'Currency Pairs' },
  { symbol: 'AUDUSD', label: 'Australian Dollar / US Dollar', category: 'Currency Pairs' },
  { symbol: 'NZDUSD', label: 'New Zealand Dollar / US Dollar', category: 'Currency Pairs' },
  { symbol: 'EURGBP', label: 'Euro / British Pound', category: 'Currency Pairs' },
  { symbol: 'EURJPY', label: 'Euro / Japanese Yen', category: 'Currency Pairs' },
  { symbol: 'GBPJPY', label: 'British Pound / Japanese Yen', category: 'Currency Pairs' },
  { symbol: 'AUDJPY', label: 'Australian Dollar / Japanese Yen', category: 'Currency Pairs' },
  { symbol: 'CADJPY', label: 'Canadian Dollar / Japanese Yen', category: 'Currency Pairs' },
  { symbol: 'CHFJPY', label: 'Swiss Franc / Japanese Yen', category: 'Currency Pairs' },
  { symbol: 'NZDJPY', label: 'New Zealand Dollar / Japanese Yen', category: 'Currency Pairs' },
  { symbol: 'EURAUD', label: 'Euro / Australian Dollar', category: 'Currency Pairs' },
  { symbol: 'EURCHF', label: 'Euro / Swiss Franc', category: 'Currency Pairs' },
  { symbol: 'EURCAD', label: 'Euro / Canadian Dollar', category: 'Currency Pairs' },
  { symbol: 'EURNZD', label: 'Euro / New Zealand Dollar', category: 'Currency Pairs' },
  { symbol: 'GBPAUD', label: 'British Pound / Australian Dollar', category: 'Currency Pairs' },
  { symbol: 'GBPCAD', label: 'British Pound / Canadian Dollar', category: 'Currency Pairs' },
  { symbol: 'GBPCHF', label: 'British Pound / Swiss Franc', category: 'Currency Pairs' },
  { symbol: 'GBPNZD', label: 'British Pound / New Zealand Dollar', category: 'Currency Pairs' },
  { symbol: 'AUDCAD', label: 'Australian Dollar / Canadian Dollar', category: 'Currency Pairs' },
  { symbol: 'AUDNZD', label: 'Australian Dollar / New Zealand Dollar', category: 'Currency Pairs' },

  // Indices
  { symbol: 'US30', label: 'Dow Jones 30', category: 'Indices' },
  { symbol: 'NAS100', label: 'Nasdaq 100', category: 'Indices' },
  { symbol: 'SPX500', label: 'S&P 500', category: 'Indices' },
  { symbol: 'GER40', label: 'DAX 40', category: 'Indices' },
  { symbol: 'UK100', label: 'FTSE 100', category: 'Indices' },
  { symbol: 'JP225', label: 'Nikkei 225', category: 'Indices' },

  // Crypto
  { symbol: 'BTCUSD', label: 'Bitcoin / US Dollar', category: 'Crypto', aliases: 'XBTUSD' },
  { symbol: 'ETHUSD', label: 'Ethereum / US Dollar', category: 'Crypto' },
  { symbol: 'SOLUSD', label: 'Solana / US Dollar', category: 'Crypto' },
  { symbol: 'XRPUSD', label: 'XRP / US Dollar', category: 'Crypto' },
  { symbol: 'ADAUSD', label: 'Cardano / US Dollar', category: 'Crypto' },

  // Metals — pip/lot specs only where verified (matches the calculator engine).
  { symbol: 'XAUUSD', label: 'Gold / US Dollar', category: 'Metals', aliases: 'GOLD XAU', pipSize: 0.1, unitsPerLot: 100, lotIncrement: 0.01, notes: 'Gold: one pip is 0.1 oz; one standard lot is 100 oz.' },
  { symbol: 'XAGUSD', label: 'Silver / US Dollar', category: 'Metals', aliases: 'SILVER XAG', pipSize: 0.01, unitsPerLot: 5_000, lotIncrement: 0.01, notes: 'Silver: one pip is 0.01 oz; one standard lot is 5,000 oz.' },
  { symbol: 'XPTUSD', label: 'Platinum / US Dollar', category: 'Metals', aliases: 'PLATINUM XPT' },
  { symbol: 'XPDUSD', label: 'Palladium / US Dollar', category: 'Metals', aliases: 'PALLADIUM XPD' },

  // Deriv Synthetic Indices — names and families verified against Deriv
  // documentation (deriv.com markets pages, docs.deriv.com ebook, Deriv
  // Academy). Symbols use the shortcodes traders recognise; known Deriv API
  // codes are carried as aliases. Verified calculator specifications for
  // these live in lib/positionCalculator/derivSpecs.ts (Deriv pricing feed).
  //
  // Volatility Indices (standard speed; API codes R_*).
  { symbol: 'V10', label: 'Volatility 10 Index', category: 'Deriv Synthetic Indices', aliases: 'R_10' },
  { symbol: 'V25', label: 'Volatility 25 Index', category: 'Deriv Synthetic Indices', aliases: 'R_25' },
  { symbol: 'V50', label: 'Volatility 50 Index', category: 'Deriv Synthetic Indices', aliases: 'R_50' },
  { symbol: 'V75', label: 'Volatility 75 Index', category: 'Deriv Synthetic Indices', aliases: 'R_75' },
  { symbol: 'V100', label: 'Volatility 100 Index', category: 'Deriv Synthetic Indices', aliases: 'R_100' },
  // V250 stays catalog-visible for journaling, but Deriv's current
  // specification feed publishes no record for a standard Volatility 250
  // Index — the calculator therefore shows "specifications unavailable"
  // rather than guessing. The (1s) variant below is published and supported.
  { symbol: 'V250', label: 'Volatility 250 Index', category: 'Deriv Synthetic Indices', aliases: 'R_250' },
  // Volatility Indices — 1s (fast) speed (API codes 1HZ*V).
  { symbol: 'V10s', label: 'Volatility 10 (1s) Index', category: 'Deriv Synthetic Indices', aliases: '1HZ10V' },
  { symbol: 'V25s', label: 'Volatility 25 (1s) Index', category: 'Deriv Synthetic Indices', aliases: '1HZ25V' },
  { symbol: 'V50s', label: 'Volatility 50 (1s) Index', category: 'Deriv Synthetic Indices', aliases: '1HZ50V' },
  { symbol: 'V75s', label: 'Volatility 75 (1s) Index', category: 'Deriv Synthetic Indices', aliases: '1HZ75V' },
  { symbol: 'V100s', label: 'Volatility 100 (1s) Index', category: 'Deriv Synthetic Indices', aliases: '1HZ100V' },
  { symbol: 'V250s', label: 'Volatility 250 (1s) Index', category: 'Deriv Synthetic Indices', aliases: '1HZ250V' },
  // Volatility Switch Indices — Deriv's current specification feed publishes
  // these as VolSwitch Low / Medium / High Vol Index (asset_class "Volatility
  // Switch Indices"); the earlier "10 / 50 / 100" marketing names are not
  // mapped to tiers because the feed does not state a 1:1 correspondence.
  { symbol: 'VSWITCHLOW', label: 'VolSwitch Low Vol Index', category: 'Deriv Synthetic Indices', aliases: 'VolSwitch Low' },
  { symbol: 'VSWITCHMED', label: 'VolSwitch Medium Vol Index', category: 'Deriv Synthetic Indices', aliases: 'VolSwitch Medium' },
  { symbol: 'VSWITCHHIGH', label: 'VolSwitch High Vol Index', category: 'Deriv Synthetic Indices', aliases: 'VolSwitch High' },
  // Crash / Boom Indices — average ticks between spikes: 50, 150, 300, 500,
  // 600, 900, 1000.
  { symbol: 'BOOM50', label: 'Boom 50 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'BOOM150', label: 'Boom 150 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'BOOM300', label: 'Boom 300 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'BOOM500', label: 'Boom 500 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'BOOM600', label: 'Boom 600 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'BOOM900', label: 'Boom 900 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'BOOM1000', label: 'Boom 1000 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'CRASH50', label: 'Crash 50 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'CRASH150', label: 'Crash 150 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'CRASH300', label: 'Crash 300 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'CRASH500', label: 'Crash 500 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'CRASH600', label: 'Crash 600 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'CRASH900', label: 'Crash 900 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'CRASH1000', label: 'Crash 1000 Index', category: 'Deriv Synthetic Indices' },
  // Jump Indices — volatility 10/25/50/75/100 (API codes JD*).
  { symbol: 'JUMP10', label: 'Jump 10 Index', category: 'Deriv Synthetic Indices', aliases: 'JD10' },
  { symbol: 'JUMP25', label: 'Jump 25 Index', category: 'Deriv Synthetic Indices', aliases: 'JD25' },
  { symbol: 'JUMP50', label: 'Jump 50 Index', category: 'Deriv Synthetic Indices', aliases: 'JD50' },
  { symbol: 'JUMP75', label: 'Jump 75 Index', category: 'Deriv Synthetic Indices', aliases: 'JD75' },
  { symbol: 'JUMP100', label: 'Jump 100 Index', category: 'Deriv Synthetic Indices', aliases: 'JD100' },
  // Step Indices — classic steps 0.1 per tick; Step 200–500 step 0.2–0.5.
  { symbol: 'STEP', label: 'Step Index', category: 'Deriv Synthetic Indices', aliases: 'stpRNG' },
  { symbol: 'STEP200', label: 'Step 200 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'STEP300', label: 'Step 300 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'STEP400', label: 'Step 400 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'STEP500', label: 'Step 500 Index', category: 'Deriv Synthetic Indices' },
  // Range Break Indices — break every 100 or 200 boundary hits (API RB*).
  { symbol: 'RANGEBREAK100', label: 'Range Break 100 Index', category: 'Deriv Synthetic Indices', aliases: 'RB100' },
  { symbol: 'RANGEBREAK200', label: 'Range Break 200 Index', category: 'Deriv Synthetic Indices', aliases: 'RB200' },
  // Drift Switch Indices — direction shifts every 10/20/30 minutes on average.
  { symbol: 'DSI10', label: 'Drift Switch 10 Index', category: 'Deriv Synthetic Indices', aliases: 'DSI' },
  { symbol: 'DSI20', label: 'Drift Switch 20 Index', category: 'Deriv Synthetic Indices' },
  { symbol: 'DSI30', label: 'Drift Switch 30 Index', category: 'Deriv Synthetic Indices' },

  // Futures — the 24 CME contracts with verified tick specs in
  // lib/positionCalculator/futuresContracts.ts.
  { symbol: 'ES', label: 'E-mini S&P 500', category: 'Futures' },
  { symbol: 'MES', label: 'Micro E-mini S&P 500', category: 'Futures' },
  { symbol: 'NQ', label: 'E-mini Nasdaq-100', category: 'Futures' },
  { symbol: 'MNQ', label: 'Micro E-mini Nasdaq-100', category: 'Futures' },
  { symbol: 'YM', label: 'E-mini Dow', category: 'Futures' },
  { symbol: 'MYM', label: 'Micro E-mini Dow', category: 'Futures' },
  { symbol: 'RTY', label: 'E-mini Russell 2000', category: 'Futures' },
  { symbol: 'M2K', label: 'Micro E-mini Russell 2000', category: 'Futures' },
  { symbol: 'CL', label: 'Crude Oil', category: 'Futures' },
  { symbol: 'MCL', label: 'Micro Crude Oil', category: 'Futures' },
  { symbol: 'NG', label: 'Natural Gas', category: 'Futures' },
  { symbol: 'GC', label: 'Gold', category: 'Futures', aliases: 'GOLDGC' },
  { symbol: 'MGC', label: 'Micro Gold', category: 'Futures' },
  { symbol: 'SI', label: 'Silver', category: 'Futures' },
  { symbol: 'SIL', label: 'Micro Silver', category: 'Futures' },
  { symbol: 'HG', label: 'Copper', category: 'Futures' },
  { symbol: 'ZB', label: '30-Year T-Bond', category: 'Futures' },
  { symbol: 'ZN', label: '10-Year T-Note', category: 'Futures' },
  { symbol: '6E', label: 'Euro FX', category: 'Futures' },
  { symbol: '6B', label: 'British Pound', category: 'Futures' },
  { symbol: '6J', label: 'Japanese Yen', category: 'Futures' },
  { symbol: 'ZC', label: 'Corn', category: 'Futures' },
  { symbol: 'ZS', label: 'Soybeans', category: 'Futures' },
  { symbol: 'ZW', label: 'Wheat', category: 'Futures' },

  // Commodities (CFD-style symbols; no verified sizing specs stored).
  { symbol: 'WTI', label: 'WTI Crude Oil', category: 'Commodities', aliases: 'USOIL CL-OIL' },
  { symbol: 'BRENT', label: 'Brent Crude Oil', category: 'Commodities', aliases: 'UKOIL' },
  { symbol: 'NATGAS', label: 'Natural Gas', category: 'Commodities', aliases: 'NGAS' },

  // Stocks
  { symbol: 'AAPL', label: 'Apple Inc.', category: 'Stocks' },
  { symbol: 'MSFT', label: 'Microsoft Corp.', category: 'Stocks' },
  { symbol: 'GOOGL', label: 'Alphabet Inc.', category: 'Stocks' },
  { symbol: 'AMZN', label: 'Amazon.com Inc.', category: 'Stocks' },
  { symbol: 'TSLA', label: 'Tesla Inc.', category: 'Stocks' },
  { symbol: 'NVDA', label: 'NVIDIA Corp.', category: 'Stocks' },
]

export interface InstrumentGroup {
  category: string
  items: Instrument[]
}

/**
 * Groups the catalog for rendering. `extraSymbols` lets symbols already present
 * in the journal (which may sit outside the catalog) appear in a trailing
 * "Your journal" group so an existing trade never becomes unpickable.
 */
export function buildInstrumentGroups(extraSymbols: string[] = []): InstrumentGroup[] {
  const known = new Set(INSTRUMENTS.map(i => i.symbol))
  const extras = Array.from(new Set(extraSymbols.filter(s => s && !known.has(s))))
    .sort()
    .map<Instrument>(symbol => ({ symbol, label: symbol, category: 'Your journal' }))

  const groups: InstrumentGroup[] = INSTRUMENT_CATEGORIES.map(category => ({
    category,
    items: INSTRUMENTS.filter(i => i.category === category),
  })).filter(g => g.items.length > 0)

  if (extras.length > 0) groups.push({ category: 'Your journal', items: extras })
  return groups
}

/** Case-insensitive match over symbol, label and recognised aliases. */
export function filterInstruments(groups: InstrumentGroup[], query: string): InstrumentGroup[] {
  const q = query.trim().toLowerCase()
  if (!q) return groups
  return groups
    .map(g => ({
      category: g.category,
      items: g.items.filter(
        i =>
          i.symbol.toLowerCase().includes(q) ||
          i.label.toLowerCase().includes(q) ||
          (i.aliases ? i.aliases.toLowerCase().includes(q) : false)
      ),
    }))
    .filter(g => g.items.length > 0)
}
