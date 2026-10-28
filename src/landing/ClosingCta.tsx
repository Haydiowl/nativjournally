import React from 'react'
import { LandingCtaPrimary } from './LandingCta'

/**
 * Closing CTA — the reference's final conversion card: a large rounded
 * surface with a display heading, one subcopy line, and a single glowing
 * pill. CTA leads to the approved destination (the app; sign-in gate applies
 * for signed-out visitors).
 */
const ClosingCta: React.FC = () => (
  <section className="mx-auto max-w-6xl px-5 pb-24 pt-32 sm:px-8 sm:pb-32 sm:pt-40">
    <div className="landing-card relative overflow-hidden px-8 py-16 text-center sm:px-14 sm:py-20" data-landing-reveal>
      {/* Glow echoes the hero, gives the card its final-conversion impact */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-40 mx-auto h-80 max-w-2xl"
        style={{
          background: 'radial-gradient(closest-side, rgba(37,99,235,0.35), transparent)',
          filter: 'blur(30px)',
        }}
      />
      <h2 className="landing-h2 mx-auto max-w-xl" data-landing-reveal>
        Ready to trade with a process?
      </h2>
      <p className="landing-subcopy mx-auto mt-6 max-w-md" data-landing-reveal>
        Log your first trade, review it honestly, and let the pattern views do
        the rest — it takes two minutes to get started.
      </p>
      <div className="mt-10 flex flex-wrap justify-center gap-4" data-landing-reveal>
        <LandingCtaPrimary to="/dashboard" glow>Get started</LandingCtaPrimary>
      </div>
    </div>
  </section>
)

export default ClosingCta
