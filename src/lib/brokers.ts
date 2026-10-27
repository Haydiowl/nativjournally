import type { Trade } from '../data/trades'

/**
 * Broker integration layer.
 *
 * No real broker API is available, so syncing runs against simulated
 * adapters that are clearly labelled as demo data in the UI. Every adapter
 * implements `BrokerAdapter`, so a real API client can replace
 * `SimulatedBrokerAdapter` later without touching the import flow.
 */

export interface BrokerInfo {
  id: string
  name: string
  markets: string
  /** When true the simulated connection always fails (exercises error/retry). */
  offline?: boolean
  /**
   * 'simulated' = demo adapter, clearly labelled, no real connection.
   * 'unavailable' = real platform shown per the reference; no integration exists,
   * so the UI must never fake a connection.
   */
  connection: 'simulated' | 'unavailable'
  /** Logo asset URL (only set where a real logo exists). */
  logo?: string
  /** Reference category, e.g. 'Featured' or 'MT4/MT5'. */
  category: string
}

export interface BrokerAccount {
  id: string
  name: string
  balance: number
}

export interface BrokerTrade {
  externalId: string
  symbol: string
  date: string
  time: string
  side: 'buy' | 'sell'
  quantity: number
  entryPrice: number
  exitPrice: number
  fee: number
}

export interface BrokerAdapter {
  connect(): Promise<BrokerAccount[]>
  fetchTrades(accountId: string, from: string, to: string): Promise<BrokerTrade[]>
}

export const BROKERS: BrokerInfo[] = [
  { id: 'demo-futures', name: 'Demo Futures Exchange', markets: 'Futures · Crypto', connection: 'simulated', category: 'Demo' },
  { id: 'demo-spot', name: 'Demo Spot Exchange', markets: 'Spot · Crypto', connection: 'simulated', category: 'Demo' },
  { id: 'demo-stocks', name: 'Demo Stock Broker', markets: 'Stocks · ETFs', connection: 'simulated', category: 'Demo' },
  { id: 'demo-offline', name: 'Offline Demo Exchange', markets: 'Unreachable in simulation', connection: 'simulated', category: 'Demo', offline: true },
]

const slugify = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const LOGO_BASE = 'https://nexxtrades.com/images/brokers'

/** [name, markets, verified logo slug?] — entries from the NexxTrades reference. */
const DIRECT_INTEGRATIONS: Array<[string, string, string?]> = [
  ['Alpha Futures', 'Futures · Funding', 'alpha-futures'],
  ['Apex Trader Funding', 'Futures · Funding', 'apex-trader-funding'],
  ['Binance', 'Crypto', 'binance'],
  ['Bitfinex', 'Crypto', 'bitfinex'],
  ['Bitget', 'Crypto', 'bitget'],
  ['Bitstamp', 'Crypto', 'bitstamp'],
  ['BloFin', 'Crypto', 'blofin'],
  ['BluSky Trading Company', 'Stocks · ETFs', 'blusky-trading'],
  ['BUX', 'Stocks · ETFs', 'bux'],
  ['Bybit', 'Crypto · Derivatives', 'bybit'],
  ['Coinbase', 'Crypto', 'coinbase'],
  ['CommSec', 'Stocks · ETFs', 'commsec'],
  ['E*TRADE', 'Stocks · ETFs', 'etrade'],
  ['EmergeProfit', 'Futures · Funding', 'emergeprofit'],
  ['Fidelity', 'Stocks · ETFs', 'fidelity'],
  ['Funded Futures Family', 'Futures · Funding', 'funded-futures-family'],
  ['FundedNext Futures', 'Futures · Funding', 'fundednext-futures'],
  ['FXify', 'Futures · Funding', 'fxify'],
  ['Gate.io', 'Crypto', 'gateio'],
  ['Goat Funded Futures', 'Futures · Funding', 'goat-funded-futures'],
  ['Interactive Brokers', 'Stocks · ETFs', 'interactive-brokers'],
  ['Kraken', 'Crypto', 'kraken'],
  ['KuCoin', 'Crypto', 'kucoin'],
  ['Legends Trading', 'Futures · Funding', 'legends-trading'],
  ['LifeUp Trading', 'Futures · Funding', 'lifeup-trading'],
  ['Lucid Trading', 'Futures · Funding', 'lucid-trading'],
  ['MEXC', 'Crypto', 'mexc'],
  ['Moomoo', 'Stocks · ETFs', 'moomoo'],
  ['My Funded Futures', 'Futures · Funding', 'my-funded-futures'],
  ['NinjaTrader', 'Futures · Trading', 'ninjatrader'],
  ['OKX', 'Crypto', 'okx'],
  ['Rithmic', 'Futures · Trading', 'rithmic'],
  ['Robinhood', 'Stocks · ETFs', 'robinhood'],
  ['Saxo Bank', 'Forex · CFDs', 'saxo-bank'],
  ['Take Profit Trader', 'Futures · Funding', 'take-profit-trader'],
  ['Tastytrade', 'Stocks · ETFs', 'tastytrade'],
  ['The Trading Pit', 'Futures · Funding', 'the-trading-pit'],
  ['Top One Futures', 'Futures · Funding', 'top-one-futures'],
  ['Topstep', 'Futures · Funding', 'topstep'],
  ['TradeDay', 'Futures · Funding', 'tradeday'],
  ['TradeFundrr', 'Futures · Funding', 'tradefundrr'],
  ['Tradeify', 'Futures · Funding', 'tradeify'],
  ['Trading 212', 'Stocks · ETFs', 'trading212'],
  ['TradingView Paper Trading', 'Trading', 'tradingview-paper-trading'],
  ['TradingView Trading', 'Trading', 'tradingview'],
  ['Tradovate', 'Futures · Trading', 'tradovate'],
  ['Upstox', 'Stocks · ETFs', 'upstox'],
  ['Webull', 'Stocks · ETFs', 'webull'],
  ['Zerodha', 'Stocks · ETFs', 'zerodha'],
]

const MT4_MT5_PLATFORMS: Array<[string, string]> = [
  ['MetaTrader 4 (MT4)', 'MT4 · Forex & CFDs'],
  ['MetaTrader 5 (MT5)', 'MT5 · Forex & CFDs'],
]

const MT4_MT5_BROKERS = [
  'A Markets', 'AAAFX', 'AAFX', 'Accuindex', 'ActivTrades', 'ACY Capital', 'Admiral Markets',
  'ADN Broker', 'Adromkt', 'ADS Securities', 'Advanced Markets', 'Aetos', 'Afterprime', 'Aglobe',
  'Aiko International', 'AIMS', 'AirFX', 'Ally Invest Forex', 'Alpari', 'AlphaTick', 'Amana Capital',
  'Anzo Capital', 'Araz FX', 'Arvis Capital', 'ATC Brokers', 'ATFX', 'Athens Markets',
  'Atlantic Pearl', 'Atom Markets', 'Auda City', 'AUSForex', 'AvaTrade', 'Axi', 'Axim Trade',
  'Axion Trade', 'Axiory', 'Azure Xchange', 'B.I.C Markets', 'B2Broker', 'BD Swiss', 'Best Leader',
  'Big Solutions', 'Black Pearls', 'BlackBull Markets', 'Blackwell Global', 'Blaze Markets',
  'Blueberry Markets', 'Bluestar Equity', 'BNFM', 'Bold Prime', 'BrightWin',
  'Broctagon Prime Markets', 'Bullsphere', 'Butenix Capital', 'Bybit Global', 'Cabana Capital',
  'Capital Index', 'Capital Market Solutions', 'Capital.com', 'Capitalxtend', 'Cawada Investment',
  'CDG Global', 'Cedar LLC', 'Central Alliance Limited', 'Charterprime', 'City Credit Capital',
  'City Index', 'Clover4x', 'CM Trading', 'CMC Markets', 'CMG Australia', 'Coinexx', 'CPT Markets',
  'Crypto Rocket', 'CWG Markets', 'CXM Direct', 'CXM Trading', 'Cyber Futures', 'Darwinex',
  'Deal Investment Solutions', 'Decode Capital', 'Direct Trading Technologies', 'Dollars Markets',
  'Dominion Markets', 'Doo Holdings', 'Dukascopy', 'Dutch Prime', 'Dutt FX', 'E-Global',
  'E8 Funding', 'Eagle FX', 'easyMarkets', 'EGM Securities', 'Eightcap', 'Eliom FX', 'Empower',
  'Envi LLC', 'Equiti', 'Equiti Securities', 'Ergo FX', 'Errante Securities', 'ETO', 'Eurotrade',
  'Evolve Markets', 'Exclusive Markets', 'Exness', 'FastOne Markets', 'FBS', 'FIBO Group',
  'Fidelis Capital Markets', 'Finalto Financial Services', 'FlowBank', 'Focus Markets',
  'Foreign Exchange Clearing House', 'Forex Chief', 'Forex Club', 'Forex Trading Pro', 'Forex.com',
  'Forex4you', 'ForexMart', 'ForexVox', 'Forexware', 'Fortrade', 'Fortune Prime', 'Fox Markets',
  'FP Markets', 'Fresh Forex', 'FTAG Capital Markets', 'FTMO', 'Fullerton Markets', 'Funding Pips',
  'Fusion Markets', 'FX Choice', 'FX Clearing', 'FX Giants', 'FX Glory', 'FX Live Capital',
  'FX Pig', 'FX Primus', 'FX Private', 'FX Sway', 'FX Winning', 'FXBit Capital Group', 'FXCESS',
  'FXCHL', 'FXCM', 'FXDD', 'FXFair', 'FXFlat', 'FXGlobe', 'FXlift', 'FXOpen', 'FxPro',
  'FXTM (ForexTime)', 'FXTrading.com', 'FXView', 'Gala FX', 'GBE Brokers', 'GCG Markets',
  'GCI Trading', 'GCM Asia', 'Gerchik Co', 'GH Market', 'GKFX', 'Global Digital Group',
  'Global Market Index', 'Global Premier', 'Global Prime', 'Globe Pro', 'Globex360', 'GO Markets',
  'GoDo Ltd', 'Golden Capital FX', 'Goldwell Capital', 'Grand Capital', 'GrowthNext',
  'GTC Global Trade', 'HankoTrade', 'Hantec Markets', 'HeroFX', 'Hey Forex',
  'HF Markets (HotForex)', 'Hirose Financial', 'Hive Technologies', 'HTFX Limited', "Hugo's Way",
  'HYCM', 'IC Markets', 'Ice FX', 'Icenteco', 'ICM Brokers', 'ICM Capital', 'ICM Trader',
  'Icon Tech', 'IFC Markets', 'IFX Brokers', 'IG', 'IG US', 'IMM FX', 'Infinox', 'Ingot Brokers',
  'InstaForex', 'Integral Development', 'Interstellar Financial', 'InterTrader', 'Invast',
  'Inveslo', 'iQuoto', 'Iquoto Ltd', 'Iron Beam', 'Iron FX', 'IS Prime Limited', 'iTexSys',
  'JDR Securities', 'JFD Brokers', 'JFD Group Ltd', 'JM Financial', 'JMI Brokers', 'Juno Markets',
  'Just Forex', 'Just2Trade', 'JustMarkets', 'KAB Kuwait', 'Key To Markets',
  'KJ Glovice FX Limited', 'Kohle Capital', 'Kumo Markets', 'KVB Prime', 'Kwakol Markets',
  'Land FX', 'LeadCapital Corp', 'Leo INC', 'Leverate', 'Libertex', 'Limit Markets', 'Lion Brokers',
  'Lirenex', 'LiteFinance', 'LMAX', 'LMFX', 'Logo International Group', 'London Capital Group',
  'Long Asia Group', 'Longhorn', 'LQD FX', 'LQH Markets', 'Lucror Capital Markets', 'M4Markets',
  'MAGMarkets', 'Magnasale (Finalto)', 'Market Financials Limited', 'Markets.com', 'Masari',
  'Match Trade', 'Maxco', 'Maximus Markets', 'Maxrich Market', 'Mega Rich', 'Megan FX',
  'Meta Quotes', 'MEX', 'Midas FX', 'Mohicans', 'Moneta Markets', 'Monex', 'MRG Mega Berjangka',
  'MTrading', 'MultiBank', 'MVE Holdings', 'My FX Markets', 'MyForexFunds (MFF)', 'Naga',
  'Nash Markets', 'NationFX', 'NCM Investment', 'NetPro Trading', 'Netrios', 'Newcap',
  'Noor Almal', 'Noor Capital PSC', 'Nord FX', 'NPBFX', 'Number One Capital Markets', 'OANDA',
  'OBR Investment Ltd', 'OctaFX', 'OEXN Limited', 'OFG Cap. LTD', 'One Financial Markets',
  'Onepro Global', 'Opo Group', 'Orbex', 'Osprey', 'OX Securities', 'Pepperstone', 'PFD',
  'PFH Markets', 'Place A Trade', 'PRC', 'Prevail FX', 'Prime Business', 'Prime Pro', 'Profit4X',
  'Prosperity', 'Prospero Markets', 'PT Deu Calion Futures', 'PT International Mitra Futures',
  'PT Trfx Garuda Berjangka', 'PT Trijaya Pratama Futures', 'PU Prime', 'Pure M Global',
  'Purple Trading', 'QM Group', 'QSQ Markets', 'QTrade', 'Quantix FS', 'Rakuten Securities',
  'Rally Trade', 'Range Markets', 'RedRock FX', 'RFo Solutions', 'RoboForex', 'RoboMarkets',
  'Rockfort Markets Limited', 'Royal Platforms', 'RSG Finance', 'Salma Markets',
  'Scandinavian Capital Markets', 'Scope Markets', 'Sec Markets', 'Seven Star FX', 'SGT Markets',
  'Sibilit Limited', 'SimpleFX', 'Skilling Limited', 'Sky Alliance Markets', 'Smart Prime',
  'Soegee', 'Squared Financial', 'StarTrader International', 'STMarket', 'Super Forex',
  'Swissquote', 'Switch Markets', 'Sword', 'T4Trade', 'TDM', 'Tegas FX', 'Teletrade',
  'Templer FX', 'TenX Prime', 'Tera Europe', 'TGL Colmex Capital Markets', 'ThinkMarkets',
  'Thor Markets', 'Thunder Markets', 'Tickmill', 'Tier1 FX', 'Tiger Wit Group', 'TIO Markets',
  'Titan FX', 'TNFX', 'TopFX', 'TP Global Services', 'TP Trades', 'Trade FX', 'Trade Max',
  'Trade Nation', 'Trade245', 'TradeFxP', 'Traders Global Group', 'Traders Way', 'Tradestone',
  'Tradeview', 'Tradex Prime', 'Tradexfin', 'Trading Pro International', 'Trading Road',
  'Tradiso', 'Trio Markets', 'Triplea FX', 'Triumph', 'Trive Financial Services',
  'True Proprietary Funds', 'True Trade', 'TTCM Traders Trust Capital Markets',
  'Twenty Four Securities', 'UAG Trade Asia', 'Ultima Markets', 'UniBorsa', 'Uniglobe Markets',
  'Union Standard International Group', 'United Global Asset Management', 'Utrada Technologies',
  'Utrade FX', 'Valbury Asia', 'Valutrades', 'Vantage', 'Varianse', 'Vatee', 'Vault Markets',
  'Ventezo', 'Vestrado', 'Vida Global Markets', 'Vital Markets', 'Vlado Limited', 'Vonway Global',
  'VPFX', 'VT Markets', 'Weltrade', 'WeTrade', 'WGM Services', 'Windsor Brokers', 'World Traders',
  'X A U Merlion', 'XBTFX', 'Xflow Markets', 'XM', 'XTB', 'Xtream Market', 'YaMarkets',
  'YCM Invest', 'YUS International Bullion', 'Zeal Capital Markets', 'Zenfinex Global',
]

/**
 * Full broker/exchange library shown in the selection UI.
 * Demo brokers are simulated and clearly labelled; every other entry is a real
 * platform from the NexxTrades reference whose integration does not exist here,
 * so it is presented as not connected and can never complete a connection.
 */
export const BROKER_LIBRARY: BrokerInfo[] = [
  ...BROKERS,
  ...DIRECT_INTEGRATIONS.map(([name, markets, logo]) => ({
    id: slugify(name),
    name,
    markets,
    connection: 'unavailable' as const,
    category: 'Featured',
    ...(logo ? { logo: `${LOGO_BASE}/${logo}.webp` } : {}),
  })),
  ...MT4_MT5_PLATFORMS.map(([name, markets]) => ({
    id: slugify(name),
    name,
    markets,
    connection: 'unavailable' as const,
    category: 'MT4/MT5',
  })),
  ...MT4_MT5_BROKERS.map(name => ({
    id: slugify(name),
    name,
    markets: 'MT4/MT5',
    connection: 'unavailable' as const,
    category: 'MT4/MT5',
    ...(name === 'Exness' ? { logo: `${LOGO_BASE}/exness.webp` } : {}),
  })),
]

const PAIRS: Record<string, string[]> = {
  'demo-futures': ['BTCUSD', 'ETHUSD', 'SOLUSD'],
  'demo-spot': ['BTCUSD', 'ETHUSD', 'XAUUSD'],
  'demo-stocks': ['AAPL', 'TSLA', 'NVDA'],
  'demo-offline': [],
}

/**
 * Normalise a broker-reported symbol to the catalog's format (C4/Phase 2):
 * brokers often emit slashed pairs like "BTC/USD"; the catalog and every
 * picker use "BTCUSD". Strips separators and uppercases — never invents a
 * different instrument.
 */
export const normalizeBrokerSymbol = (raw: string): string =>
  raw.trim().toUpperCase().replace(/[\s/]+/g, '')

const hashSeed = (text: string): number => {
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const mulberry32 = (seed: number): (() => number) => {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const round2 = (v: number): number => Math.round(v * 100) / 100

const delay = (ms: number): Promise<void> => new Promise(res => setTimeout(res, ms))

export class SimulatedBrokerAdapter implements BrokerAdapter {
  private broker: BrokerInfo

  constructor(broker: BrokerInfo) {
    this.broker = broker
  }

  async connect(): Promise<BrokerAccount[]> {
    await delay(1100)
    if (this.broker.offline) {
      throw new Error(`Could not reach ${this.broker.name}. Check your connection and retry.`)
    }
    return [
      { id: `${this.broker.id}-main`, name: 'Main Account', balance: 25430.75 },
      { id: `${this.broker.id}-vault`, name: 'Vault', balance: 8000 },
    ]
  }

  async fetchTrades(accountId: string, from: string, to: string): Promise<BrokerTrade[]> {
    await delay(1400)
    const start = new Date(`${from}T12:00:00`).getTime()
    const end = new Date(`${to}T12:00:00`).getTime()
    if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
      throw new Error('End date must be on or after the start date.')
    }
    const days = Math.min(90, Math.floor((end - start) / 86400000) + 1)
    const rand = mulberry32(hashSeed(`${this.broker.id}|${accountId}|${from}|${to}`))
    const pairs = PAIRS[this.broker.id] ?? ['BTC/USD']
    const count = Math.min(12, Math.max(days > 60 ? 8 : 3, Math.floor(rand() * 6)))
    const trades: BrokerTrade[] = []
    for (let i = 0; i < count; i += 1) {
      const dayOffset = Math.floor(rand() * days)
      const d = new Date(start + dayOffset * 86400000)
      const symbol = pairs[Math.floor(rand() * pairs.length)]
      const side = rand() > 0.45 ? 'buy' : 'sell'
      const base = 50 + rand() * 900
      const entry = round2(base)
      const move = (rand() - 0.42) * base * 0.06
      const exit = round2(base + move)
      const quantity = Math.max(1, Math.round(rand() * 20))
      const hh = String(Math.floor(rand() * 24)).padStart(2, '0')
      const mm = String(Math.floor(rand() * 60)).padStart(2, '0')
      trades.push({
        externalId: `${this.broker.id}-${from}-${i}`,
        symbol,
        date: d.toISOString().slice(0, 10),
        time: `${hh}:${mm}`,
        side,
        quantity,
        entryPrice: entry,
        exitPrice: exit,
        fee: round2(quantity * 0.25),
      })
    }
    return trades.sort((a, b) => (a.date < b.date ? -1 : 1))
  }
}

export const getBrokerAdapter = (broker: BrokerInfo): BrokerAdapter =>
  new SimulatedBrokerAdapter(broker)

/** Duplicate = same instrument, day, direction, size and entry as an existing trade. */
export interface DuplicateCandidate {
  symbol: string
  date: string
  side: 'buy' | 'sell'
  quantity: number
  entryPrice: number
}

export const isDuplicateTrade = (t: DuplicateCandidate, existing: Trade[]): boolean =>
  existing.some(
    e =>
      e.symbol.toUpperCase() === t.symbol.toUpperCase() &&
      e.date === t.date &&
      e.side === t.side &&
      e.quantity === t.quantity &&
      e.entryPrice === t.entryPrice
  )

/** Convert an imported trade into the central Trade object (no broker-specific model). */
export const toCentralTrade = (
  t: BrokerTrade,
  brokerName: string,
  portfolio: string,
  portfolioId?: string
): Omit<Trade, 'id'> => {
  const diff = t.side === 'buy' ? t.exitPrice - t.entryPrice : t.entryPrice - t.exitPrice
  const pnl = round2(diff * t.quantity)
  const pnlPercent = t.entryPrice > 0 ? round2((diff / t.entryPrice) * 100) : 0
  return {
    date: t.date,
    time: t.time,
    symbol: normalizeBrokerSymbol(t.symbol),
    side: t.side,
    quantity: t.quantity,
    entryPrice: t.entryPrice,
    exitPrice: t.exitPrice,
    pnl,
    pnlPercent,
    strategy: 'Imported',
    notes: `Synced from ${brokerName} on ${t.date}.`,
    status: 'closed',
    tags: ['imported'],
    mistakes: [],
    portfolio,
    ...(portfolioId ? { portfolioId } : {}),
    source: 'broker',
    fee: t.fee > 0 ? t.fee : undefined,
  }
}
