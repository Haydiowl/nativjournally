import { useState, useMemo, useCallback, useEffect } from 'react'
import { useApp } from '../context/AppContext'
import { matchesShellFilters } from '../store/shellFilters'
import type { Trade } from '../data/trades'

export type SortField =
  | 'date'
  | 'symbol'
  | 'side'
  | 'quantity'
  | 'entryPrice'
  | 'exitPrice'
  | 'pnl'
  | 'pnlPercent'
  | 'strategy'
  | 'status'

export type SortDirection = 'asc' | 'desc'

export interface StrategyStat {
  strategy: string
  trades: number
  wins: number
  winRate: number
  totalPnl: number
}

export interface TagStat {
  tag: string
  trades: number
  totalPnl: number
}

export interface MistakeStat {
  mistake: string
  trades: number
  totalPnl: number
}

export const COLUMN_KEYS = [
  'date',
  'symbol',
  'side',
  'quantity',
  'entryPrice',
  'exitPrice',
  'pnl',
  'pnlPercent',
  'strategy',
  'status',
] as const

export type ColumnKey = (typeof COLUMN_KEYS)[number]

export const PAGE_SIZE_OPTIONS = [
  { value: '10', label: '10 per page' },
  { value: '25', label: '25 per page' },
  { value: '50', label: '50 per page' },
  { value: '100', label: '100 per page' },
]

const compare = (a: Trade, b: Trade, field: SortField): number => {
  const va = a[field]
  const vb = b[field]
  if (typeof va === 'number' && typeof vb === 'number') return va - vb
  return String(va).localeCompare(String(vb))
}

export const useJournal = () => {
  const {
    trades,
    filter,
    setFilter,
    searchQuery,
    setSearchQuery,
    deleteTrade,
    shellFilters,
    settings,
  } = useApp()

  const [sideFilter, setSideFilter] = useState('all')
  const [strategyFilter, setStrategyFilter] = useState('all')
  const [symbolFilter, setSymbolFilter] = useState('all')
  const [tagFilter, setTagFilter] = useState('all')
  const [mistakeFilter, setMistakeFilter] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortField, setSortField] = useState<SortField>('date')
  const [sortDir, setSortDir] = useState<SortDirection>('desc')
  const [page, setPage] = useState(1)
  // Default page size comes from Preferences; changing it here is session-local.
  const [pageSize, setPageSize] = useState(settings.pageSize)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [visibleColumns, setVisibleColumns] = useState<Record<ColumnKey, boolean>>({
    date: true,
    symbol: true,
    side: true,
    quantity: true,
    entryPrice: true,
    exitPrice: true,
    pnl: true,
    pnlPercent: true,
    strategy: true,
    status: true,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retryNonce, setRetryNonce] = useState(0)

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 350)
    return () => clearTimeout(timer)
  }, [])

  const strategies = useMemo(() => {
    const set = new Set(trades.map(t => t.strategy))
    return Array.from(set).sort()
  }, [trades])

  const symbols = useMemo(() => {
    const set = new Set(trades.map(t => t.symbol))
    return Array.from(set).sort()
  }, [trades])

  const filteredTrades = useMemo(() => {
    try {
      setError(null)
      const q = searchQuery.trim().toLowerCase()
      const result = trades.filter(trade => {
        const matchesShell = matchesShellFilters(trade, shellFilters)
        const matchesStatus = filter === 'all' || trade.status === filter
        const matchesSide = sideFilter === 'all' || trade.side === sideFilter
        const matchesStrategy = strategyFilter === 'all' || trade.strategy === strategyFilter
        const matchesSymbol = symbolFilter === 'all' || trade.symbol === symbolFilter
        const matchesTag = tagFilter === 'all' || trade.tags.includes(tagFilter)
        const matchesMistake = mistakeFilter === 'all' || trade.mistakes.includes(mistakeFilter)
        const matchesFrom = !dateFrom || trade.date >= dateFrom
        const matchesTo = !dateTo || trade.date <= dateTo
        const matchesSearch =
          q === '' ||
          trade.symbol.toLowerCase().includes(q) ||
          trade.strategy.toLowerCase().includes(q) ||
          trade.notes.toLowerCase().includes(q) ||
          trade.tags.some(tag => tag.toLowerCase().includes(q)) ||
          trade.mistakes.some(mistake => mistake.toLowerCase().includes(q))
        return (
          matchesShell && matchesStatus && matchesSide && matchesStrategy && matchesSymbol &&
          matchesTag && matchesMistake && matchesFrom && matchesTo && matchesSearch
        )
      })
      return result.sort((a, b) => {
        const cmp = compare(a, b, sortField)
        return sortDir === 'asc' ? cmp : -cmp
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to filter trades')
      return []
    }
  }, [
    trades,
    shellFilters,
    filter,
    sideFilter,
    strategyFilter,
    symbolFilter,
    tagFilter,
    mistakeFilter,
    dateFrom,
    dateTo,
    searchQuery,
    sortField,
    sortDir,
    retryNonce,
  ])

  const totalFiltered = filteredTrades.length
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize))
  const safePage = Math.min(page, totalPages)
  const startIndex = (safePage - 1) * pageSize
  const paginatedTrades = filteredTrades.slice(startIndex, startIndex + pageSize)

  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  const activeFilterCount =
    (filter !== 'all' ? 1 : 0) +
    (sideFilter !== 'all' ? 1 : 0) +
    (strategyFilter !== 'all' ? 1 : 0) +
    (symbolFilter !== 'all' ? 1 : 0) +
    (tagFilter !== 'all' ? 1 : 0) +
    (mistakeFilter !== 'all' ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0)

  const toggleSort = useCallback(
    (field: SortField) => {
      if (field === sortField) {
        setSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
      } else {
        setSortField(field)
        setSortDir(field === 'date' || field === 'pnl' || field === 'pnlPercent' ? 'desc' : 'asc')
      }
      setPage(1)
    },
    [sortField]
  )

  const clearFilters = useCallback(() => {
    setFilter('all')
    setSideFilter('all')
    setStrategyFilter('all')
    setSymbolFilter('all')
    setTagFilter('all')
    setMistakeFilter('all')
    setDateFrom('')
    setDateTo('')
    setSearchQuery('')
    setPage(1)
  }, [setFilter, setSearchQuery])

  const removeFilter = useCallback(
    (key: 'status' | 'side' | 'strategy' | 'symbol' | 'tag' | 'mistake' | 'dateFrom' | 'dateTo' | 'search') => {
      switch (key) {
        case 'status':
          setFilter('all')
          break
        case 'side':
          setSideFilter('all')
          break
        case 'strategy':
          setStrategyFilter('all')
          break
        case 'symbol':
          setSymbolFilter('all')
          break
        case 'tag':
          setTagFilter('all')
          break
        case 'mistake':
          setMistakeFilter('all')
          break
        case 'dateFrom':
          setDateFrom('')
          break
        case 'dateTo':
          setDateTo('')
          break
        case 'search':
          setSearchQuery('')
          break
      }
      setPage(1)
    },
    [setFilter, setSearchQuery]
  )

  const toggleRowSelected = useCallback((id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
  }, [])

  const pageIds = paginatedTrades.map(t => t.id)
  const allPageSelected = pageIds.length > 0 && pageIds.every(id => selectedIds.includes(id))
  const somePageSelected = pageIds.some(id => selectedIds.includes(id))

  const toggleSelectAllPage = useCallback(() => {
    setSelectedIds(prev => {
      if (pageIds.length > 0 && pageIds.every(id => prev.includes(id))) {
        return prev.filter(id => !pageIds.includes(id))
      }
      return Array.from(new Set([...prev, ...pageIds]))
    })
  }, [pageIds])

  const clearSelection = useCallback(() => setSelectedIds([]), [])

  const deleteSelected = useCallback(() => {
    selectedIds.forEach(id => deleteTrade(id))
    setSelectedIds([])
  }, [selectedIds, deleteTrade])

  const toggleColumn = useCallback((key: ColumnKey) => {
    setVisibleColumns(prev => ({ ...prev, [key]: !prev[key] }))
  }, [])

  const exportCsv = useCallback(() => {
    const source =
      selectedIds.length > 0
        ? filteredTrades.filter(t => selectedIds.includes(t.id))
        : paginatedTrades
    const headers = [
      'Date',
      'Symbol',
      'Side',
      'Quantity',
      'Entry Price',
      'Exit Price',
      'P&L',
      'P&L %',
      'Strategy',
      'Status',
      'Notes',
      'Tags',
      'Mistakes',
    ]
    const escape = (v: string | number) => {
      const s = String(v)
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const rows = source.map(t =>
      [
        t.date,
        t.symbol,
        t.side,
        t.quantity,
        t.entryPrice,
        t.exitPrice,
        t.pnl,
        t.pnlPercent,
        t.strategy,
        t.status,
        t.notes,
        t.tags.join(' '),
        t.mistakes.join(' '),
      ]
        .map(escape)
        .join(',')
    )
    const csv = [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `nativjournal-trades-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }, [selectedIds, filteredTrades, paginatedTrades])

  const retry = useCallback(() => {
    setError(null)
    setRetryNonce(n => n + 1)
    setLoading(true)
    setTimeout(() => setLoading(false), 350)
  }, [])

  const strategyStats = useMemo<StrategyStat[]>(() => {
    const map = new Map<string, StrategyStat>()
    for (const t of trades) {
      const stat = map.get(t.strategy) ?? { strategy: t.strategy, trades: 0, wins: 0, winRate: 0, totalPnl: 0 }
      stat.trades += 1
      if (t.pnl > 0) stat.wins += 1
      stat.totalPnl += t.pnl
      map.set(t.strategy, stat)
    }
    return Array.from(map.values())
      .map(s => ({ ...s, winRate: s.trades > 0 ? (s.wins / s.trades) * 100 : 0 }))
      .sort((a, b) => b.totalPnl - a.totalPnl)
  }, [trades])

  const tagStats = useMemo<TagStat[]>(() => {
    const map = new Map<string, TagStat>()
    for (const t of trades) {
      for (const tag of t.tags) {
        const stat = map.get(tag) ?? { tag, trades: 0, totalPnl: 0 }
        stat.trades += 1
        stat.totalPnl += t.pnl
        map.set(tag, stat)
      }
    }
    return Array.from(map.values()).sort((a, b) => b.trades - a.trades || a.tag.localeCompare(b.tag))
  }, [trades])

  const mistakeStats = useMemo<MistakeStat[]>(() => {
    const map = new Map<string, MistakeStat>()
    for (const t of trades) {
      for (const mistake of t.mistakes) {
        const stat = map.get(mistake) ?? { mistake, trades: 0, totalPnl: 0 }
        stat.trades += 1
        stat.totalPnl += t.pnl
        map.set(mistake, stat)
      }
    }
    return Array.from(map.values()).sort((a, b) => b.trades - a.trades || a.mistake.localeCompare(b.mistake))
  }, [trades])

  return {
    trades,
    filteredTrades,
    paginatedTrades,
    totalFiltered,
    page: safePage,
    totalPages,
    pageSize,
    setPageSize: (size: number) => {
      setPageSize(size)
      setPage(1)
    },
    setPage,
    startIndex,
    sortField,
    sortDir,
    toggleSort,
    filter,
    setFilter: (value: string) => {
      setFilter(value)
      setPage(1)
    },
    sideFilter,
    setSideFilter: (value: string) => {
      setSideFilter(value)
      setPage(1)
    },
    strategyFilter,
    setStrategyFilter: (value: string) => {
      setStrategyFilter(value)
      setPage(1)
    },
    symbolFilter,
    setSymbolFilter: (value: string) => {
      setSymbolFilter(value)
      setPage(1)
    },
    tagFilter,
    setTagFilter: (value: string) => {
      setTagFilter(value)
      setPage(1)
    },
    mistakeFilter,
    setMistakeFilter: (value: string) => {
      setMistakeFilter(value)
      setPage(1)
    },
    dateFrom,
    setDateFrom: (value: string) => {
      setDateFrom(value)
      setPage(1)
    },
    dateTo,
    setDateTo: (value: string) => {
      setDateTo(value)
      setPage(1)
    },
    searchQuery,
    setSearchQuery: (value: string) => {
      setSearchQuery(value)
      setPage(1)
    },
    activeFilterCount,
    clearFilters,
    removeFilter,
    strategies,
    symbols,
    strategyStats,
    tagStats,
    mistakeStats,
    selectedIds,
    toggleRowSelected,
    toggleSelectAllPage,
    allPageSelected,
    somePageSelected,
    clearSelection,
    deleteSelected,
    visibleColumns,
    toggleColumn,
    exportCsv,
    loading,
    error,
    retry,
    clearAllDataPath: retry,
  }
}
