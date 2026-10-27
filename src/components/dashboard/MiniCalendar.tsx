import React, { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addDays, addMonths, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns'
import type { Trade } from '../../data/trades'
import { useApp } from '../../context/AppContext'
import SectionCard from './SectionCard'
import InfoHint from '../ui/InfoHint'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const MiniCalendar: React.FC<{ trades: Trade[] }> = ({ trades }) => {
  const navigate = useNavigate()
  const { settings } = useApp()
  const [viewDate, setViewDate] = useState(() => new Date())

  const weekStartsOn = settings.weekStartsOn
  const weekdays = weekStartsOn === 1 ? WEEKDAYS : ['Sun', ...WEEKDAYS.slice(0, 6)]

  const byDay = useMemo(() => {
    const map = new Map<string, { pnl: number; count: number; wins: number; losses: number }>()
    for (const t of trades) {
      const entry = map.get(t.date) ?? { pnl: 0, count: 0, wins: 0, losses: 0 }
      entry.pnl += t.pnl
      entry.count += 1
      if (t.pnl > 0) entry.wins += 1
      else if (t.pnl < 0) entry.losses += 1
      map.set(t.date, entry)
    }
    return map
  }, [trades])

  const cells = useMemo(() => {
    const start = startOfWeek(startOfMonth(viewDate), { weekStartsOn })
    const end = endOfWeek(endOfMonth(viewDate), { weekStartsOn })
    const days: Date[] = []
    for (let d = start; d <= end; d = addDays(d, 1)) days.push(d)
    return days
  }, [viewDate, weekStartsOn])

  const maxAbs = useMemo(() => {
    let m = 0
    byDay.forEach(v => {
      m = Math.max(m, Math.abs(v.pnl))
    })
    return m || 1
  }, [byDay])

  return (
    <SectionCard
      labelledBy={`${format(viewDate, 'MMMM yyyy')} profit calendar`}
      /* Reference header: the month arrows + label sit together on the LEFT,
         with "View Full Calendar" alone on the RIGHT. Previously all three
         controls were grouped in the right-hand action slot. */
      title={
        <span className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewDate(d => addMonths(d, -1))}
            aria-label="Previous month"
            className="rounded-md p-2 text-gray-500 transition-colors hover:bg-elevated hover:text-primary-400"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-1">{format(viewDate, 'MMMM yyyy')}</span>
          <button
            type="button"
            onClick={() => setViewDate(d => addMonths(d, 1))}
            aria-label="Next month"
            className="rounded-md p-2 text-gray-500 transition-colors hover:bg-elevated hover:text-primary-400"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </span>
      }
      subtitle="Daily profit and loss across the month, at a glance."
      info={
        <InfoHint content="Each day shows that day's net P&L. Use the arrows to change month, or open the full calendar for day-level detail." />
      }
      action={
        <button
          type="button"
          onClick={() => navigate('/calendar')}
          className="rounded-md border border-line bg-elevated px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:text-gray-900"
        >
          View Full Calendar
        </button>
      }
    >

      <div className="grid grid-cols-7 gap-1.5" role="grid" aria-label={`${format(viewDate, 'MMMM yyyy')} profit calendar`}>
        {weekdays.map(d => (
          <div key={d} className="py-1 text-center text-xs font-medium text-gray-500">
            {d}
          </div>
        ))}
        {cells.map(day => {
          const key = format(day, 'yyyy-MM-dd')
          const inMonth = isSameMonth(day, viewDate)
          const info = inMonth ? byDay.get(key) : undefined
          const intensity = info ? Math.min(1, Math.abs(info.pnl) / maxAbs) : 0
          const bg = !info
            ? 'bg-elevated/40'
            : info.pnl > 0
              ? 'bg-green-500/25'
              : info.pnl < 0
                ? 'bg-red-500/25'
                : 'bg-elevated'
          return (
            <div
              key={key}
              role="gridcell"
              aria-label={
                inMonth
                  ? `${format(day, 'MMMM d, yyyy')}${info ? `, ${info.count} trades, ${info.pnl >= 0 ? '+' : ''}$${info.pnl.toFixed(2)}` : ', no trades'}`
                  : undefined
              }
              title={inMonth && info ? `${info.count} trade${info.count === 1 ? '' : 's'} · ${info.pnl >= 0 ? '+' : ''}$${info.pnl.toFixed(2)}` : undefined}
              className={['min-h-[52px] rounded-lg p-1.5 sm:min-h-[64px]', inMonth ? bg : 'bg-transparent'].join(' ')}
              style={info && intensity > 0 ? { opacity: 0.45 + intensity * 0.55 } : undefined}
            >
              {inMonth && (
                <>
                  <p className="text-xs text-gray-400">{format(day, 'd')}</p>
                  {info && (
                    <>
                      <p className={`mt-0.5 truncate text-xs font-semibold ${info.pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {info.pnl >= 0 ? '+' : ''}${info.pnl.toFixed(info.pnl % 1 === 0 ? 0 : 2)}
                      </p>
                      <p className="text-[10px] text-gray-500">
                        {info.wins > 0 && `${info.wins}W`}
                        {info.wins > 0 && info.losses > 0 && ' '}
                        {info.losses > 0 && `${info.losses}L`}
                        {info.wins === 0 && info.losses === 0 && `${info.count}T`}
                      </p>
                    </>
                  )}
                </>
              )}
            </div>
          )
        })}
      </div>
    </SectionCard>
  )
}

export default MiniCalendar
