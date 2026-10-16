import React, { useState, useEffect, useMemo } from 'react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Select from '../ui/Select'
import TokenInput from '../addtrade/TokenInput'
import { useApp } from '../../context/AppContext'
import type { ShellFilters } from '../../store/shellFilters'

interface FilterModalProps {
  isOpen: boolean
  onClose: () => void
}

type FilterTab = 'general' | 'time' | 'journal'

const filterTabs: { id: FilterTab; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'time', label: 'Time' },
  { id: 'journal', label: 'Journal' },
]

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const inputClass =
  'w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500'

const sectionTitleClass = 'mb-2 text-sm font-medium text-gray-800'

const singleOf = (arr: number[]): string => (arr.length === 1 ? String(arr[0]) : 'all')

const FilterModal: React.FC<FilterModalProps> = ({ isOpen, onClose }) => {
  const { trades, shellFilters, setShellFilters } = useApp()
  const [tab, setTab] = useState<FilterTab>('general')
  const [draft, setDraft] = useState<ShellFilters>(shellFilters)

  useEffect(() => {
    if (isOpen) {
      setDraft(shellFilters)
      setTab('general')
    }
  }, [isOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  const symbolSuggestions = useMemo(() => Array.from(new Set(trades.map(t => t.symbol))).sort(), [trades])
  const strategySuggestions = useMemo(() => Array.from(new Set(trades.map(t => t.strategy))).sort(), [trades])
  const tagSuggestions = useMemo(() => Array.from(new Set(trades.flatMap(t => t.tags))).sort(), [trades])
  const mistakeSuggestions = useMemo(() => Array.from(new Set(trades.flatMap(t => t.mistakes))).sort(), [trades])
  const yearOptions = useMemo(() => {
    const years = Array.from(new Set(trades.map(t => new Date(`${t.date}T12:00:00`).getFullYear()))).sort((a, b) => b - a)
    return [{ value: 'all', label: 'All' }, ...years.map(y => ({ value: String(y), label: String(y) }))]
  }, [trades])

  const set = <K extends keyof ShellFilters>(key: K, value: ShellFilters[K]) =>
    setDraft(d => ({ ...d, [key]: value }))

  const toggleSide = (side: 'buy' | 'sell') =>
    setDraft(d => ({ ...d, sides: d.sides.includes(side) ? d.sides.filter(s => s !== side) : [...d.sides, side] }))

  const handleReset = () =>
    setDraft(d => ({
      ...d,
      symbolsInclude: [],
      symbolsExclude: [],
      sides: [],
      closeType: 'all',
      leverageMin: '',
      leverageMax: '',
      leverageExMin: '',
      leverageExMax: '',
      years: [],
      months: [],
      weekdays: [],
      timeFrom: '',
      timeTo: '',
      strategiesInclude: [],
      strategiesExclude: [],
      tagsInclude: [],
      tagsExclude: [],
      mistakesInclude: [],
      mistakesExclude: [],
    }))

  const handleApply = () => {
    const { ...facets } = draft
    setShellFilters(facets)
    onClose()
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Filters"
      size="lg"
      footer={
        <>
          <Button variant="default" size="sm" onClick={handleReset}>
            Reset
          </Button>
          <Button variant="primary" size="sm" onClick={handleApply} className="min-w-28">
            Apply
          </Button>
        </>
      }
    >
      <div className="mb-4 flex w-fit items-center gap-1 rounded-lg bg-elevated p-1" role="tablist" aria-label="Filter sections">
        {filterTabs.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={[
              'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
              tab === t.id ? 'bg-primary-600/40 text-primary-400' : 'text-gray-600 hover:text-gray-900',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'general' && (
        <div className="space-y-5" role="tabpanel" aria-label="General filters">
          <div>
            <p className={sectionTitleClass}>
              Symbol <span className="ml-1 text-xs font-normal text-gray-500">Press "Enter" after typing each symbol</span>
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TokenInput label="Include" hint="" placeholder="Symbol" values={draft.symbolsInclude} onChange={v => set('symbolsInclude', v)} suggestions={symbolSuggestions} />
              <TokenInput label="Exclude" hint="" placeholder="Symbol" values={draft.symbolsExclude} onChange={v => set('symbolsExclude', v)} suggestions={symbolSuggestions} />
            </div>
          </div>
          <div>
            <p className={sectionTitleClass}>Side</p>
            <div className="grid grid-cols-2 gap-2">
              {(['buy', 'sell'] as const).map(s => {
                const active = draft.sides.includes(s)
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleSide(s)}
                    className={[
                      'rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                      active
                        ? s === 'buy'
                          ? 'border-green-500 bg-green-500/15 text-green-400'
                          : 'border-red-500 bg-red-500/15 text-red-400'
                        : 'border-line bg-elevated text-gray-700 hover:text-gray-900',
                    ].join(' ')}
                  >
                    {s === 'buy' ? 'Buy (Long)' : 'Sell (Short)'}
                  </button>
                )
              })}
            </div>
          </div>
          <div>
            <label htmlFor="shell-close-type" className={`${sectionTitleClass} block`}>Close type</label>
            <Select
              id="shell-close-type"
              value={draft.closeType}
              onChange={e => set('closeType', e.target.value as ShellFilters['closeType'])}
              options={[
                { value: 'all', label: 'All' },
                { value: 'open', label: 'Open' },
                { value: 'closed', label: 'Closed' },
              ]}
            />
          </div>
          <div>
            <p className={sectionTitleClass}>Leverage</p>
            <div className="space-y-3">
              <div>
                <p className="mb-1.5 text-xs font-medium text-gray-500">Include</p>
                <div className="grid grid-cols-2 gap-3">
                  <input type="number" min="1" placeholder="Min x" aria-label="Minimum leverage" value={draft.leverageMin} onChange={e => set('leverageMin', e.target.value)} className={inputClass} />
                  <input type="number" min="1" placeholder="Max x" aria-label="Maximum leverage" value={draft.leverageMax} onChange={e => set('leverageMax', e.target.value)} className={inputClass} />
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-gray-500">Exclude</p>
                <div className="grid grid-cols-2 gap-3">
                  <input type="number" min="1" placeholder="Min x" aria-label="Excluded minimum leverage" value={draft.leverageExMin} onChange={e => set('leverageExMin', e.target.value)} className={inputClass} />
                  <input type="number" min="1" placeholder="Max x" aria-label="Excluded maximum leverage" value={draft.leverageExMax} onChange={e => set('leverageExMax', e.target.value)} className={inputClass} />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'time' && (
        <div className="space-y-5" role="tabpanel" aria-label="Time filters">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="shell-years" className={`${sectionTitleClass} block`}>Years</label>
              <Select
                id="shell-years"
                value={singleOf(draft.years)}
                onChange={e => set('years', e.target.value === 'all' ? [] : [Number(e.target.value)])}
                options={yearOptions}
              />
            </div>
            <div>
              <label htmlFor="shell-months" className={`${sectionTitleClass} block`}>Months</label>
              <Select
                id="shell-months"
                value={singleOf(draft.months)}
                onChange={e => set('months', e.target.value === 'all' ? [] : [Number(e.target.value)])}
                options={[{ value: 'all', label: 'All' }, ...MONTHS.map((m, i) => ({ value: String(i), label: m }))]}
              />
            </div>
            <div>
              <label htmlFor="shell-weekdays" className={`${sectionTitleClass} block`}>WeekDays</label>
              <Select
                id="shell-weekdays"
                value={singleOf(draft.weekdays)}
                onChange={e => set('weekdays', e.target.value === 'all' ? [] : [Number(e.target.value)])}
                options={[{ value: 'all', label: 'All' }, ...WEEKDAYS.map((d, i) => ({ value: String(i), label: d }))]}
              />
            </div>
          </div>
          <div>
            <p className={sectionTitleClass}>Time of Day</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="shell-time-from" className="mb-1.5 block text-xs font-medium text-gray-500">From</label>
                <input id="shell-time-from" type="time" value={draft.timeFrom} onChange={e => set('timeFrom', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor="shell-time-to" className="mb-1.5 block text-xs font-medium text-gray-500">To</label>
                <input id="shell-time-to" type="time" value={draft.timeTo} onChange={e => set('timeTo', e.target.value)} className={inputClass} />
              </div>
            </div>
          </div>
          <p className="text-xs text-gray-500">
            Shows trades closed in any year, in any month, on any weekday, and at any time of day.
          </p>
        </div>
      )}

      {tab === 'journal' && (
        <div className="space-y-5" role="tabpanel" aria-label="Journal filters">
          <div>
            <p className={sectionTitleClass}>
              Strategy <span className="ml-1 text-xs font-normal text-gray-500">Press "Enter" after typing each strategy</span>
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TokenInput label="Include" hint="" placeholder="Type to search strategies..." values={draft.strategiesInclude} onChange={v => set('strategiesInclude', v)} suggestions={strategySuggestions} />
              <TokenInput label="Exclude" hint="" placeholder="Type to search strategies..." values={draft.strategiesExclude} onChange={v => set('strategiesExclude', v)} suggestions={strategySuggestions} />
            </div>
          </div>
          <div>
            <p className={sectionTitleClass}>
              Tags <span className="ml-1 text-xs font-normal text-gray-500">Press "Enter" after typing each tag</span>
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TokenInput label="Include" hint="" placeholder="Type to search tags..." values={draft.tagsInclude} onChange={v => set('tagsInclude', v)} suggestions={tagSuggestions} lowercase />
              <TokenInput label="Exclude" hint="" placeholder="Type to search tags..." values={draft.tagsExclude} onChange={v => set('tagsExclude', v)} suggestions={tagSuggestions} lowercase />
            </div>
          </div>
          <div>
            <p className={sectionTitleClass}>
              Mistakes <span className="ml-1 text-xs font-normal text-gray-500">Press "Enter" after typing each mistake</span>
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TokenInput label="Include" hint="" placeholder="Type to search mistakes..." values={draft.mistakesInclude} onChange={v => set('mistakesInclude', v)} suggestions={mistakeSuggestions} />
              <TokenInput label="Exclude" hint="" placeholder="Type to search mistakes..." values={draft.mistakesExclude} onChange={v => set('mistakesExclude', v)} suggestions={mistakeSuggestions} />
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}

export default FilterModal
