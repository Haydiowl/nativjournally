import React from 'react'
import { LandingCtaGhost } from './LandingCta'
import { CircleAlert } from 'lucide-react'

/**
 * Pricing — flagged structure.
 *
 * CONTENT FLAG (D3, unresolved): Monovise has no approved plan names,
 * prices, or billing periods. Per the content rules nothing commercial is
 * invented, so the section keeps the reference's visual slot but renders an
 * honest "pricing not finalized" card. When plans are approved, replace this
 * card with the two plan cards (toggle + features list) matching the
 * reference markup pattern in this component's git history.
 */
const Pricing: React.FC = () => (
  <section id="pricing" className="mx-auto max-w-6xl px-5 pt-32 sm:px-8 sm:pt-40" aria-labelledby="pricing-heading">
    <div className="mx-auto max-w-2xl text-center" data-landing-reveal>
      <p className="landing-kicker justify-center">
        <span className="landing-pill-dot" aria-hidden="true" />
        Pricing
      </p>
      <h2 id="pricing-heading" className="landing-h2 mt-4">Simple plans.</h2>
      <p className="landing-subcopy mx-auto mt-5 max-w-lg">
        Straightforward pricing with no hidden costs. Everything you need to
        journal your trades and review your edge.
      </p>
    </div>

    <div className="landing-card mx-auto mt-12 flex max-w-3xl flex-col items-center p-8 text-center sm:p-12" data-landing-reveal style={{ '--i': 0 } as React.CSSProperties}>
      <CircleAlert className="h-8 w-8 text-amber-500" strokeWidth={1.75} aria-hidden="true" />
      <h3 className="mt-4 text-[21px] font-semibold text-zinc-100">Plan details are being finalized</h3>
      <p className="mt-2.5 max-w-md text-[15px] leading-relaxed text-zinc-400">
        Monovise's plans and prices are not published yet — this section will
        show the real tiers once they're set. In the meantime, the full journal,
        analytics, goals, and My Edge views are available in the app you're
        about to open.
      </p>
      {/* Approved placeholder destination: the existing app, not a fake plan CTA */}
      <LandingCtaGhost to="/dashboard" className="mt-8" arrow={false}>
        Explore the app in the meantime
      </LandingCtaGhost>
    </div>
  </section>
)

export default Pricing
