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
}
