import type { Trade } from '../data/trades'

export const MAX_CSV_BYTES = 5 * 1024 * 1024

export interface CsvRow {
  index: number
  symbol: string
  date: string
  side: 'buy' | 'sell'
  quantity: number
  entryPrice: number
  exitPrice: number | null
  strategy: string
  notes: string
  portfolio: string
  fee: number
  time: string
  biasSituation: string
  entrySituation: string
  timeframe: string
  errors: string[]
}

export interface CsvParseResult {
  headers: string[]
  rows: CsvRow[]
  validCount: number
  errorCount: number
}

const REQUIRED = ['symbol', 'date', 'side', 'quantity', 'entry'] as const

const normalizeHeader = (h: string): string => {
  const k = h.trim().toLowerCase().replace(/[^a-z]/g, '')
  const aliases: Record<string, string> = {
    symbol: 'symbol',
    pair: 'symbol',
    instrument: 'symbol',
    ticker: 'symbol',
    date: 'date',
    opendate: 'date',
    time: 'time',
    opentime: 'time',
    side: 'side',
    direction: 'side',
    type: 'side',
    longshort: 'side',
    quantity: 'quantity',
    qty: 'quantity',
    size: 'quantity',
    contracts: 'quantity',
    amount: 'quantity',
    entry: 'entry',
    entryprice: 'entry',
    openprice: 'entry',
    price: 'entry',
    exit: 'exit',
    exitprice: 'exit',
    closeprice: 'exit',
    strategy: 'strategy',
    notes: 'notes',
    note: 'notes',
    comment: 'notes',
    portfolio: 'portfolio',
    account: 'portfolio',
    bias: 'biasSituation',
    biassituation: 'biasSituation',
    entrySituation: 'entrySituation',
    entrysituation: 'entrySituation',
    setup: 'entrySituation',
    timeframe: 'timeframe',
    tf: 'timeframe',
    fee: 'fee',
    fees: 'fee',
    commission: 'fee',
  }
  return aliases[k] ?? k
}

const parseNumber = (raw: string): number | null => {
  const cleaned = raw.trim().replace(/[$,\s]/g, '')
  if (cleaned === '') return null
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : null
}

const normalizeDate = (raw: string): string | null => {
  const v = raw.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const d = new Date(`${v}T12:00:00`)
    return Number.isNaN(d.getTime()) ? null : v
  }
  let m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (m) {
    const iso = `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`
    return Number.isNaN(new Date(`${iso}T12:00:00`).getTime()) ? null : iso
  }
  m = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
  if (m) {
    const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
    return Number.isNaN(new Date(`${iso}T12:00:00`).getTime()) ? null : iso
  }
  return null
}

const normalizeSide = (raw: string): 'buy' | 'sell' | null => {
  const v = raw.trim().toLowerCase()
  if (v === 'buy' || v === 'long' || v === 'b' || v === 'l') return 'buy'
  if (v === 'sell' || v === 'short' || v === 's') return 'sell'
  return null
}

const normalizeTime = (raw: string): string => {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return ''
  const hh = Math.min(23, parseInt(m[1], 10))
  return `${String(hh).padStart(2, '0')}:${m[2]}`
}

const splitLine = (line: string): string[] => {
  const cells: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current)
      current = ''
    } else if (ch === ';' && !inQuotes && !line.includes(',')) {
      cells.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current)
  return cells.map(c => c.trim())
}

export const validateCsvFile = (file: File): string | null => {
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (ext !== 'csv') return `'${file.name}' is not a CSV file. Choose a .csv export.`
  if (file.size === 0) return `'${file.name}' is empty. Choose a file with trade rows.`
  if (file.size > MAX_CSV_BYTES) return `'${file.name}' exceeds the 5 MB limit.`
  return null
}

export const parseCsvText = (text: string): CsvParseResult => {
  const lines = text.split(/\r?\n/).filter(l => l.trim() !== '')
  if (lines.length === 0) {
    return { headers: [], rows: [], validCount: 0, errorCount: 0 }
  }
  const headers = splitLine(lines[0]).map(normalizeHeader)
  const rows: CsvRow[] = []
  for (let i = 1; i < lines.length; i += 1) {
    const cells = splitLine(lines[i])
    const get = (key: string): string => {
      const idx = headers.indexOf(key)
      return idx >= 0 && idx < cells.length ? cells[idx] : ''
    }
    const errors: string[] = []
    for (const key of REQUIRED) {
      if (!get(key)) errors.push(`Missing ${key}`)
    }
    const symbol = get('symbol').toUpperCase()
    const date = normalizeDate(get('date'))
    if (get('date') && !date) errors.push(`Bad date "${get('date')}"`)
    const side = normalizeSide(get('side'))
    if (get('side') && !side) errors.push(`Bad side "${get('side')}"`)
    const quantity = parseNumber(get('quantity'))
    if (get('quantity') && (quantity === null || quantity <= 0)) errors.push(`Bad quantity "${get('quantity')}"`)
    const entryPrice = parseNumber(get('entry'))
    if (get('entry') && (entryPrice === null || entryPrice <= 0)) errors.push(`Bad entry "${get('entry')}"`)
    const exitRaw = get('exit')
    const exitPrice = exitRaw ? parseNumber(exitRaw) : null
    if (exitRaw && (exitPrice === null || exitPrice < 0)) errors.push(`Bad exit "${exitRaw}"`)
    const feeParsed = get('fee') ? parseNumber(get('fee')) : 0
    if (get('fee') && (feeParsed === null || feeParsed < 0)) errors.push(`Bad fee "${get('fee')}"`)
    rows.push({
      index: i,
      symbol,
      date: date ?? '',
      side: side ?? 'buy',
      quantity: quantity ?? 0,
      entryPrice: entryPrice ?? 0,
      exitPrice: exitPrice && exitPrice > 0 ? exitPrice : null,
      strategy: get('strategy') || 'Imported',
      notes: get('notes'),
      portfolio: get('portfolio'),
      biasSituation: get('biasSituation'),
      entrySituation: get('entrySituation'),
      timeframe: get('timeframe').toUpperCase(),
      fee: feeParsed ?? 0,
      time: normalizeTime(get('time')),
      errors,
    })
  }
  return {
    headers,
    rows,
    validCount: rows.filter(r => r.errors.length === 0).length,
    errorCount: rows.filter(r => r.errors.length > 0).length,
  }
}

const round2 = (v: number): number => Math.round(v * 100) / 100

export const csvRowToTrade = (row: CsvRow, portfolio: string, sourceLabel: string, portfolioId?: string): Omit<Trade, 'id'> => {
  const closed = row.exitPrice !== null && row.exitPrice > 0
  const diff = closed
    ? row.side === 'buy'
      ? (row.exitPrice as number) - row.entryPrice
      : row.entryPrice - (row.exitPrice as number)
    : 0
  const pnl = round2(diff * row.quantity)
  const pnlPercent = row.entryPrice > 0 ? round2((diff / row.entryPrice) * 100) : 0
  const noteParts = [`Imported from ${sourceLabel}.`]
  if (row.notes) noteParts.push(row.notes)
  return {
    date: row.date,
    symbol: row.symbol,
    side: row.side,
    quantity: row.quantity,
    entryPrice: Number(row.entryPrice.toFixed(8)),
    exitPrice: closed ? Number((row.exitPrice as number).toFixed(8)) : 0,
    pnl: closed ? pnl : 0,
    pnlPercent: closed ? pnlPercent : 0,
    strategy: row.strategy,
    notes: noteParts.join(' '),
    status: closed ? 'closed' : 'open',
    tags: ['imported'],
    mistakes: [],
    portfolio: row.portfolio || portfolio,
    ...(portfolioId ? { portfolioId } : {}),
    source: 'csv',
    ...(row.fee > 0 ? { fee: round2(row.fee) } : {}),
    ...(row.time ? { time: row.time } : {}),
    ...(row.biasSituation ? { biasSituation: row.biasSituation } : {}),
    ...(row.entrySituation ? { entrySituation: row.entrySituation } : {}),
    ...(row.timeframe ? { timeframe: row.timeframe } : {}),
  }
}

/** A ready-made template users can download to match the expected columns. */
export const CSV_TEMPLATE = [
  'symbol,date,side,quantity,entry,exit,strategy,notes,portfolio,fee',
  'AAPL,2024-01-15,buy,100,185.50,192.30,Momentum,Strong earnings,,4.50',
  'TSLA,2024-01-14,sell,50,210.00,205.50,Scalping,Quick reversal,,0',
].join('\n')
