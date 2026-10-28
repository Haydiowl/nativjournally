import React from 'react'
import { LandingLink } from './LandingCta'

/**
 * Product showcase — the reference's bento arrangement: heading left,
 * supporting paragraph right, then a two-row grid. The reference fills the
 * right column with usage metrics; those are deliberately rendered as
 * honest product-value cards here (no fabricated user counts or totals).
 */
const Showcase: React.FC = () => (
  <section id="showcase" className="mx-auto max-w-6xl px-5 pt-32 sm:px-8 sm:pt-40" aria-labelledby="showcase-heading">
    <div className="grid items-end gap-8 md:grid-cols-[1.4fr_1fr]">
      <h2 id="showcase-heading" className="landing-h2 max-w-xl" data-landing-reveal>
        See your trading, clearly and in context.
      </h2>
      <p className="landing-subcopy max-w-sm" data-landing-reveal>
        Monovise turns the entries you already write into organized, reviewable
        views — balance, KPIs, goals, and the story behind them.
      </p>
    </div>

    <div className="mt-12 grid gap-5 lg:grid-cols-3">
      {/* Large card — dashboard */}
      <article className="landing-card p-6 lg:col-span-2 landing-card-hover" data-landing-reveal style={{ '--i': 0 } as React.CSSProperties}>
        <img
          src="/marketing/dashboard.webp"
          width={3200}
          height={2000}
          loading="lazy"
          decoding="async"
          alt="Monovise dashboard with account balance chart, profit goal progress and key performance cards"
          className="landing-shot"
        />
        <div className="mt-6">
          <h3 className="text-[21px] font-semibold tracking-tight text-zinc-100">Trading dashboard</h3>
          <p className="mt-2 max-w-md text-[15px] leading-relaxed text-zinc-400">
            Balance, open review items, and goal progress — your whole trading
            picture on one screen.
          </p>
        </div>
      </article>

      {/* Honest value card in the metrics slot */}
      <article className="landing-card flex flex-col justify-between p-7 landing-card-hover" data-landing-reveal style={{ '--i': 1 } as React.CSSProperties}>
        <div>
          <h3 className="landing-h2 max-w-[10ch]" style={{ fontSize: 'clamp(26px, 2.6vw, 38px)' }}>
            One journal, one process.
          </h3>
          <p className="mt-4 text-[15px] leading-relaxed text-zinc-400">
            Every entry in Monovise is structured decision-making: what you did,
            why you did it, and how it played out.
          </p>
        </div>
        <LandingLink to="#features" className="mt-8">See what's inside</LandingLink>
      </article>

      {/* Large card — analytics */}
      <article className="landing-card p-6 lg:col-span-2 landing-card-hover" data-landing-reveal style={{ '--i': 2 } as React.CSSProperties}>
        <img
          src="/marketing/analytics.webp"
          width={3200}
          height={2000}
          loading="lazy"
          decoding="async"
          alt="Monovise analytics page with performance KPI cards and a symbol performance bar chart"
          className="landing-shot"
        />
        <div className="mt-6">
          <h3 className="text-[21px] font-semibold tracking-tight text-zinc-100">Performance analytics</h3>
          <p className="mt-2 max-w-md text-[15px] leading-relaxed text-zinc-400">
            Win rate, risk/reward, and profit factor are computed for you —
            ready for every review session.
          </p>
        </div>
      </article>

      {/* Honest workflow card in the second metrics slot */}
      <article className="landing-card flex flex-col justify-between p-7 landing-card-hover" data-landing-reveal style={{ '--i': 3 } as React.CSSProperties}>
        <div>
          <h3 className="landing-h2 max-w-[10ch]" style={{ fontSize: 'clamp(26px, 2.6vw, 38px)' }}>
            Patterns, surfaced.
          </h3>
          <p className="mt-4 text-[15px] leading-relaxed text-zinc-400">
            My Edge reads across your entries to show recurring strengths and
            weaknesses you can act on.
          </p>
        </div>
        <LandingLink to="#how-it-works" className="mt-8">Learn the workflow</LandingLink>
      </article>
    </div>
  </section>
)

export default Showcase
