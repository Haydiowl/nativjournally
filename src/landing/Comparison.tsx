import React from 'react'
import { CircleX, CircleCheck } from 'lucide-react'

/**
 * Comparison — value of a structured journal vs fragmented notes and
 * spreadsheets. Claim arrow points at generic methods, never at named
 * competitors; both columns stay factual.
 */
const OTHERS = [
  'Notes and screenshots scattered across apps',
  'Spreadsheets that need constant manual upkeep',
  'Numbers without the decision context behind them',
  'Clearing and settlements copied by hand',
  'Review sessions that start from a blank page',
]

const MONOVISE = [
  'Trades, notes, and decisions in one structured journal',
  'KPIs computed for you from the entries you write',
  'Balances and performance views ready for review',
  'CSV import with template, export any time',
  'My Edge surfaces recurring patterns automatically',
]

const Comparison: React.FC = () => (
  <section id="why-monovise" className="mx-auto max-w-6xl px-5 pt-32 sm:px-8 sm:pt-40" aria-labelledby="compare-heading">
    <div className="mx-auto max-w-2xl text-center" data-landing-reveal>
      <p className="landing-kicker justify-center">
        <span className="landing-pill-dot" aria-hidden="true" />
        Why Monovise?
      </p>
      <h2 id="compare-heading" className="landing-h2 mt-4">
        The structured way to journal trades
      </h2>
    </div>

    <div className="mt-14 grid gap-0 overflow-hidden rounded-3xl border border-white/8 md:grid-cols-2" data-landing-reveal>
      {/* Fragmented column */}
      <div className="border-b border-white/8 p-8 sm:p-10 md:border-b-0 md:border-r" data-landing-reveal>
        <h3 className="text-[21px] font-semibold tracking-tight text-zinc-300">Fragmented notes</h3>
        <ul className="mt-7 space-y-4">
          {OTHERS.map(item => (
            <li key={item} className="flex items-start gap-3 text-[15.5px] text-zinc-400">
              <CircleX className="mt-0.5 h-5 w-5 shrink-0 text-red-700" strokeWidth={2} aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
      </div>

      {/* Monovise column, accented */}
      <div className="landing-compare-ours border-t border-white/8 p-8 sm:p-10 md:border-t-0" data-landing-reveal style={{ '--i': 1 } as React.CSSProperties}>
        <div className="flex items-center gap-2.5">
          <img src="/images/monovies-mark.png" alt="" aria-hidden="true" className="h-7 w-auto select-none" draggable={false} />
          <span className="text-[19px] font-semibold text-zinc-50">Monovise</span>
        </div>
        <ul className="mt-7 space-y-4">
          {MONOVISE.map(item => (
            <li key={item} className="flex items-start gap-3 text-[15.5px] text-zinc-200">
              <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-500" strokeWidth={2} aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  </section>
)

export default Comparison
