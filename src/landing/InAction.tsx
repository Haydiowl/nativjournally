import React from 'react'
import { LandingCtaPrimary } from './LandingCta'

/**
 * "In action" — the reference's testimonials position. Per the approved
 * content decisions there are no authorized testimonials, so this slot
 * preserves the reference's rhythm with genuine product demonstrations
 * instead of invented quotes.
 */
const InAction: React.FC = () => (
  <section id="in-action" className="mx-auto max-w-6xl px-5 pt-32 sm:px-8 sm:pt-40" aria-labelledby="inaction-heading">
    <div className="grid items-end gap-8 md:grid-cols-[1.4fr_1fr]">
      <h2 id="inaction-heading" className="landing-h2 max-w-xl" data-landing-reveal>
        See the workflow in action
      </h2>
      <p className="landing-subcopy max-w-sm" data-landing-reveal>
        The same product you saw above — journal, review, and pattern views —
        running on desktop and on your phone.
      </p>
    </div>

    <div className="mt-12 grid gap-5 lg:grid-cols-2">
      <article className="landing-card overflow-hidden" data-landing-reveal style={{ '--i': 0 } as React.CSSProperties}>
        <div className="h-full p-6">
          {/* Desktop ratio portrait: journal + mobile drawer pair */}
          <div className="grid grid-cols-[3fr_2fr] items-end gap-4">
            <img
              src="/marketing/journal.webp"
              width={3200}
              height={2000}
              loading="lazy"
              decoding="async"
              alt="Monovise journal page with post-trade review entry open"
              className="landing-shot"
            />
            <img
              src="/marketing/mobile-drawer.webp"
              width={1170}
              height={2532}
              loading="lazy"
              decoding="async"
              alt="Monovise mobile navigation drawer showing the trading app menu"
              className="landing-shot !rounded-lg"
              style={{ borderRadius: 22 }}
            />
          </div>
          <div className="mt-6">
            <h3 className="text-[19px] font-semibold tracking-tight text-zinc-100">
              Review, anywhere you are
            </h3>
            <p className="mt-2 text-[15px] leading-relaxed text-zinc-400">
              Write the post-trade note right after close, then revisit it in
              review on desktop the same evening.
            </p>
          </div>
        </div>
      </article>

      <article className="landing-card flex flex-col justify-between p-8 sm:p-10" data-landing-reveal style={{ '--i': 1 } as React.CSSProperties}>
        <div>
          <p className="landing-kicker">
            <span className="landing-pill-dot" aria-hidden="true" />
            Start your first entry
          </p>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-zinc-300">
            The fastest way to understand Monovise is to log one real trade:
            entry, reasoning, mistakes, outcome. Everything else in the product
            builds on that single record.
          </p>
        </div>
        <div className="mt-8">
          <LandingCtaPrimary to="/dashboard">Get started</LandingCtaPrimary>
        </div>
      </article>
    </div>
  </section>
)

export default InAction
