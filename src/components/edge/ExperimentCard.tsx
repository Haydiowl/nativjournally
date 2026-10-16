import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import { useApp } from '../../context/AppContext'
import type { Experiment, ExperimentStatus } from '../../data/experiments'
import {
  comparePeriods,
  experimentMetrics,
  experimentWindow,
  signalReport,
  targetSummary,
} from '../../lib/edge/experiments'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

const statusVariant = (s: ExperimentStatus): 'info' | 'success' | 'warning' | 'default' | 'danger' => {
  switch (s) {
    case 'active': return 'success'
    case 'paused': return 'warning'
    case 'completed': return 'info'
    case 'abandoned': return 'danger'
    default: return 'default'
  }
}

interface ExperimentCardProps {
  experiment: Experiment
}

const fmtR = (v: number | null): string =>
  v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}R`

/**
 * One experiment: lifecycle actions, frozen baseline vs live metrics,
 * adherence, eligible trades, notes/conclusion editing, and history.
 * Terminal states keep every control except editing notes/conclusion.
 */
const ExperimentCard: React.FC<ExperimentCardProps> = ({ experiment: exp }) => {
  const { trades, updateExperiment, setExperimentStatus } = useApp()
  const [showTrades, setShowTrades] = useState(false)
  const [editingNotes, setEditingNotes] = useState(false)
  const [notes, setNotes] = useState(exp.evaluationNotes)
  const [conclusion, setConclusion] = useState(exp.conclusion)

  const window = useMemo(() => experimentWindow(trades, exp), [trades, exp])
  const current = useMemo(
    () => experimentMetrics(window.eligible, exp.adherenceSignal),
    [window, exp.adherenceSignal]
  )
  const rep = useMemo(() => signalReport(window.eligible, exp.adherenceSignal), [window, exp.adherenceSignal])
  const targets = useMemo(
    () => targetSummary(exp, window.eligible.length, new Date().toISOString().slice(0, 10)),
    [exp, window]
  )
  const cmp = useMemo(
    () => comparePeriods(
      exp.baseline,
      current,
      { from: exp.baselineFrom, to: exp.baselineTo },
      { from: exp.startDate, to: exp.endDate }
    ),
    [exp, current]
  )
  const byId = useMemo(() => new Map(trades.map(t => [t.id, t])), [trades])

  const act = (to: ExperimentStatus, note?: string) => setExperimentStatus(exp.id, to, note)

  const saveNotes = () => {
    updateExperiment(exp.id, { evaluationNotes: notes, conclusion })
    setEditingNotes(false)
  }

  const sampleNote =
    window.eligible.length < 5
      ? 'Fewer than 5 eligible trades — too limited to interpret; keep logging.'
      : window.eligible.length < 20
        ? 'Small sample — suggestive only. A before/after difference alone does not establish causation.'
        : 'Before/after differences describe these samples — they do not prove the behavior change caused them.'

  return (
    <article aria-label={`Experiment: ${exp.name}`} data-experiment={exp.id} className="rounded-xl border border-gray-200 bg-panel p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={statusVariant(exp.status)}>{exp.status}</Badge>
        {exp.discoveryId && <span className="text-xs text-gray-500">from Edge Finder discovery</span>}
        <span className="ml-auto text-xs text-gray-500">
          {window.eligible.length} eligible · {window.pendingOpen.length} open pending
        </span>
      </div>
      <h3 className="mt-2 text-base font-semibold text-gray-900">{exp.name}</h3>
      <p className="mt-1 text-sm text-gray-600"><b>Hypothesis:</b> {exp.hypothesis}</p>
      <p className="mt-1 text-sm text-gray-600"><b>Change:</b> {exp.behaviorChange}</p>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Baseline versus current">
        {[
          { label: 'Net (base → now)', value: `${money(exp.baseline.total, true)} → ${money(current.total, true)}` },
          { label: 'Avg R (base → now)', value: `${fmtR(exp.baseline.avgR)} → ${fmtR(current.avgR)}` },
          {
            label: 'Adherence',
            value: rep.rate === null ? `0/${rep.evaluated} known` : `${rep.rate.toFixed(0)}% (${rep.adherent}/${rep.evaluated})`,
          },
          {
            label: 'Target',
            value: exp.targetTrades !== null
              ? `${targets.byTrades.done}/${targets.byTrades.target} trades`
              : exp.targetEndDate
                ? `by ${exp.targetEndDate}`
                : '—',
          },
        ].map(m => (
          <div key={m.label} className="min-w-0 rounded-lg bg-elevated px-3 py-2">
            <p className="truncate text-xs text-gray-500" title={m.label}>{m.label}</p>
            <p className="truncate text-sm font-bold tabular-nums text-gray-900" title={m.value}>{m.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 rounded-lg bg-elevated px-3 py-2 text-xs text-gray-500">
        <p>Net Δ {money(cmp.netDelta, true)} · Avg R Δ {cmp.avgRDelta === null ? '—' : fmtR(cmp.avgRDelta)} · Drawdown Δ {cmp.drawdownDelta === null ? '—' : money(cmp.drawdownDelta, true)}</p>
        <p className="mt-1">{sampleNote}</p>
        {cmp.overlapNote && <p className="mt-1 font-medium text-amber-600">{cmp.overlapNote}</p>}
      </div>

      <div className="mt-3 flex flex-wrap gap-2" aria-label="Lifecycle actions">
        {exp.status === 'planned' && (
          <>
            <Button variant="primary" size="sm" type="button" onClick={() => act('active')}>Start experiment</Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => act('abandoned')}>Abandon</Button>
          </>
        )}
        {exp.status === 'active' && (
          <>
            <Button variant="default" size="sm" type="button" onClick={() => act('paused')}>Pause</Button>
            <Button variant="primary" size="sm" type="button" onClick={() => act('completed')}>Complete</Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => act('abandoned')}>Abandon</Button>
          </>
        )}
        {exp.status === 'paused' && (
          <>
            <Button variant="primary" size="sm" type="button" onClick={() => act('active')}>Resume</Button>
            <Button variant="primary" size="sm" type="button" onClick={() => act('completed')}>Complete</Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => act('abandoned')}>Abandon</Button>
          </>
        )}
        <Button
          variant="default"
          size="sm"
          type="button"
          onClick={() => setShowTrades(s => !s)}
          aria-expanded={showTrades}
        >
          {showTrades ? 'Hide' : 'Show'} eligible trades ({window.eligible.length})
        </Button>
      </div>

      {showTrades && (
        <ul className="mt-2 divide-y divide-line/60 overflow-hidden rounded-lg border border-line" aria-label="Eligible trades">
          {window.eligible.map(t => (
            <li key={t.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="shrink-0 tabular-nums text-gray-500">{t.date}</span>
              <Link to={`/trade/${t.id}`} className="min-w-0 flex-1 truncate font-semibold text-gray-900 hover:text-primary-400">
                {t.symbol}
              </Link>
              <span className="shrink-0 tabular-nums text-gray-800">{money(t.pnl, true)}</span>
            </li>
          ))}
          {window.eligible.length === 0 && (
            <li className="px-3 py-2 text-sm text-gray-500">No eligible trades in this window yet.</li>
          )}
        </ul>
      )}

      <div className="mt-3 border-t border-line pt-3">
        {editingNotes ? (
          <div className="space-y-2">
            <label htmlFor={`exp-notes-${exp.id}`} className="block text-sm font-medium text-gray-700">Evaluation notes</label>
            <textarea
              id={`exp-notes-${exp.id}`}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={2}
              placeholder="What are you seeing so far?"
              className="w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
            <label htmlFor={`exp-conclusion-${exp.id}`} className="block text-sm font-medium text-gray-700">Conclusion</label>
            <textarea
              id={`exp-conclusion-${exp.id}`}
              value={conclusion}
              onChange={e => setConclusion(e.target.value)}
              rows={2}
              placeholder="Continue, adjust, or stop — and why."
              className="w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
            <div className="flex gap-2">
              <Button variant="primary" size="sm" type="button" onClick={saveNotes}>Save notes</Button>
              <Button variant="ghost" size="sm" type="button" onClick={() => { setNotes(exp.evaluationNotes); setConclusion(exp.conclusion); setEditingNotes(false) }}>Cancel</Button>
            </div>
          </div>
        ) : (
          <div>
            {exp.evaluationNotes && <p className="text-sm text-gray-800"><b>Notes:</b> {exp.evaluationNotes}</p>}
            {exp.conclusion && <p className="mt-1 text-sm text-gray-800"><b>Conclusion:</b> {exp.conclusion}</p>}
            {!exp.evaluationNotes && !exp.conclusion && (
              <p className="text-sm text-gray-500">No evaluation notes yet.</p>
            )}
            <Button variant="default" size="sm" type="button" className="mt-2" onClick={() => setEditingNotes(true)}>
              {exp.evaluationNotes || exp.conclusion ? 'Edit notes' : 'Add notes'}
            </Button>
          </div>
        )}
      </div>

      {exp.history.length > 0 && (
        <ol className="mt-3 space-y-1 border-t border-line pt-3 text-xs text-gray-500" aria-label="Status history">
          {exp.history.map((h, i) => (
            <li key={`${h.at}-${i}`}>
              {h.at.slice(0, 10)}: {h.from} → {h.to}{h.note ? ` — ${h.note}` : ''}
            </li>
          ))}
        </ol>
      )}
    </article>
  )
}

export default ExperimentCard
