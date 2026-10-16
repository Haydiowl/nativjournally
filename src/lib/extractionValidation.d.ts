export interface ExtractionLike {
  /** Server responses use `symbol`; client detections use `pair`. */
  symbol?: string | null
  pair?: string | null
  /** Accepts both server (BUY/SELL) and client (buy/sell) casings. */
  direction: 'BUY' | 'SELL' | 'buy' | 'sell' | null
  entry: number | null
  stopLoss: number | null
  takeProfit: number | null
  /** Live market price shown on the chart — never a substitute for entry. */
  currentPrice?: number | null
  riskReward?: number | null
  riskAmount?: number | null
  rewardAmount?: number | null
  orderType?: string | null
}

export interface ValidationIssue {
  field: string
  message: string
}

export const normalizeSymbol: (raw: string | null) => string | null

export const maxDecimalsFor: (symbol: string | null) => number

export const validateExtraction: (ex: ExtractionLike) => ValidationIssue[]
