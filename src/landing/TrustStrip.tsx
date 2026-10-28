import React from 'react'

/**
 * Trust strip — reference position (directly below pricing, floating card
 * with copy on the left and a two-row continuous ticker on the right, with
 * edge fades).
 *
 * HONESTY: Monovise is pre-launch and has no customers, partners or
 * integrations to display. Per the brand-integrity rules this strip never
 * claims them; it is an honest instrument-coverage ticker — asset classes
 * the record-keeping model supports (every trade is a generic
 * symbol/entry/exit record, so these labels are accurate).
 */
const INSTRUMENTS = [
  'Stocks', 'Forex', 'Crypto', 'Futures', 'Options', 'Indices', 'ETFs', 'CFDs',
] as const

const TickerRow: React.FC<{ offset?: boolean }> = ({ offset }) => {
  const doubled = [...INSTRUMENTS, ...INSTRUMENTS]
  return (
    <div className="landing-ticker-track" data-offset={offset ? '' : undefined}>
      <ul className="landing-ticker-inner">
        {doubled.map((x, i) => (
          <li className="landing-ticker-item" key={i}>{x}</li>
        ))}
      </ul>
    </div>
  )
}

const TrustStrip: React.FC = () => (
  <section aria-label="Instrument coverage" className="mx-auto max-w-6xl px-5 pb-10 sm:px-8">
    <div
      className="landing-card grid gap-8 p-7 sm:p-9 md:grid-cols-[minmax(0,340px)_1fr] md:items-center"
      data-landing-reveal
    >
      <div>
        <h2 className="text-[21px] font-semibold tracking-tight text-zinc-100">
          Record any instrument.
        </h2>
        <p className="mt-3 text-[14.5px] leading-relaxed text-zinc-400">
          A trade is a trade: symbol, entry, exit, fees. Monovise's records,
          analytics, and reviews are instrument-agnostic — journals adapt to
          the markets you actually trade.
        </p>
      </div>
      <div className="landing-ticker-stack min-w-0" aria-hidden="true">
        <TickerRow />
        <div className="mt-3.5"><TickerRow offset /></div>
      </div>
    </div>
  </section>
)

export default TrustStrip
