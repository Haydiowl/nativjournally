import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Search, Pencil, Trash2, Check, Briefcase } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useToast } from '../components/ui/Toast'
import { applyShellFilters, tradePortfolio, countShellFilters } from '../store/shellFilters'
import { DEFAULT_PORTFOLIO_ID, type PortfolioAccount } from '../store/useTradeStore'
import type { CurrencyCode } from '../lib/positionCalculator/types'
import { formatAccountMoney } from '../lib/currency'
import { formatMoney } from '../lib/positionCalculator/format'
import ShellFilterBanner from '../components/shell/ShellFilterBanner'
import PageHeader from '../components/PageHeader'
import Button from '../components/ui/Button'
import Modal from '../components/ui/Modal'
import EmptyState from '../components/ui/EmptyState'
import PortfolioFormModal from '../components/portfolio/PortfolioFormModal'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

const Portfolio: React.FC = () => {
  const navigate = useNavigate()
  const {
    trades,
    shellFilters,
    setShellFilters,
    settings,
    portfolios,
    addPortfolio,
    renamePortfolio,
    deletePortfolio,
    addNotification,
  } = useApp()
  const toast = useToast()

  const [search, setSearch] = useState('')
  const [formAccount, setFormAccount] = useState<PortfolioAccount | null | undefined>(undefined)
  const [deleteTarget, setDeleteTarget] = useState<PortfolioAccount | null>(null)

  const visibleTrades = useMemo(() => applyShellFilters(trades, shellFilters), [trades, shellFilters])
  // Account cards ignore the portfolio facet so every account stays comparable.
  const unscopedTrades = useMemo(
    () => applyShellFilters(trades, { ...shellFilters, portfolio: 'all' }),
    [trades, shellFilters]
  )

  const cards = useMemo(
    () =>
      portfolios.map(account => {
        const list = unscopedTrades.filter(t => tradePortfolio(t) === account.name)
        const pnl = list.reduce((s, t) => s + t.pnl, 0)
        const wins = list.filter(t => t.pnl > 0).length
        // Display denomination for this account (USD when never set — the
        // denomination every stored amount already uses). Trade P&L legs are
        // USD and convert for display only; the balance is already denominated
        // in the account currency and renders as stored. Nothing is written back.
        const ccy: CurrencyCode = account.currency ?? 'USD'
        return {
          account,
          count: list.length,
          pnl,
          open: list.filter(t => t.status === 'open').length,
          winRate: list.length > 0 ? (wins / list.length) * 100 : 0,
          selected: shellFilters.portfolio === account.name,
          ccy,
          pnlDisplay: formatAccountMoney(pnl, ccy, {}, true),
          balanceText: formatMoney(account.startingBalance, ccy),
        }
      }),
    [portfolios, unscopedTrades, shellFilters.portfolio]
  )

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? cards.filter(c => c.account.name.toLowerCase().includes(q)) : cards
  }, [cards, search])

  const totalPnl = visibleTrades.reduce((s, t) => s + t.pnl, 0)
  const openCount = visibleTrades.filter(t => t.status === 'open').length

  const notify = (title: string, description: string, type: 'success' | 'warning') => {
    if (settings.notifyTrades) {
      addNotification({ title, description, type, read: false, timestamp: new Date().toISOString() })
    }
    toast.addToast({ title, description, variant: type === 'success' ? 'success' : 'warning' })
  }

  const handleFormSubmit = (name: string, color: string, startingBalance: number, currency: CurrencyCode): string | null => {
    if (formAccount) {
      const ok = renamePortfolio(formAccount.id, name, color, startingBalance, currency)
      if (!ok) return 'Could not save — check the name and try again'
      notify('Portfolio updated', `${name} saved`, 'success')
      return null
    }
    const created = addPortfolio(name, color, startingBalance, currency)
    if (!created) return 'A portfolio with this name already exists'
    notify('Portfolio created', `${name} is ready to use`, 'success')
    return null
  }

  const handleDeleteConfirm = () => {
    if (!deleteTarget) return
    const moved = deletePortfolio(deleteTarget.id)
    notify(
      'Portfolio deleted',
      moved > 0
        ? `${deleteTarget.name} removed — ${moved} trade${moved === 1 ? '' : 's'} moved to Default Portfolio`
        : `${deleteTarget.name} removed`,
      'warning'
    )
    setDeleteTarget(null)
  }

  const deleteCount = deleteTarget
    ? trades.filter(t => tradePortfolio(t) === deleteTarget.name).length
    : 0

  return (
    <div>
      <PageHeader
        title="Portfolio"
        subtitle="Accounts and performance by portfolio"
        actions={
          <>
            <div className="relative w-52">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search portfolios..."
                aria-label="Search portfolios"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full rounded-md border border-line bg-elevated py-2 pl-10 pr-4 text-sm text-gray-900 placeholder-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setFormAccount(null)}
            >
              New Portfolio
            </Button>
          </>
        }
      />

      <ShellFilterBanner filtered={visibleTrades.length} total={trades.length} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: 'Portfolios', value: String(portfolios.length) },
            { label: 'Total P&L', value: money(totalPnl, true), tone: totalPnl >= 0 ? 'green' : 'red' },
            { label: 'Total Trades', value: String(visibleTrades.length) },
            { label: 'Open Positions', value: String(openCount) },
          ].map(stat => (
            <div key={stat.label} className="min-w-0 rounded-xl border border-gray-200 bg-panel p-4 sm:p-5">
              <p className="truncate text-xs text-gray-500 sm:text-sm" title={stat.label}>{stat.label}</p>
              <p
                title={stat.value}
                className={[
                  'mt-1 truncate text-xl font-bold tabular-nums sm:text-2xl',
                (stat as { tone?: string }).tone === 'green'
                  ? 'text-green-600'
                  : (stat as { tone?: string }).tone === 'red'
                    ? 'text-red-600'
                    : 'text-gray-900',
              ].join(' ')}
            >
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {filteredCards.length > 0 ? (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredCards.map(card => (
            <article
              key={card.account.id}
              aria-label={`Portfolio ${card.account.name}`}
              className={[
                // min-w-0: the card is a grid item — without it, an
                // unbreakable value (long balance/P&L) forces the whole
                // column wider than the grid track.
                'flex min-w-0 flex-col rounded-xl border bg-panel p-5 transition-colors',
                card.selected ? 'border-primary-600/60 ring-1 ring-primary-600/40' : 'border-gray-200',
              ].join(' ')}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: card.account.color }}
                    aria-hidden="true"
                  />
                  <h2 title={card.account.name} className="truncate text-base font-semibold text-gray-900">{card.account.name}</h2>
                </div>
                {card.selected && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary-600/40 px-2 py-0.5 text-xs font-medium text-primary-400">
                    <Check className="h-3 w-3" /> Selected
                  </span>
                )}
              </div>

              {/* Stats stay 2-wide until xl: four columns inside a narrow
                  card force every value to overflow its column. Each cell is
                  min-w-0 and each value truncates with its full text in the
                  title tooltip, so nothing can escape the card. */}
              <dl className="mt-4 grid grid-cols-2 gap-2 text-sm xl:grid-cols-4">
                <div className="min-w-0">
                  <dt className="truncate text-xs text-gray-500">Trades</dt>
                  <dd className="mt-0.5 truncate font-semibold tabular-nums text-gray-900">{card.count}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="truncate text-xs text-gray-500">Net P&L</dt>
                  <dd title={card.pnlDisplay.converted ? `${card.pnlDisplay.rateLabel} (was ${money(card.pnl, true)})` : card.pnlDisplay.text} className={`mt-0.5 truncate font-semibold tabular-nums ${card.pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {card.pnlDisplay.text}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="truncate text-xs text-gray-500">Win Rate</dt>
                  <dd className="mt-0.5 truncate font-semibold tabular-nums text-gray-900">{card.winRate.toFixed(1)}%</dd>
                </div>
                <div className="min-w-0">
                  <dt className="truncate text-xs text-gray-500">Balance</dt>
                  <dd title={card.balanceText} className="mt-0.5 truncate font-semibold tabular-nums text-gray-900">
                    {card.balanceText}
                  </dd>
                </div>
              </dl>
              {card.ccy !== 'USD' && (
                <p className="mt-2 text-[11px] text-gray-500">
                  {card.pnlDisplay.converted
                    ? 'Converted at a static reference rate — not live.'
                    : 'No conversion rate available — showing USD.'}
                </p>
              )}
              {card.open > 0 && (
                <p className="mt-2 text-xs text-gray-500">
                  {card.open} open position{card.open === 1 ? '' : 's'}
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4">
                {card.selected ? (
                  <Button variant="default" size="xs" onClick={() => setShellFilters({ portfolio: 'all' })}>
                    Show all
                  </Button>
                ) : (
                  <Button variant="default" size="xs" onClick={() => setShellFilters({ portfolio: card.account.name })}>
                    Select
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setShellFilters({ portfolio: card.account.name })
                    navigate('/journal')
                  }}
                >
                  View trades
                </Button>
                <div className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFormAccount(card.account)}
                    aria-label={`Edit ${card.account.name}`}
                    title={`Edit ${card.account.name}`}
                    className="rounded-md p-2 text-gray-500 transition-colors hover:bg-elevated hover:text-primary-400"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  {card.account.id !== DEFAULT_PORTFOLIO_ID && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(card.account)}
                      aria-label={`Delete ${card.account.name}`}
                      title={`Delete ${card.account.name}`}
                      className="rounded-md p-2 text-gray-500 transition-colors hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-6 rounded-xl border border-gray-200 bg-panel">
          <EmptyState
            icon={<Briefcase className="h-8 w-8" />}
            title="No portfolios found"
            description={`No portfolio matches "${search}".`}
            action={{ label: 'Clear search', onClick: () => setSearch('') }}
          />
        </div>
      )}

      <PortfolioFormModal
        isOpen={formAccount !== undefined}
        onClose={() => setFormAccount(undefined)}
        account={formAccount ?? null}
        existingNames={portfolios.map(p => p.name)}
        onSubmit={handleFormSubmit}
      />

      <Modal
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Delete portfolio?"
        description={
          deleteCount > 0
            ? `${deleteTarget?.name} will be removed. ${deleteCount} trade${deleteCount === 1 ? '' : 's'} in it will be moved to Default Portfolio. This action cannot be undone.`
            : `${deleteTarget?.name} will be permanently removed. This action cannot be undone.`
        }
        size="sm"
        footer={
          <>
            <Button variant="default" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" leftIcon={<Trash2 className="h-4 w-4" />} onClick={handleDeleteConfirm}>
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          {countShellFilters(shellFilters, settings.defaultPortfolio) > 0
            ? 'The portfolio filter will reset to Default Portfolio if it selected this account.'
            : 'Analytics, calendar entries and journal numbers will update immediately.'}
        </p>
      </Modal>
    </div>
  )
}

export default Portfolio
