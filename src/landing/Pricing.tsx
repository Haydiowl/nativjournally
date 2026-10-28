import React from 'react'
import { Check } from 'lucide-react'
import { LandingCtaPrimary, LandingCtaGhost } from './LandingCta'

/**
 * Pricing — restored in the reference's card style.
 *
 * CONTENT STATUS (D3 unapproved): every visible price below comes from the
 * Phase-6 draft table in docs/BUSINESS_CONTENT_DRAFTS.md and is presented
 * as PROPOSED, not official. Rules enforced here:
 * - No billing toggle (neither interval is approved yet).
 * - Annual figures shown only as proposed notes ("pay yearly ≈ 2 months
 *   free" is mathematically true for these numbers: 12×$12=144 → $120,
 *   12×$29=348 → $290), owner must still confirm.
 * - Only implemented features appear in comparisons; tier gating does not
 *   exist in the app yet, so Free rows describe what the tiers WOULD gate.
 * - CTAs route to the real app; no checkout, no billing promises.
 * One data source below -> edit PLANS to retire the proposal.
 */
interface Plan {
  name: string
  price: string
  period: string
  blurb: string
  features: string[]
  focus?: boolean
}

const PLANS: readonly Plan[] = [
  {
    name: 'Free',
    price: '$0',
    period: 'free forever',
    blurb: 'Essential trade logging and the basic performance basics — start the journal habit.',
    features: [
      'Trade logging + post-trade journal',
      'Core KPIs — win rate, R:R, profit factor',
      'Calendar + recent trade history',
      'CSV export',
      '1 active goal and portfolio',
    ],
  },
  {
    name: 'Pro',
    price: '$12',
    period: '/month proposed',
    blurb: 'The working trader’s daily driver: richer review workflows and assisted import.',
    features: [
      'Everything in Free',
      'Full trade history + analytics ranges',
      'My Edge pattern views',
      'CSV import (template-based)',
      'AI-assisted screenshot import',
      'Unlimited goals and portfolios',
      'Email support',
    ],
    focus: true,
  },
  {
    name: 'Premium',
    price: '$29',
    period: '/month proposed',
    blurb: 'Depth for strategy review: the extended toolset as the tiers mature.',
    features: [
      'Everything in Pro',
      'Extended analytics ranges',
      'Rule reminders on every session view',
      'Priority email support',
    ],
  },
] as const

const ProposalNote: React.FC = () => (
  <p className="mx-auto mt-10 flex w-fit flex-col items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/[0.06] px-5 py-2 text-xs text-amber-300/90 sm:flex-row">
    <span className="font-semibold uppercase tracking-wider">Proposed — pending owner approval</span>
    <span className="hidden text-amber-500/50 sm:inline">·</span>
    <span>Yearly billing proposed at $120/yr (Pro) and $290/yr (Premium) ≈ two months free. Not official terms.</span>
  </p>
)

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

    <div className="mx-auto mt-12 grid max-w-5xl gap-5 md:grid-cols-3 md:items-start">
      {PLANS.map((plan, i) => (
        <article
          key={plan.name}
          className={
            'landing-card relative flex flex-col p-7 ' +
            (plan.focus ? 'landing-card-featured' : 'landing-card-hover')
          }
          data-landing-reveal
          style={{ '--i': i } as React.CSSProperties}
        >
          {plan.focus && (
            <span className="absolute right-5 top-5 rounded-full border border-blue-400/30 bg-blue-500/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-blue-300">
              Focus tier
            </span>
          )}
          <h3 className="text-[19px] font-semibold tracking-tight text-zinc-100">{plan.name}</h3>
          <p className="mt-4 flex items-baseline gap-2">
            <span className="landing-plan-price">{plan.price}</span>
            <span className="text-[13px] text-zinc-500">{plan.period}</span>
          </p>
          <p className="mt-3 text-[14px] leading-relaxed text-zinc-400">{plan.blurb}</p>
          <ul className="mt-6 flex flex-col gap-2.5 border-t border-white/8 pt-6" role="presentation">
            {plan.features.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-[14px] leading-snug text-zinc-300">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" strokeWidth={2} aria-hidden="true" />
                {f}
              </li>
            ))}
          </ul>
          <div className="mt-7">
            {/* No plan is purchasable yet: every card goes to the real app;
                the honest in-app state is the current free access. */}
            {plan.focus ? (
              <LandingCtaPrimary to="/dashboard" className="w-full justify-center" glow>
                Start journaling
              </LandingCtaPrimary>
            ) : (
              <LandingCtaGhost to="/dashboard" className="w-full justify-center" arrow={false}>
                {plan.name === 'Free' ? 'Start free' : 'Explore the app'}
              </LandingCtaGhost>
            )}
          </div>
        </article>
      ))}
    </div>

    <div data-landing-reveal><ProposalNote /></div>
  </section>
)

export default Pricing
