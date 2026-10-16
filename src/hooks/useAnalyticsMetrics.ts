import { useMemo } from 'react'
import type { Trade } from '../data/trades'

export interface SideStats {
  count: number
  wins: number
  losses: number
  winRate: number
  pnl: number
  avgPnl: number
  avgWin: number
  avgLoss: number
}

export interface SymbolStat {
  symbol: string
  trades: number
  pnl: number
  avg: number
  winRate: number
}

export interface DayStat {
  date: string
  pnl: number
  trades: number
}

export interface EquityPoint {
  date: string
  cumulative: number
}

export interface AnalyticsMetrics {
  count: number
  wins: number
  losses: number
  winRate: number
  totalPnl: number
  grossProfit: number
  grossLoss: number
  profitFactor: number | null
  expectedValue: number
  largestWin: number
  largestLoss: number
  avgWin: number
  avgLoss: number
  longs: SideStats
  shorts: SideStats
  symbols: SymbolStat[]
  bestSymbolSum: SymbolStat | null
  worstSymbolSum: SymbolStat | null
  bestSymbolAvg: SymbolStat | null
  worstSymbolAvg: SymbolStat | null
  daily: DayStat[]
  bestDay: DayStat | null
  worstDay: DayStat | null
  equity: EquityPoint[]
  maxDrawdown: number
  maxDrawdownPct: number
  totalFees: number
  avgRR: number | null
}

const emptySide = (): SideStats => ({
  count: 0, wins: 0, losses: 0, winRate: 0, pnl: 0, avgPnl: 0, avgWin: 0, avgLoss: 0,
})

const sideStats = (trades: Trade[]): SideStats => {
  const wins = trades.filter(t => t.pnl > 0)
  const losses = trades.filter(t => t.pnl < 0)
  const pnl = trades.reduce((s, t) => s + t.pnl, 0)
  return {
    count: trades.length,
    wins: wins.length,
    losses: losses.length,
    winRate: trades.length > 0 ? (wins.length / trades.length) * 100 : 0,
    pnl,
    avgPnl: trades.length > 0 ? pnl / trades.length : 0,
    avgWin: wins.length > 0 ? wins.reduce((s, t) => s + t.pnl, 0) / wins.length : 0,
    avgLoss: losses.length > 0 ? losses.reduce((s, t) => s + t.pnl, 0) / losses.length : 0,
  }
}

export const computeAnalytics = (trades: Trade[]): AnalyticsMetrics => {
  const wins = trades.filter(t => t.pnl > 0)
  const losses = trades.filter(t => t.pnl < 0)
  const grossProfit = wins.reduce((s, t) => s + t.pnl, 0)
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0))
  const totalPnl = trades.reduce((s, t) => s + t.pnl, 0)

  const longs = sideStats(trades.filter(t => t.side === 'buy'))
  const shorts = sideStats(trades.filter(t => t.side === 'sell'))

  const bySymbol = new Map<string, Trade[]>()
  for (const t of trades) {
    const list = bySymbol.get(t.symbol) ?? []
    list.push(t)
    bySymbol.set(t.symbol, list)
  }
  const symbols: SymbolStat[] = Array.from(bySymbol.entries()).map(([symbol, list]) => {
    const pnl = list.reduce((s, t) => s + t.pnl, 0)
    const w = list.filter(t => t.pnl > 0).length
    return {
      symbol,
      trades: list.length,
      pnl,
      avg: list.length > 0 ? pnl / list.length : 0,
      winRate: list.length > 0 ? (w / list.length) * 100 : 0,
    }
  })

  const bySum = [...symbols].sort((a, b) => b.pnl - a.pnl)
  const byAvg = [...symbols].sort((a, b) => b.avg - a.avg)

  const byDay = new Map<string, Trade[]>()
  for (const t of trades) {
    const list = byDay.get(t.date) ?? []
    list.push(t)
    byDay.set(t.date, list)
  }
  const daily: DayStat[] = Array.from(byDay.entries())
    .map(([date, list]) => ({ date, pnl: list.reduce((s, t) => s + t.pnl, 0), trades: list.length }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))

  let cumulative = 0
  let peak = 0
  let maxDrawdown = 0
  let maxDrawdownPct = 0
  const equity: EquityPoint[] = daily.map(d => {
    cumulative += d.pnl
    if (cumulative > peak) peak = cumulative
    const dd = cumulative - peak
    if (dd < maxDrawdown) {
      maxDrawdown = dd
      maxDrawdownPct = peak > 0 ? (dd / peak) * 100 : 0
    }
    return { date: d.date, cumulative }
  })

  const rrValues: number[] = []
  for (const t of trades) {
    if (t.status === 'closed' && t.stopLoss != null && t.stopLoss > 0) {
      const risk = Math.abs(t.entryPrice - t.stopLoss)
      if (risk > 0) rrValues.push(t.pnl / risk)
    }
  }

  return {
    count: trades.length,
    wins: wins.length,
    losses: losses.length,
    winRate: trades.length > 0 ? (wins.length / trades.length) * 100 : 0,
    totalPnl,
    grossProfit,
    grossLoss,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
    expectedValue: trades.length > 0 ? totalPnl / trades.length : 0,
    largestWin: wins.length > 0 ? Math.max(...wins.map(t => t.pnl)) : 0,
    largestLoss: losses.length > 0 ? Math.min(...losses.map(t => t.pnl)) : 0,
    avgWin: wins.length > 0 ? grossProfit / wins.length : 0,
    avgLoss: losses.length > 0 ? -grossLoss / losses.length : 0,
    longs,
    shorts,
    symbols,
    bestSymbolSum: bySum[0] ?? null,
    worstSymbolSum: bySum.length > 0 ? bySum[bySum.length - 1] : null,
    bestSymbolAvg: byAvg[0] ?? null,
    worstSymbolAvg: byAvg.length > 0 ? byAvg[byAvg.length - 1] : null,
    daily,
    bestDay: daily.length > 0 ? daily.reduce((a, b) => (b.pnl > a.pnl ? b : a)) : null,
    worstDay: daily.length > 0 ? daily.reduce((a, b) => (b.pnl < a.pnl ? b : a)) : null,
    equity,
    maxDrawdown,
    maxDrawdownPct,
    totalFees: trades.reduce((s, t) => s + (t.fee ?? 0), 0),
    avgRR: rrValues.length > 0 ? rrValues.reduce((s, v) => s + v, 0) / rrValues.length : null,
  }
}

export const useAnalyticsMetrics = (trades: Trade[]): AnalyticsMetrics =>
  useMemo(() => computeAnalytics(trades), [trades])
