import React, { useState, useMemo, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Search, Loader2, CheckCircle2, AlertTriangle, Check } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useToast } from '../ui/Toast'
import DarkSelect from '../ui/DarkSelect'
import PageHeader from '../PageHeader'
import Button from '../ui/Button'
import Input from '../ui/Input'
import EmptyState from '../ui/EmptyState'
import {
  BROKER_LIBRARY,
  getBrokerAdapter,
  isDuplicateTrade,
  toCentralTrade,
  type BrokerInfo,
  type BrokerAccount,
  type BrokerTrade,
} from '../../lib/brokers'
import BrokerLogo from './BrokerLogo'
import { defaultLogPortfolio, resolvePortfolioAccount } from '../../store/shellFilters'
import { formatPriceUsd } from '../../lib/formatPrice'
import { computeTradePnl } from '../../lib/pnl'

type Step = 'brokers' | 'connecting' | 'accounts' | 'range' | 'fetching' | 'review' | 'importing' | 'success' | 'error'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

const BrokerSyncFlow: React.FC<{ embedded?: boolean; onExit?: () => void }> = ({ embedded, onExit }) => {
  const navigate = useNavigate()
  const toast = useToast()
  const { trades, portfolios, addTrade, shellFilters, settings } = useApp()
  const timers = useRef<number[]>([])

  const [step, setStep] = useState<Step>('brokers')
  const [query, setQuery] = useState('')
  const [broker, setBroker] = useState<BrokerInfo | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [accounts, setAccounts] = useState<BrokerAccount[]>([])
  const [accountId, setAccountId] = useState('')
  const [error, setError] = useState('')
  const [from, setFrom] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return d.toISOString().slice(0, 10)
  })
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10))
  const [found, setFound] = useState<BrokerTrade[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  // Phase 3 — initialize from the active shell context, not a hardcoded name.
  const [portfolio, setPortfolio] = useState(() =>
    defaultLogPortfolio(portfolios, shellFilters.portfolio, settings.defaultPortfolio)
  )
  const [imported, setImported] = useState(0)
  const [skipped, setSkipped] = useState(0)
  const [failedStage, setFailedStage] = useState<'connect' | 'fetch'>('connect')

  useEffect(() => () => {
    timers.current.forEach(t => window.clearTimeout(t))
  }, [])

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }

  const filteredBrokers = useMemo(() => {
    const q = query.trim().toLowerCase()
    return BROKER_LIBRARY.filter(
      b =>
        !q ||
        b.name.toLowerCase().includes(q) ||
        b.markets.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q),
    )
  }, [query])

  const selectedBroker = useMemo(
    () => BROKER_LIBRARY.find(b => b.id === selectedId) ?? null,
    [selectedId],
  )

  const duplicates = useMemo(() => {
    const set = new Set<string>()
    for (const t of found) {
      if (isDuplicateTrade(t, trades)) set.add(t.externalId)
    }
    return set
  }, [found, trades])

  const startConnect = (b: BrokerInfo) => {
    setBroker(b)
    setError('')
    setStep('connecting')
    later(async () => {
      try {
        const accs = await getBrokerAdapter(b).connect()
        setAccounts(accs)
        setAccountId(accs[0]?.id ?? '')
        setStep('accounts')
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Connection failed.')
        setFailedStage('connect')
        setStep('error')
      }
    }, 350)
  }

  /**
   * Demo brokers run the simulated flow. Real platforms have no integration
   * here, so selecting one only marks the card and surfaces the honest
   * not-connected state — a connection is never faked.
   */
  const selectBroker = (b: BrokerInfo) => {
    if (b.connection === 'simulated') {
      setSelectedId('')
      startConnect(b)
    } else {
      setSelectedId(b.id)
    }
  }

  const handleFetch = async () => {
    if (!broker) return
    if (!from || !to || to < from) {
      setError('End date must be on or after the start date.')
      return
    }
    setError('')
    setStep('fetching')
    try {
      const list = await getBrokerAdapter(broker).fetchTrades(accountId, from, to)
      setFound(list)
      setSelected(new Set(list.filter(t => !isDuplicateTrade(t, trades)).map(t => t.externalId)))
      setStep('review')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sync failed.')
      setFailedStage('fetch')
      setStep('error')
    }
  }

  const toggleOne = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    setSelected(prev => {
      if (prev.size === found.length && found.length > 0) return new Set<string>()
      return new Set(found.map(t => t.externalId))
    })
  }

  const handleImport = () => {
    if (!broker) return
    // The form selection must resolve against the live registry — a portfolio
    // deleted while the flow was open must never silently become another one.
    const account = resolvePortfolioAccount(portfolios, portfolio)
    if (!account) {
      toast.addToast({
        title: 'Import blocked',
        description: 'The selected portfolio no longer exists. Pick another portfolio and try again.',
        variant: 'error',
      })
      return
    }
    setStep('importing')
    later(() => {
      let done = 0
      let skip = 0
      for (const t of found) {
        if (!selected.has(t.externalId) || isDuplicateTrade(t, trades)) {
          if (selected.has(t.externalId)) skip += 1
          continue
        }
        addTrade(toCentralTrade(t, broker.name, account.name, account.id))
        done += 1
      }
      // Duplicates that were auto-unchecked still count as skipped on review.
      skip += found.filter(t => duplicates.has(t.externalId)).length
      setImported(done)
      setSkipped(skip)
      toast.addToast({
        title: done > 0 ? `Imported ${done} trade${done === 1 ? '' : 's'}` : 'Nothing imported',
        description: done > 0 ? `From ${broker.name} into ${portfolio}` : 'All selected trades were duplicates',
        variant: done > 0 ? 'success' : 'info',
      })
      setStep('success')
    }, 900)
  }

  const reset = () => {
    setStep('brokers')
    setQuery('')
    setBroker(null)
    setSelectedId('')
    setAccounts([])
    setFound([])
    setSelected(new Set())
    setError('')
    setImported(0)
    setSkipped(0)
  }

  const cancelToMethods = () => {
    if (onExit) onExit()
    else navigate('/log-trade')
  }

  return (
    <div>
      {!embedded && (
        <>
          <button
            type="button"
            onClick={cancelToMethods}
            className="mb-4 flex items-center gap-2 text-sm text-gray-600 transition-colors hover:text-gray-900"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Log Trade
          </button>
          <PageHeader
            title="Sync Trades from Broker"
            subtitle="Simulated broker · demo data — no real connection is made"
          />
        </>
      )}

      {step === 'brokers' && (
        <div className="max-w-4xl">
          <div className="relative mb-6">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search brokers..."
              aria-label="Search brokers"
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="w-full rounded-md border border-line bg-elevated py-2.5 pl-10 pr-4 text-sm text-gray-900 placeholder-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
          {/* §5 — logo on TOP, sized down so it always fits its card. */}
          {filteredBrokers.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-3">
              {filteredBrokers.map(b => {
                const isSelected = selectedId === b.id
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => selectBroker(b)}
                    aria-pressed={isSelected}
                    className={[
                      'relative flex w-full flex-col items-center gap-2 rounded-lg border bg-panel p-3 text-center transition-shadow duration-200 hover:shadow-lg sm:p-4',
                      isSelected
                        ? 'border-primary-600/60 bg-primary-600/10'
                        : 'border-gray-200 hover:border-primary-600/40',
                    ].join(' ')}
                  >
                    <BrokerLogo name={b.name} logo={b.logo} className="h-9 w-9 shrink-0" />
                    <span className="min-w-0 w-full">
                      <span className="block truncate text-[13px] font-semibold leading-tight text-gray-900">
                        {b.name}
                      </span>
                      <span className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
                        {b.connection === 'simulated' ? (
                          <span className="flex items-center gap-1 rounded-full bg-primary-600/15 px-2 py-0.5 text-[11px] font-medium text-primary-400">
                            <Check className="h-3 w-3" aria-hidden="true" /> Demo
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-gray-500">
                            Not connected
                          </span>
                        )}
                        {b.offline && (
                          <span className="flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-medium text-red-500">
                            Offline
                          </span>
                        )}
                      </span>
                    </span>
                    {isSelected && (
                      <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-primary-600 text-white">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-gray-200 bg-panel">
              <EmptyState
                title="No brokers found"
                description={`No brokers found matching "${query}".`}
                action={{ label: 'Clear search', onClick: () => setQuery('') }}
              />
            </div>
          )}
          {selectedBroker && selectedBroker.connection === 'unavailable' && (
            <div className="mt-6 rounded-xl border border-gray-200 bg-panel p-6">
              <div className="flex items-center gap-4">
                <BrokerLogo name={selectedBroker.name} logo={selectedBroker.logo} className="h-14 w-14" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-base font-semibold text-gray-900">
                    {selectedBroker.name}
                    <span className="rounded-full border border-line px-2 py-0.5 text-xs font-medium text-gray-500">
                      Not connected
                    </span>
                  </p>
                  <p className="mt-0.5 text-sm text-gray-500">{selectedBroker.markets}</p>
                </div>
              </div>
              <p className="mt-3 text-sm text-gray-500">
                The {selectedBroker.name} sync integration isn&apos;t implemented yet — no real connection can be
                made. Demo brokers run the full sync flow with simulated data.
              </p>
              <div className="mt-4 flex gap-3">
                <Button variant="default" size="sm" onClick={() => setSelectedId('')}>
                  Back to brokers
                </Button>
                <Button variant="primary" size="sm" disabled>
                  Connect
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {step === 'connecting' && (
        <div className="flex max-w-2xl flex-col items-center rounded-xl border border-gray-200 bg-panel px-6 py-16 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary-500" />
          <p className="mt-4 text-base font-semibold text-gray-900">Connecting to {broker?.name}…</p>
          <p className="mt-1 text-sm text-gray-500">Simulated handshake — nothing leaves your device.</p>
          <Button variant="default" size="sm" onClick={cancelToMethods} className="mt-6">
            Cancel
          </Button>
        </div>
      )}

      {step === 'error' && (
        <div className="max-w-2xl rounded-xl border border-red-500/40 bg-panel p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-red-500" />
          <p className="mt-3 text-base font-semibold text-gray-900">Something went wrong</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-gray-500">{error}</p>
          <div className="mt-5 flex justify-center gap-3">
            <Button variant="default" size="sm" onClick={() => setStep('brokers')}>
              Choose broker
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                if (!broker) {
                  setStep('brokers')
                } else if (failedStage === 'connect') {
                  startConnect(broker)
                } else {
                  setStep('range')
                }
              }}
            >
              Retry
            </Button>
          </div>
        </div>
      )}

      {step === 'accounts' && (
        <div className="max-w-2xl rounded-xl border border-gray-200 bg-panel p-6">
          <h2 className="text-lg font-semibold text-gray-900">Select account</h2>
          <p className="mt-0.5 text-sm text-gray-500">Connected to {broker?.name} (simulated).</p>
          <div className="mt-4 space-y-2" role="radiogroup" aria-label="Broker accounts">
            {accounts.map(a => (
              <label
                key={a.id}
                className={[
                  'flex cursor-pointer items-center gap-3 rounded-md border px-4 py-3 transition-colors',
                  accountId === a.id ? 'border-primary-600/60 bg-primary-600/10' : 'border-line bg-elevated',
                ].join(' ')}
              >
                <input
                  type="radio"
                  name="broker-account"
                  checked={accountId === a.id}
                  onChange={() => setAccountId(a.id)}
                  className="h-4 w-4 text-primary-600 focus:ring-primary-500"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-gray-900">{a.name}</span>
                  <span className="block text-xs text-gray-500">Balance ${a.balance.toFixed(2)}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="mt-5 flex justify-between">
            <Button variant="default" size="sm" onClick={() => setStep('brokers')}>
              Back
            </Button>
            <Button variant="primary" size="sm" onClick={() => setStep('range')} disabled={!accountId}>
              Continue
            </Button>
          </div>
        </div>
      )}

      {step === 'range' && (
        <div className="max-w-2xl rounded-xl border border-gray-200 bg-panel p-6">
          <h2 className="text-lg font-semibold text-gray-900">Date range</h2>
          <p className="mt-0.5 text-sm text-gray-500">Fetch trades for this period.</p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="sync-from" className="mb-1.5 block text-sm font-medium text-gray-700">
                Start Date
              </label>
              <input
                id="sync-from"
                type="date"
                value={from}
                onChange={e => setFrom(e.target.value)}
                className="w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>
            <div>
              <label htmlFor="sync-to" className="mb-1.5 block text-sm font-medium text-gray-700">
                End Date
              </label>
              <input
                id="sync-to"
                type="date"
                value={to}
                onChange={e => setTo(e.target.value)}
                className="w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>
          </div>
          {error && <p className="mt-2 text-sm text-red-500">{error}</p>}
          <div className="mt-5 flex justify-between">
            <Button variant="default" size="sm" onClick={() => setStep('accounts')}>
              Back
            </Button>
            <Button variant="primary" size="sm" onClick={handleFetch}>
              Fetch Trades
            </Button>
          </div>
        </div>
      )}

      {step === 'fetching' && (
        <div className="flex max-w-2xl flex-col items-center rounded-xl border border-gray-200 bg-panel px-6 py-16 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary-500" />
          <p className="mt-4 text-base font-semibold text-gray-900">Fetching trades…</p>
          <p className="mt-1 text-sm text-gray-500">
            {from} → {to}
          </p>
          <Button variant="default" size="sm" onClick={cancelToMethods} className="mt-6">
            Cancel
          </Button>
        </div>
      )}

      {step === 'review' && (
        <div className="max-w-3xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-gray-400">
              <span className="font-semibold text-gray-900">{selected.size}</span> of {found.length} selected
              {duplicates.size > 0 && (
                <span className="ml-2 text-xs text-yellow-500">
                  {duplicates.size} possible duplicate{duplicates.size === 1 ? '' : 's'} skipped
                </span>
              )}
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="import-portfolio" className="text-xs text-gray-500">
                Portfolio
              </label>
              <DarkSelect
                id="import-portfolio"
                aria-label="Portfolio"
                value={portfolio}
                onChange={setPortfolio}
                options={portfolios.map(p => ({ value: p.name, label: p.name }))}
              />
            </div>
          </div>
          {found.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-panel">
              <EmptyState
                title="No trades found"
                description="Nothing in this account and date range. Adjust the range and retry."
                action={{ label: 'Adjust range', onClick: () => setStep('range') }}
              />
            </div>
          ) : (
            <>
              <label className="mb-2 flex cursor-pointer items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={found.length > 0 && selected.size === found.length}
                  onChange={toggleAll}
                  aria-label="Select all found trades"
                  className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                />
                Select all
              </label>
              <ul className="space-y-3">
                {found.map(t => {
                  const dup = duplicates.has(t.externalId)
                  const checked = selected.has(t.externalId)
                  const computed = computeTradePnl({
                    symbol: t.symbol, side: t.side, quantity: t.quantity,
                    entryPrice: t.entryPrice, exitPrice: t.exitPrice,
                    status: t.exitPrice > 0 ? 'closed' : 'open', fee: t.fee,
                  })
                  const pnl = computed.supported && computed.netPnl != null ? computed.netPnl : 0
                  return (
                    <li
                      key={t.externalId}
                      className={[
                        'rounded-xl border bg-panel p-4',
                        dup ? 'border-yellow-600/40 opacity-70' : checked ? 'border-primary-600/60' : 'border-gray-200',
                      ].join(' ')}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={dup}
                          onChange={() => toggleOne(t.externalId)}
                          aria-label={`Select ${t.symbol} on ${t.date}`}
                          className="mt-1 h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500 disabled:opacity-40"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-900">
                            {t.symbol}
                            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${t.side === 'buy' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                              {t.side === 'buy' ? 'Buy' : 'Sell'}
                            </span>
                            {dup && (
                              <span className="rounded-full bg-yellow-500/15 px-1.5 py-0.5 text-[10px] font-medium text-yellow-600">
                                Possible duplicate
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 text-xs text-gray-500">
                            {t.date} {t.time} · {t.quantity} @ ${formatPriceUsd(t.entryPrice)} → ${formatPriceUsd(t.exitPrice)}
                          </p>
                          <p className={`mt-1 text-sm font-semibold ${pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
                          </p>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
              <div className="mt-4 flex justify-between">
                <Button variant="default" size="sm" onClick={() => setStep('range')}>
                  Back
                </Button>
                <Button variant="primary" size="sm" onClick={handleImport} disabled={selected.size === 0}>
                  Import {selected.size} Trade{selected.size === 1 ? '' : 's'}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {step === 'importing' && (
        <div className="flex max-w-2xl flex-col items-center rounded-xl border border-gray-200 bg-panel px-6 py-16 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary-500" />
          <p className="mt-4 text-base font-semibold text-gray-900">Importing {selected.size} trades…</p>
        </div>
      )}

      {step === 'success' && (
        <div className="max-w-2xl rounded-xl border border-gray-200 bg-panel p-6 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-green-500" />
          <p className="mt-3 text-lg font-semibold text-gray-900">Import complete</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-gray-500">
            Imported {imported} trade{imported === 1 ? '' : 's'} into {portfolio}
            {skipped > 0 && ` · ${skipped} duplicate${skipped === 1 ? '' : 's'} skipped`}.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Button variant="default" size="sm" onClick={reset}>
              Sync more
            </Button>
            <Button variant="primary" size="sm" onClick={() => navigate('/journal')}>
              View in Journal
            </Button>
          </div>
          {imported > 0 && (
            <p className="mt-3 flex items-center justify-center gap-1 text-xs text-gray-500">
              <Check className="h-3.5 w-3.5 text-green-500" /> Saved to your journal and synced everywhere
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default BrokerSyncFlow
