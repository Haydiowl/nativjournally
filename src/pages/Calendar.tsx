import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { applyShellFilters } from '../store/shellFilters'
import ShellFilterBanner from '../components/shell/ShellFilterBanner'
import Select from '../components/ui/Select'
import Button from '../components/ui/Button'
import {
  format,
  addDays,
  addMonths,
  addYears,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  isSameMonth,
  isSameDay,
  parseISO,
} from 'date-fns'
import { formatPrice } from '../lib/formatPrice'

const WEEKDAYS_MON = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const WEEKDAYS_SUN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

type CalendarView = 'monthly' | 'yearly'

const isoDay = (d: Date): string => format(d, 'yyyy-MM-dd')

const CalendarPage: React.FC = () => {
  const navigate = useNavigate()
  const { trades, shellFilters, settings } = useApp()
  const [currentDate, setCurrentDate] = useState(() => new Date())
  const [selectedDay, setSelectedDay] = useState<string>(() => isoDay(new Date()))
  const [view, setView] = useState<CalendarView>('monthly')

  const weekStartsOn = settings.weekStartsOn
  const weekdays = weekStartsOn === 1 ? WEEKDAYS_MON : WEEKDAYS_SUN

  const visibleTrades = useMemo(() => applyShellFilters(trades, shellFilters), [trades, shellFilters])

  const tradesByDay = useMemo(() => {
    const map = new Map<string, typeof visibleTrades>()
    for (const t of visibleTrades) {
      const list = map.get(t.date) ?? []
      list.push(t)
      map.set(t.date, list)
    }
    return map
  }, [visibleTrades])

  const yearOptions = useMemo(() => {
    const years = new Set<number>([new Date().getFullYear()])
    for (const t of trades) {
      const y = new Date(`${t.date}T12:00:00`).getFullYear()
      if (Number.isFinite(y)) years.add(y)
    }
    return Array.from(years)
      .sort((a, b) => a - b)
      .map(y => ({ value: String(y), label: String(y) }))
  }, [trades])

  const monthCells = useMemo(() => {
    const start = startOfWeek(startOfMonth(currentDate), { weekStartsOn })
    const end = endOfWeek(endOfMonth(currentDate), { weekStartsOn })
    const days: Date[] = []
    for (let d = start; d <= end; d = addDays(d, 1)) days.push(d)
    return days
  }, [currentDate, weekStartsOn])

  const selectedTrades = tradesByDay.get(selectedDay) ?? []
  const selectedDate = parseISO(selectedDay)
  const weekStart = startOfWeek(selectedDate, { weekStartsOn })
  const weekEnd = endOfWeek(selectedDate, { weekStartsOn })
  const weekTrades = visibleTrades.filter(t => {
    const d = parseISO(t.date)
    return d >= weekStart && d <= weekEnd
  })
  const weekPnl = weekTrades.reduce((s, t) => s + t.pnl, 0)
  const weekWins = weekTrades.filter(t => t.pnl > 0).length
  const selectedPnl = selectedTrades.reduce((s, t) => s + t.pnl, 0)

  const yearMonths = useMemo(
    () =>
      MONTHS.map((name, i) => {
        const monthTrades = visibleTrades.filter(t => {
          const d = new Date(`${t.date}T12:00:00`)
          return d.getFullYear() === currentDate.getFullYear() && d.getMonth() === i
        })
        return {
          name,
          index: i,
          count: monthTrades.length,
          pnl: monthTrades.reduce((s, t) => s + t.pnl, 0),
        }
      }),
    [visibleTrades, currentDate]
  )

  const goMonth = (monthIndex: number) => {
    setCurrentDate(new Date(currentDate.getFullYear(), monthIndex, 1))
    setView('monthly')
  }

  const todayIso = isoDay(new Date())

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Calendar</h1>
        <p className="text-sm text-gray-500">Track your trading activity</p>
      </div>

      <ShellFilterBanner filtered={visibleTrades.length} total={trades.length} />

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-panel">
        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <div className="w-24">
              <Select
                aria-label="Select year"
                options={yearOptions}
                value={String(currentDate.getFullYear())}
                onChange={e =>
                  setCurrentDate(new Date(Number(e.target.value), currentDate.getMonth(), 1))
                }
              />
            </div>
            {view === 'monthly' && (
              <div className="w-36">
                <Select
                  aria-label="Select month"
                  options={MONTHS.map((m, i) => ({ value: String(i), label: m }))}
                  value={String(currentDate.getMonth())}
                  onChange={e =>
                    setCurrentDate(new Date(currentDate.getFullYear(), Number(e.target.value), 1))
                  }
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => setCurrentDate(d => (view === 'monthly' ? addMonths(d, -1) : addYears(d, -1)))}
              aria-label={view === 'monthly' ? 'Previous month' : 'Previous year'}
              className="rounded-md p-2 text-gray-500 transition-colors hover:bg-elevated hover:text-primary-400"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentDate(d => (view === 'monthly' ? addMonths(d, 1) : addYears(d, 1)))}
              aria-label={view === 'monthly' ? 'Next month' : 'Next year'}
              className="rounded-md p-2 text-gray-500 transition-colors hover:bg-elevated hover:text-primary-400"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="flex w-fit items-center gap-1 rounded-lg bg-elevated p-1" role="tablist" aria-label="Calendar view">
            {(['monthly', 'yearly'] as const).map(v => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={[
                  'rounded-md px-4 py-1.5 text-sm font-medium capitalize transition-colors',
                  view === v ? 'bg-primary-600/40 text-primary-400' : 'text-gray-600 hover:text-gray-900',
                ].join(' ')}
              >
                {v === 'monthly' ? 'Monthly' : 'Yearly'}
              </button>
            ))}
          </div>
        </div>

        {view === 'monthly' ? (
          <>
            <div className="grid grid-cols-7 border-b border-gray-200">
              {weekdays.map(day => (
                <div key={day} className="px-2 py-3 text-center text-xs font-medium text-gray-500">
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7" role="grid" aria-label={`${format(currentDate, 'MMMM yyyy')} calendar`}>
              {monthCells.map(day => {
                const key = isoDay(day)
                const inMonth = isSameMonth(day, currentDate)
                const dayTrades = inMonth ? tradesByDay.get(key) ?? [] : []
                const dayPnl = dayTrades.reduce((s, t) => s + t.pnl, 0)
                const isToday = key === todayIso
                const isSelected = key === selectedDay
                return (
                  <button
                    key={key}
                    type="button"
                    role="gridcell"
                    aria-label={`${format(day, 'MMMM d, yyyy')}${dayTrades.length > 0 ? `, ${dayTrades.length} trades` : ''}`}
                    aria-selected={isSelected}
                    disabled={!inMonth}
                    onClick={() => setSelectedDay(key)}
                    className={[
                      'min-h-[72px] border-r border-b border-gray-100 p-1.5 text-left align-top transition-colors sm:min-h-[110px] sm:p-2',
                      'last:border-r-0',
                      !inMonth ? 'cursor-default' : 'hover:bg-elevated',
                      isSelected ? 'bg-primary-600/10 ring-1 ring-inset ring-primary-600/60' : '',
                    ].join(' ')}
                  >
                    {inMonth ? (
                      <>
                        <span
                          className={[
                            'inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs',
                            isToday
                              ? 'bg-primary-600 font-bold text-white'
                              : isSelected
                                ? 'font-semibold text-primary-300'
                                : 'text-gray-400',
                          ].join(' ')}
                        >
                          {format(day, 'd')}
                        </span>
                        {dayTrades.length > 0 ? (
                          <div className="mt-1 space-y-1">
                            <p className={`text-xs font-semibold sm:text-sm ${dayPnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                              {dayPnl >= 0 ? '+' : ''}${dayPnl.toFixed(2)}
                            </p>
                            <div className="hidden flex-wrap gap-1 sm:flex">
                              {dayTrades.slice(0, 2).map(t => (
                                <span
                                  key={t.id}
                                  className={`rounded px-1.5 py-0.5 text-xs font-medium ${t.side === 'buy' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}
                                >
                                  {t.symbol}
                                </span>
                              ))}
                            </div>
                            {dayTrades.length > 2 && (
                              <p className="hidden text-xs text-gray-500 sm:block">+{dayTrades.length - 2} more</p>
                            )}
                            <p className="text-[10px] text-gray-500 sm:hidden">
                              {dayTrades.length} trade{dayTrades.length > 1 ? 's' : ''}
                            </p>
                          </div>
                        ) : (
                          <p className="mt-2 text-center text-sm text-gray-600" aria-hidden="true">–</p>
                        )}
                      </>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 sm:p-6 lg:grid-cols-4" role="grid" aria-label={`${currentDate.getFullYear()} year overview`}>
            {yearMonths.map(m => (
              <button
                key={m.index}
                type="button"
                role="gridcell"
                aria-label={`${m.name}, ${m.count} trades`}
                onClick={() => goMonth(m.index)}
                className="rounded-xl border border-line bg-elevated p-4 text-left transition-colors hover:border-gray-500"
              >
                <p className="text-sm font-semibold text-gray-900">{m.name}</p>
                <p className={`mt-1 text-lg font-bold ${m.pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {m.count > 0 ? `${m.pnl >= 0 ? '+' : ''}$${m.pnl.toFixed(2)}` : '–'}
                </p>
                <p className="mt-0.5 text-xs text-gray-500">
                  {m.count} trade{m.count === 1 ? '' : 's'}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Day detail + Weekly info */}
      {view === 'monthly' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section aria-label="Selected day trades" className="rounded-xl border border-gray-200 bg-panel p-6 lg:col-span-2">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-gray-900">
                {format(selectedDate, 'EEEE, MMMM d, yyyy')}
              </h2>
              {selectedTrades.length > 0 && (
                <p className={`text-sm font-semibold ${selectedPnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {selectedPnl >= 0 ? '+' : ''}${selectedPnl.toFixed(2)} · {selectedTrades.length} trade{selectedTrades.length === 1 ? '' : 's'}
                </p>
              )}
            </div>
            {selectedTrades.length > 0 ? (
              <ul className="divide-y divide-gray-100">
                {selectedTrades.map(t => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/trade/${t.id}`)}
                      className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-elevated/50"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900">
                          {t.symbol}{' '}
                          <span className={`ml-1 text-xs font-medium ${t.side === 'buy' ? 'text-green-600' : 'text-red-600'}`}>
                            {t.side === 'buy' ? 'Buy' : 'Sell'}
                          </span>
                        </p>
                        <p className="mt-0.5 truncate text-xs text-gray-500">
                          {t.quantity} @ ${formatPrice(t.entryPrice)} · {t.strategy}
                        </p>
                      </div>
                      <span className={`shrink-0 text-sm font-semibold ${t.pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(2)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-4 text-center text-sm text-gray-500">No trades recorded on this date.</p>
            )}
          </section>

          <section aria-label="Weekly info" className="rounded-xl border border-gray-200 bg-panel p-6">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Weekly Info</h2>
            <p className="text-xs text-gray-500">
              {format(weekStart, 'MMM d')} – {format(weekEnd, 'MMM d, yyyy')}
            </p>
            <p className={`mt-1 text-2xl font-bold ${weekPnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {weekPnl >= 0 ? '+' : ''}${weekPnl.toFixed(2)}
            </p>
            <div className="mt-4 space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Trades</span>
                <span className="font-medium text-gray-900">{weekTrades.length}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Wins</span>
                <span className="font-medium text-green-600">{weekWins}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Win rate</span>
                <span className="font-medium text-gray-900">
                  {weekTrades.length > 0 ? `${((weekWins / weekTrades.length) * 100).toFixed(1)}%` : '—'}
                </span>
              </div>
            </div>
            <Button
              variant="default"
              size="sm"
              onClick={() => {
                setCurrentDate(new Date())
                setSelectedDay(todayIso)
              }}
              className="mt-5 w-full"
            >
              Back to today
            </Button>
          </section>
        </div>
      )}
    </div>
  )
}

export default CalendarPage
