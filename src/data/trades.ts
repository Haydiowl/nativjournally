export interface Trade {
  id: string
  date: string
  symbol: string
  side: 'buy' | 'sell'
  quantity: number
  entryPrice: number
  exitPrice: number
  pnl: number
  pnlPercent: number
  strategy: string
  notes: string
  status: 'open' | 'closed'
  tags: string[]
  mistakes: string[]
  portfolio?: string
  /**
   * Stable portfolio identifier (Phase 3 — portfolio isolation). Written at
   * creation/edit time from the live portfolio registry alongside `portfolio`
   * (which the existing filters, presets, settings, journal views, and CSV
   * aliases all key on). Absent on historical records, which keep resolving
   * by name exactly as before — no data is rewritten.
   */
  portfolioId?: string
  fee?: number
  stopLoss?: number
  targets?: number[]
  confidence?: [number, number]
  /** Trade screenshots/images. Durable refs (preferred) or legacy URL strings. */
  images?: Array<import('../lib/tradeImages').TradeImageRef | string>
  /** Entry time as HH:MM (24h). Absent on legacy/demo trades. */
  time?: string
  /** Leverage multiplier, when known. */
  leverage?: number
  /** Which Log Trade method created this trade. Absent on legacy/demo trades. */
  source?: 'manual' | 'broker' | 'csv' | 'screenshot'
  /** Setup context (Nexx-style situations). */
  biasSituation?: string
  entrySituation?: string
  timeframe?: string
  /** Take-it-again self assessment. */
  takeAgain?: 'yes' | 'no' | 'maybe'
  /** Planned risk/reward ratio (Phase 2 — Log Trade "Planned R:R"). */
  riskReward?: number
  /**
   * Phase 4 (My Edge) — lightweight behavior context. All optional;
   * historical records without them stay fully valid.
   */
  /** Pre-trade emotional state, user-recorded free text (suggestions only). */
  mood?: string
  /** Whether the trade followed the user's plan. Absent = unrecorded. */
  planFollowed?: import('./executionCriteria').PlanFollowed
  /**
   * Per-criterion user confirmations (`ExecutionCriterionId` → answer).
   * Absent keys are UNANSWERED — never pass or fail. No automatic
   * evaluation exists: the model keeps no plan record, stop history, or
   * target-fill trail to judge against.
   */
  planChecks?: Partial<Record<import('./executionCriteria').ExecutionCriterionId, boolean>>
}

export const initialTrades: Trade[] = [
  { id: '1', date: '2024-01-15', symbol: 'AAPL', side: 'buy', quantity: 100, entryPrice: 185.50, exitPrice: 192.30, pnl: 680.00, pnlPercent: 3.67, strategy: 'Momentum', notes: 'Strong earnings momentum', status: 'closed', tags: ['tech', 'momentum'], mistakes: [] },
  { id: '2', date: '2024-01-14', symbol: 'TSLA', side: 'sell', quantity: 50, entryPrice: 210.00, exitPrice: 205.50, pnl: 225.00, pnlPercent: 2.14, strategy: 'Scalping', notes: 'Quick reversal', status: 'closed', tags: ['ev', 'scalping'], mistakes: [] },
  { id: '3', date: '2024-01-13', symbol: 'MSFT', side: 'buy', quantity: 75, entryPrice: 378.20, exitPrice: 385.00, pnl: 510.00, pnlPercent: 1.80, strategy: 'Swing', notes: 'Cloud earnings beat', status: 'closed', tags: ['tech', 'swing'], mistakes: [] },
  { id: '4', date: '2024-01-12', symbol: 'NVDA', side: 'buy', quantity: 30, entryPrice: 875.00, exitPrice: 890.00, pnl: 450.00, pnlPercent: 1.71, strategy: 'Momentum', notes: 'AI hype continues', status: 'closed', tags: ['ai', 'momentum'], mistakes: [] },
  { id: '5', date: '2024-01-11', symbol: 'AMZN', side: 'buy', quantity: 40, entryPrice: 155.00, exitPrice: 152.00, pnl: -120.00, pnlPercent: -1.94, strategy: 'Value', notes: 'Missed target', status: 'closed', tags: ['retail', 'value'], mistakes: ['Chased entry'] },
  { id: '6', date: '2024-01-10', symbol: 'META', side: 'buy', quantity: 25, entryPrice: 352.00, exitPrice: 361.50, pnl: 237.50, pnlPercent: 2.70, strategy: 'Swing', notes: 'Ad revenue growth', status: 'closed', tags: ['tech', 'swing'], mistakes: [] },
  { id: '7', date: '2024-01-10', symbol: 'GOOGL', side: 'sell', quantity: 60, entryPrice: 141.00, exitPrice: 144.50, pnl: -210.00, pnlPercent: -2.48, strategy: 'Scalping', notes: 'Stop loss hit', status: 'closed', tags: ['tech', 'scalping'], mistakes: ['Moved stop loss'] },
  { id: '8', date: '2024-01-09', symbol: 'AMD', side: 'buy', quantity: 80, entryPrice: 128.00, exitPrice: 134.75, pnl: 540.00, pnlPercent: 5.27, strategy: 'Momentum', notes: 'Semiconductor rally', status: 'closed', tags: ['tech', 'momentum'], mistakes: [] },
  { id: '9', date: '2024-01-09', symbol: 'SPY', side: 'buy', quantity: 20, entryPrice: 470.00, exitPrice: 473.50, pnl: 70.00, pnlPercent: 0.74, strategy: 'Position', notes: 'Index swing trade', status: 'closed', tags: ['index', 'position'], mistakes: [] },
  { id: '10', date: '2024-01-08', symbol: 'QQQ', side: 'buy', quantity: 35, entryPrice: 395.00, exitPrice: 390.00, pnl: -175.00, pnlPercent: -1.27, strategy: 'Swing', notes: 'Pullback entry', status: 'closed', tags: ['index', 'swing'], mistakes: ['Oversized position'] },
  { id: '11', date: '2024-01-08', symbol: 'TSLA', side: 'buy', quantity: 45, entryPrice: 215.00, exitPrice: 222.00, pnl: 315.00, pnlPercent: 3.26, strategy: 'Momentum', notes: 'Delivery numbers beat', status: 'closed', tags: ['ev', 'momentum'], mistakes: ['Early exit'] },
  { id: '12', date: '2024-01-05', symbol: 'NFLX', side: 'sell', quantity: 15, entryPrice: 485.00, exitPrice: 492.00, pnl: -105.00, pnlPercent: -1.44, strategy: 'Scalping', notes: 'Overextended short', status: 'closed', tags: ['tech', 'scalping'], mistakes: ['FOMO entry'] },
  { id: '13', date: '2024-01-05', symbol: 'JPM', side: 'buy', quantity: 50, entryPrice: 172.00, exitPrice: 175.50, pnl: 175.00, pnlPercent: 2.03, strategy: 'Value', notes: 'Bank earnings play', status: 'closed', tags: ['finance', 'value'], mistakes: [] },
  { id: '14', date: '2024-01-04', symbol: 'AAPL', side: 'sell', quantity: 50, entryPrice: 188.00, exitPrice: 185.00, pnl: 150.00, pnlPercent: 1.60, strategy: 'Scalping', notes: 'Day trade reversal', status: 'closed', tags: ['tech', 'scalping'], mistakes: [] },
  { id: '15', date: '2024-01-04', symbol: 'COIN', side: 'buy', quantity: 30, entryPrice: 88.00, exitPrice: 82.50, pnl: -165.00, pnlPercent: -6.25, strategy: 'Momentum', notes: 'Crypto pullback', status: 'closed', tags: ['crypto', 'momentum'], mistakes: ['Revenge trading', 'Oversized position'] },
  { id: '16', date: '2024-01-03', symbol: 'MSFT', side: 'buy', quantity: 40, entryPrice: 370.00, exitPrice: 378.00, pnl: 320.00, pnlPercent: 2.16, strategy: 'Swing', notes: 'AI copilot adoption', status: 'closed', tags: ['tech', 'ai', 'swing'], mistakes: [] },
  { id: '17', date: '2024-01-03', symbol: 'NVDA', side: 'sell', quantity: 20, entryPrice: 900.00, exitPrice: 880.00, pnl: 400.00, pnlPercent: 2.22, strategy: 'Scalping', notes: 'Profit taking', status: 'closed', tags: ['ai', 'scalping'], mistakes: [] },
  { id: '18', date: '2024-01-02', symbol: 'AMZN', side: 'buy', quantity: 60, entryPrice: 148.00, exitPrice: 153.00, pnl: 300.00, pnlPercent: 3.38, strategy: 'Momentum', notes: 'AWS growth acceleration', status: 'closed', tags: ['retail', 'momentum'], mistakes: [] },
  { id: '19', date: '2024-01-02', symbol: 'SPY', side: 'buy', quantity: 15, entryPrice: 468.00, exitPrice: 471.00, pnl: 45.00, pnlPercent: 0.64, strategy: 'Position', notes: 'New year positioning', status: 'closed', tags: ['index', 'position'], mistakes: [] },
  { id: '20', date: '2024-01-02', symbol: 'META', side: 'sell', quantity: 20, entryPrice: 348.00, exitPrice: 355.00, pnl: -140.00, pnlPercent: -2.01, strategy: 'Value', notes: 'Value trap', status: 'closed', tags: ['tech', 'value'], mistakes: ['Held too long'] },
]

export const strategies = ['Momentum', 'Swing', 'Scalping', 'Value', 'Position', 'Options']
export const tags = ['tech', 'ai', 'ev', 'retail', 'momentum', 'swing', 'scalping', 'value', 'index', 'finance', 'crypto']