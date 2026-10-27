import { Trade } from '../data/trades'

export interface DashboardMetrics {
  totalPnl: number
  totalTrades: number
  winningTrades: number
  losingTrades: number
  winRate: number
  profitFactor: number
  avgWin: number
  avgLoss: number
  maxDrawdown: number
  maxDrawdownPercent: number
  avgTrade: number
  bestTrade: number
  worstTrade: number
  sharpeRatio: number
  expectancy: number
  winStreak: number
  lossStreak: number
}

export const computeMetrics = (trades: Trade[]): DashboardMetrics => {
  if (trades.length === 0) {
    return {
      totalPnl: 0, totalTrades: 0, winningTrades: 0, losingTrades: 0,
      winRate: 0, profitFactor: 0, avgWin: 0, avgLoss: 0,
      maxDrawdown: 0, maxDrawdownPercent: 0, avgTrade: 0,
      bestTrade: 0, worstTrade: 0, sharpeRatio: 0, expectancy: 0,
      winStreak: 0, lossStreak: 0,
    }
  }

  const totalPnl = trades.reduce((s, t) => s + t.pnl, 0)
  const winningTrades = trades.filter(t => t.pnl > 0)
  const losingTrades = trades.filter(t => t.pnl < 0)
  const winRate = (winningTrades.length / trades.length) * 100

  const grossWin = winningTrades.reduce((s, t) => s + t.pnl, 0)
  const grossLoss = Math.abs(losingTrades.reduce((s, t) => s + t.pnl, 0))
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 999 : 0

  const avgWin = winningTrades.length > 0 ? grossWin / winningTrades.length : 0
  const avgLoss = losingTrades.length > 0 ? grossLoss / losingTrades.length : 0
  const avgTrade = totalPnl / trades.length
  const expectancy = (winRate / 100) * avgWin - (1 - winRate / 100) * avgLoss

  const bestTrade = Math.max(...trades.map(t => t.pnl))
  const worstTrade = Math.min(...trades.map(t => t.pnl))

  let peak = 0
  let maxDrawdown = 0
  let maxDrawdownPercent = 0
  let cumPnl = 0
  for (const t of trades) {
    cumPnl += t.pnl
    if (cumPnl > peak) peak = cumPnl
    const dd = peak - cumPnl
    if (dd > maxDrawdown) {
      maxDrawdown = dd
      maxDrawdownPercent = peak > 0 ? (dd / peak) * 100 : 0
    }
  }

  const returns = trades.map(t => t.pnl)
  const mean = returns.reduce((s, r) => s + r, 0) / returns.length
  const variance = returns.reduce((s, r) => s + Math.pow(r - mean, 2), 0) / returns.length
  const stdDev = Math.sqrt(variance)
  const sharpeRatio = stdDev > 0 ? (mean / stdDev) * Math.sqrt(252) : 0

  let winStreak = 0
  let lossStreak = 0
  let currentWin = 0
  let currentLoss = 0
  for (const t of trades) {
    if (t.pnl > 0) { currentWin++; currentLoss = 0 }
    else if (t.pnl < 0) { currentLoss++; currentWin = 0 }
    if (currentWin > winStreak) winStreak = currentWin
    if (currentLoss > lossStreak) lossStreak = currentLoss
  }

  return {
    totalPnl, totalTrades: trades.length, winningTrades: winningTrades.length,
    losingTrades: losingTrades.length, winRate, profitFactor, avgWin, avgLoss,
    maxDrawdown, maxDrawdownPercent, avgTrade, bestTrade, worstTrade,
    sharpeRatio, expectancy, winStreak, lossStreak,
  }
}

export interface EquityPoint {
  date: string
  cumulativePnl: number
  dailyPnl: number
  trade: Trade
}

export const computeEquityCurve = (trades: Trade[]): EquityPoint[] => {
  const sorted = [...trades].sort((a, b) => a.date.localeCompare(b.date))
  let cumPnl = 0
  return sorted.map(t => {
    cumPnl += t.pnl
    return { date: t.date, cumulativePnl: cumPnl, dailyPnl: t.pnl, trade: t }
  })
}

export interface StrategyMetric {
  strategy: string
  trades: number
  wins: number
  losses: number
  winRate: number
  totalPnl: number
  avgPnl: number
  bestTrade: number
  worstTrade: number
}

export const computeStrategyMetrics = (trades: Trade[]): StrategyMetric[] => {
  const map = new Map<string, Trade[]>()
  for (const t of trades) {
    const existing = map.get(t.strategy) || []
    existing.push(t)
    map.set(t.strategy, existing)
  }
  const results: StrategyMetric[] = []
  for (const [strategy, strategyTrades] of map) {
    const wins = strategyTrades.filter(t => t.pnl > 0).length
    const losses = strategyTrades.filter(t => t.pnl < 0).length
    const totalPnl = strategyTrades.reduce((s, t) => s + t.pnl, 0)
    results.push({
      strategy,
      trades: strategyTrades.length,
      wins, losses,
      winRate: (wins / strategyTrades.length) * 100,
      totalPnl,
      avgPnl: totalPnl / strategyTrades.length,
      bestTrade: Math.max(...strategyTrades.map(t => t.pnl)),
      worstTrade: Math.min(...strategyTrades.map(t => t.pnl)),
    })
  }
  return results.sort((a, b) => b.totalPnl - a.totalPnl)
}

export interface SymbolMetric {
  symbol: string
  trades: number
  totalPnl: number
  avgPnl: number
  winRate: number
  side: 'buy' | 'sell'
}

export const computeSymbolMetrics = (trades: Trade[]): SymbolMetric[] => {
  const map = new Map<string, Trade[]>()
  for (const t of trades) {
    const existing = map.get(t.symbol) || []
    existing.push(t)
    map.set(t.symbol, existing)
  }
  const results: SymbolMetric[] = []
  for (const [symbol, symbolTrades] of map) {
    const wins = symbolTrades.filter(t => t.pnl > 0).length
    const totalPnl = symbolTrades.reduce((s, t) => s + t.pnl, 0)
    results.push({
      symbol,
      trades: symbolTrades.length,
      totalPnl,
      avgPnl: totalPnl / symbolTrades.length,
      winRate: (wins / symbolTrades.length) * 100,
      side: symbolTrades[0].side,
    })
  }
  return results.sort((a, b) => b.totalPnl - a.totalPnl)
}

export interface DayOfWeekMetric {
  day: string
  trades: number
  totalPnl: number
  winRate: number
}

export const computeDayOfWeekMetrics = (trades: Trade[]): DayOfWeekMetric[] => {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const map = new Map<number, Trade[]>()
  for (const t of trades) {
    const day = new Date(t.date).getDay()
    const existing = map.get(day) || []
    existing.push(t)
    map.set(day, existing)
  }
  return days.map((day, i) => {
    const dayTrades = map.get(i) || []
    const wins = dayTrades.filter(t => t.pnl > 0).length
    const totalPnl = dayTrades.reduce((s, t) => s + t.pnl, 0)
    return {
      day,
      trades: dayTrades.length,
      totalPnl,
      winRate: dayTrades.length > 0 ? (wins / dayTrades.length) * 100 : 0,
    }
  })
}