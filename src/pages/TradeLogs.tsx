import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  TrendingUp, Plus, Download, Tags, Search, Trash2, ChevronLeft, ChevronRight, X,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useTradeStore } from '../store/useTradeStore'
import { useJournal } from '../hooks/useJournal'
import Button from '../components/ui/Button'
import Modal from '../components/ui/Modal'
import EmptyState from '../components/ui/EmptyState'
import { useToast } from '../components/ui/Toast'
import PageHeader from '../components/PageHeader'
import InfoHint from '../components/ui/InfoHint'
import SectionHeader from '../components/ui/SectionHeader'
import ShellFilterBanner from '../components/shell/ShellFilterBanner'
import TradeStatsCards from '../components/tradelogs/TradeStatsCards'
import TradesFilterBar from '../components/tradelogs/TradesFilterBar'
import TradesTable, { type TradeSortField } from '../components/tradelogs/TradesTable'
import TradesEmptyState from '../components/journal/TradesEmptyState'
import { applyAutoTag } from '../lib/autoTag'
import { marketOf } from '../lib/autoTag'
import type { Trade } from '../data/trades'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

type DeleteTarget = { kind: 'single'; trade: Trade } | { kind: 'bulk' } | null
type DisplayMode = 'currency' | 'percent'

/**
 * Trade Logs (Phase 4 — rebuilt to follow FreeTradeJournal's Trade Log).
 *
 * Layout mirrors the reference: a header band carrying the title plus the
 * Log Trade / currency-percentage / Export / Auto-tag controls, a statistics
 * row, then an "All Trades" card with search, the filter row, the table and
 * pagination.
 *
 * Filtering, sorting, pagination, selection and CSV export all still come from
 * the shared `useJournal` hook — only the presentation is new.
 */
const TradeLogs: React.FC = () => {
  const navigate = useNavigate()
  const toast = useToast()
  const journal = useJournal()
  const { deleteTrade, updateTrade } = useApp()
  const openLogTrade = useTradeStore(s => s.openLogTrade)

  const [display, setDisplay] = useState<DisplayMode>('currency')
  const [marketFilter, setMarketFilter] = useState('all')
  const [outcomeFilter, setOutcomeFilter] = useState('all')
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null)

  const allTrades = journal.trades

  /**
   * The hook owns filtering; market/outcome are applied on top of its output so
   * that existing search, sort, pagination and export behaviour is untouched.
   */
  const filteredTrades = useMemo(() => {
    return journal.filteredTrades.filter(t => {
      if (marketFilter !== 'all' && marketOf(t.symbol) !== marketFilter) return false
      if (outcomeFilter === 'win' && !(t.status === 'closed' && t.pnl > 0)) return false
      if (outcomeFilter === 'loss' && !(t.status === 'closed' && t.pnl < 0)) return false
      if (outcomeFilter === 'open' && t.status !== 'open') return false
      if (outcomeFilter === 'scratch' && !(t.status === 'closed' && t.pnl === 0)) return false
      return true
    })
  }, [journal.filteredTrades, marketFilter, outcomeFilter])

  const totalFiltered = filteredTrades.length
  const totalPages = Math.max(1, Math.ceil(totalFiltered / journal.pageSize))
  const safePage = Math.min(journal.page, totalPages)
  const startIndex = (safePage - 1) * journal.pageSize
  const pageTrades = filteredTrades.slice(startIndex, startIndex + journal.pageSize)

  const activeFilterCount =
    journal.activeFilterCount +
    (marketFilter !== 'all' ? 1 : 0) +
    (outcomeFilter !== 'all' ? 1 : 0)

  const netPnl = filteredTrades.reduce((s, t) => s + t.pnl, 0)
  /** Percentage view of the net result: net P&L over total absolute P&L. */
  const grossAbs = filteredTrades.reduce((s, t) => s + Math.abs(t.pnl), 0)
  const netPercent = grossAbs > 0 ? (netPnl / grossAbs) * 100 : 0
  const hasAnyTrades = allTrades.length > 0

  const rangeLabel = useMemo(() => {
    if (allTrades.length === 0) return 'No trades yet'
    const dates = allTrades.map(t => t.date).sort()
    const from = dates[0]
    const to = dates[dates.length - 1]
    return `Your trades from ${from} – ${to}`
  }, [allTrades])

  const clearAllFilters = () => {
    journal.clearFilters()
    setMarketFilter('all')
    setOutcomeFilter('all')
  }

  const handleDelete = () => {
    if (!deleteTarget) return
    if (deleteTarget.kind === 'single') {
      deleteTrade(deleteTarget.trade.id)
    } else {
      journal.selectedIds.forEach(id => deleteTrade(id))
      journal.clearSelection()
    }
    setDeleteTarget(null)
  }

  const runAutoTag = () => {
    // Deterministic tagging over what is currently visible.
    const result = applyAutoTag(filteredTrades, updateTrade)
    if (result.updated === 0) {
      toast.addToast({
        title: 'Everything is already tagged',
        description: `No missing tags across ${filteredTrades.length} ${filteredTrades.length === 1 ? 'trade' : 'trades'}.`,
        variant: 'info',
      })
      return
    }
    toast.addToast({
      title: `Tagged ${result.updated} ${result.updated === 1 ? 'trade' : 'trades'}`,
      description: result.added.slice(0, 6).map(t => `#${t}`).join(' '),
      variant: 'success',
    })
  }

  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
    const set = new Set([1, totalPages, safePage, safePage - 1, safePage + 1])
    return Array.from({ length: totalPages }, (_, i) => i + 1).filter(n => set.has(n))
  }, [totalPages, safePage])

  return (
    <div>
      {/* ── §1 Header band: title + Log Trade / $% / Export / Auto-tag ── */}
      <div className="border-b border-line bg-panel/80">
        <div className="py-3">
          <PageHeader
            title={
              <span className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-primary-400" aria-hidden="true" />
                Trade Logs
              </span>
            }
            subtitle="Your trading history, ready to review."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {/* §5 — reuses the existing global Log Trade overlay. */}
                <Button variant="primary" size="md" className="h-9" onClick={() => openLogTrade('manual')}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Log Trade
                </Button>

                {/* §1 — Currency / Percentage switch */}
                <div className="flex items-center rounded-md border border-line bg-elevated p-0.5" role="group" aria-label="Display amounts as">
                  <button
                    type="button"
                    onClick={() => setDisplay('currency')}
                    aria-pressed={display === 'currency'}
                    className={`h-8 rounded px-2.5 text-xs font-medium transition-colors ${display === 'currency' ? 'bg-primary-600/20 text-primary-400' : 'text-gray-500 hover:text-gray-900'}`}
                  >
                    $
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisplay('percent')}
                    aria-pressed={display === 'percent'}
                    className={`h-8 rounded px-2.5 text-xs font-medium transition-colors ${display === 'percent' ? 'bg-primary-600/20 text-primary-400' : 'text-gray-500 hover:text-gray-900'}`}
                  >
                    %
                  </button>
                </div>

                {/* §6 — reuses the hook's existing, working CSV export. */}
                <Button
                  variant="default"
                  size="md"
                  className="h-9"
                  onClick={journal.exportCsv}
                  aria-label="Export to CSV"
                  title={journal.selectedIds.length > 0
                    ? `Export ${journal.selectedIds.length} selected trades to CSV`
                    : 'Export visible trades to CSV'}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Export</span>
                </Button>

                {/* §7 — deterministic tagging, no AI. */}
                <Button
                  variant="default"
                  size="md"
                  className="h-9"
                  onClick={runAutoTag}
                  aria-label="Auto-tag visible trades"
                >
                  <Tags className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Auto-tag</span>
                </Button>
              </div>
            }
          />
        </div>
      </div>

      <div className="pb-24 pt-4 sm:pb-6">
        <ShellFilterBanner filtered={totalFiltered} total={allTrades.length} />

        {/* ── Statistics row ── */}
        <div className="mt-3">
          <TradeStatsCards trades={filteredTrades} display={display} />
        </div>

        {/* ── All Trades ── */}
        <section aria-label="All Trades" className="overflow-hidden rounded-lg border border-line bg-panel">
          {/* Header: title + count, date range, and search on the right */}
          <div className="px-4 pt-3.5">
            {/* §3 — search lives inside Trade Logs, never globally. */}
            <SectionHeader
              heading={
                <span className="flex items-center gap-2">
                  All Trades
                  <span className="rounded-full border border-line bg-elevated px-2 py-0.5 text-xs font-medium text-gray-500">
                    {allTrades.length}
                  </span>
                </span>
              }
              subtext={rangeLabel}
              info={<InfoHint content="Every trade you have logged, newest first. Filters and search apply to this list only." />}
              actions={
                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" aria-hidden="true" />
                  <input
                    type="search"
                    value={journal.searchQuery}
                    onChange={e => journal.setSearchQuery(e.target.value)}
                    placeholder="Search symbol, strategy, or notes..."
                    aria-label="Search trades"
                    className="w-full rounded-md border border-line bg-elevated py-2 ps-9 pe-3 text-[13px] text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                  />
                </div>
              }
            />
          </div>

          {hasAnyTrades && (
            <TradesFilterBar
              trades={allTrades}
              statusFilter={journal.filter}
              sideFilter={journal.sideFilter}
              strategyFilter={journal.strategyFilter}
              symbolFilter={journal.symbolFilter}
              tagFilter={journal.tagFilter}
              marketFilter={marketFilter}
              outcomeFilter={outcomeFilter}
              dateFrom={journal.dateFrom}
              dateTo={journal.dateTo}
              sortField={journal.sortField}
              sortDir={journal.sortDir}
              activeFilterCount={activeFilterCount}
              onStatusChange={journal.setFilter}
              onSideChange={journal.setSideFilter}
              onStrategyChange={journal.setStrategyFilter}
              onSymbolChange={journal.setSymbolFilter}
              onTagChange={journal.setTagFilter}
              onMarketChange={setMarketFilter}
              onOutcomeChange={setOutcomeFilter}
              onDateChange={(from, to) => { journal.setDateFrom(from); journal.setDateTo(to) }}
              onSortChange={f => journal.toggleSort(f as TradeSortField)}
              onClearAll={clearAllFilters}
            />
          )}

          {/* Selection toolbar */}
          <div className="flex flex-col gap-2 border-b border-line px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            {journal.selectedIds.length > 0 ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">{journal.selectedIds.length} selected</span>
                <Button variant="default" size="sm" className="h-8" onClick={() => setDeleteTarget({ kind: 'bulk' })}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete selected
                </Button>
                <Button variant="ghost" size="sm" className="h-8" onClick={journal.clearSelection}>Clear</Button>
              </div>
            ) : (
              <p className="text-xs text-gray-500">
                {totalFiltered} of {allTrades.length} trades
                {activeFilterCount > 0 && ' match your filters'}
              </p>
            )}
            <p className={`text-xs font-medium tabular-nums ${netPnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              Net {display === 'currency'
                ? money(netPnl, true)
                : `${netPercent.toFixed(2)}%`}
            </p>
          </div>

          {/* Body */}
          {totalFiltered === 0 ? (
            hasAnyTrades ? (
              <div className="p-4">
                <EmptyState
                  title={journal.searchQuery || activeFilterCount > 0 ? 'No trades match your filters' : 'No trades to show'}
                  description={
                    journal.searchQuery || activeFilterCount > 0
                      ? 'Try a different search term, or clear the filters to see everything again.'
                      : 'Log a trade to start building your history.'
                  }
                  action={
                    journal.searchQuery || activeFilterCount > 0
                      ? { label: 'Clear all filters', onClick: clearAllFilters }
                      : { label: 'Log Trade', onClick: () => openLogTrade('manual') }
                  }
                />
              </div>
            ) : (
              <div className="p-4">
                <TradesEmptyState hasActiveFilters={false} onClearFilters={clearAllFilters} onAddTrade={() => openLogTrade('manual')} />
              </div>
            )
          ) : (
            <>
              {/* Desktop table; the wrapper contains the horizontal scroll. */}
              <div className="hidden md:block">
                <TradesTable
                  trades={pageTrades}
                  display={display}
                  sortField={journal.sortField}
                  sortDir={journal.sortDir}
                  onSort={f => journal.toggleSort(f as TradeSortField)}
                  selectedIds={journal.selectedIds}
                  onToggleRow={journal.toggleRowSelected}
                  allPageSelected={journal.allPageSelected}
                  somePageSelected={journal.somePageSelected}
                  onToggleSelectAll={journal.toggleSelectAllPage}
                  onNavigate={id => navigate(`/trade/${id}`)}
                  onDelete={trade => setDeleteTarget({ kind: 'single', trade })}
                  onDuplicate={t => navigate(`/trade/${t.id}/edit`)}
                />
              </div>

              {/* Mobile card list — the table cannot be read at 390px. */}
              <ul className="divide-y divide-line/60 md:hidden">
                {pageTrades.map(t => (
                  <li key={t.id}>
                    <div className="flex items-center gap-2 px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={journal.selectedIds.includes(t.id)}
                        onChange={() => journal.toggleRowSelected(t.id)}
                        aria-label={`Select trade ${t.symbol} ${t.date}`}
                        className="h-3.5 w-3.5 rounded border-gray-500 bg-elevated accent-primary-600"
                      />
                      <button
                        type="button"
                        onClick={() => navigate(`/trade/${t.id}`)}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                      >
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold text-gray-900">{t.symbol}</span>
                            <span className={`rounded px-1 py-0.5 text-[10px] font-medium ${t.side === 'buy' ? 'bg-green-600/15 text-green-600' : 'bg-red-600/15 text-red-600'}`}>
                              {t.side === 'buy' ? 'BUY' : 'SELL'}
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-gray-500">
                            {t.date} · {marketOf(t.symbol)} · {t.strategy || '—'}
                          </span>
                        </span>
                        <span className={`shrink-0 text-sm font-semibold tabular-nums ${t.pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {display === 'currency' ? money(t.pnl, true) : `${t.pnlPercent >= 0 ? '+' : ''}${t.pnlPercent.toFixed(2)}%`}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: 'single', trade: t })}
                        aria-label={`Delete trade ${t.symbol}`}
                        title="Delete trade"
                        className="rounded p-1 text-gray-500 hover:text-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Pagination */}
              <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-gray-500">
                <span>
                  Showing {startIndex + 1} to {Math.min(startIndex + journal.pageSize, totalFiltered)} of {totalFiltered} trades
                </span>
                {totalPages > 1 && (
                  <nav aria-label="Pagination" className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => journal.setPage(Math.max(1, safePage - 1))}
                      disabled={safePage <= 1}
                      aria-label="Previous page"
                      className="rounded-md border border-line bg-elevated p-1.5 transition-colors hover:border-gray-400 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    {pageNumbers.map((n, i) => (
                      <React.Fragment key={n}>
                        {i > 0 && pageNumbers[i - 1] !== n - 1 && <span className="px-0.5">…</span>}
                        <button
                          type="button"
                          onClick={() => journal.setPage(n)}
                          aria-current={n === safePage ? 'page' : undefined}
                          className={`min-w-7 rounded-md px-1.5 py-1 tabular-nums transition-colors ${n === safePage ? 'bg-primary-600 text-white' : 'border border-line bg-elevated hover:border-gray-400'}`}
                        >
                          {n}
                        </button>
                      </React.Fragment>
                    ))}
                    <button
                      type="button"
                      onClick={() => journal.setPage(Math.min(totalPages, safePage + 1))}
                      disabled={safePage >= totalPages}
                      aria-label="Next page"
                      className="rounded-md border border-line bg-elevated p-1.5 transition-colors hover:border-gray-400 disabled:opacity-40"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </nav>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      <Modal
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title={deleteTarget?.kind === 'bulk' ? 'Delete selected trades?' : 'Delete this trade?'}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={handleDelete}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-gray-500">
          {deleteTarget?.kind === 'bulk'
            ? `${journal.selectedIds.length} trades will be permanently removed. This cannot be undone.`
            : `${deleteTarget?.kind === 'single' ? deleteTarget.trade.symbol : ''} will be permanently removed. This cannot be undone.`}
        </p>
      </Modal>
    </div>
  )
}

export default TradeLogs