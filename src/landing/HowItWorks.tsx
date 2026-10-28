import React from 'react'
import { BookOpen, LineChart, SearchCheck } from 'lucide-react'

/**
 * "How Monovise works" — three steps matching the real product workflow,
 * in the reference's arrangement: section kicker + display heading, then
 * tilted product-visual cards each with a step pill.
 */
const STEPS = [
  {
    n: 1,
    icon: BookOpen,
    title: 'Record trades and decisions',
    copy: 'Log entries, post-trade notes, and the reasons behind every position — through quick add forms, CSV import, or screenshot capture.',
    shot: '/marketing/journal.webp',
    alt: 'Monovise journal page with a post-trade entry open and trade performance summary cards',
  },
  {
    n: 2,
    icon: LineChart,
    title: 'Review performance',
    copy: 'Prebuilt KPIs — P&L, win rate, risk/reward, profit factor — are computed from your own entries and organized for review.',
    shot: '/marketing/analytics.webp',
    alt: 'Monovise analytics view with KPI cards and a symbol performance bar chart',
  },
  {
    n: 3,
    icon: SearchCheck,
    title: 'Identify patterns',
    copy: 'My Edge distills the journal into recurring strengths and weaknesses, so review sessions feed straight back into process.',
    shot: '/marketing/my-edge.webp',
    alt: 'Monovise My Edge view summarizing trading patterns and insights',
  },
]

const HowItWorks: React.FC = () => (
  <section id="how-it-works" className="mx-auto max-w-6xl px-5 pt-32 sm:px-8 sm:pt-40" aria-labelledby="hiw-heading">
    <div className="max-w-3xl" data-landing-reveal>
      <p className="landing-kicker">
        <span className="landing-pill-dot" aria-hidden="true" />
        How it works
      </p>
      <h2 id="hiw-heading" className="landing-h2 mt-4">The loop that builds your edge</h2>
    </div>

    <ol className="mt-12 grid gap-6 md:grid-cols-3">
      {STEPS.map((s, i) => (
        <li key={s.n} className="landing-card landing-card-hover flex flex-col p-6" data-landing-reveal style={{ '--i': i } as React.CSSProperties}>
          {/* Product visual on top of each card, preserving aspect ratio */}
          <div className="overflow-hidden rounded-xl border border-white/8">
            <img
              src={s.shot}
              width={3200}
              height={2000}
              loading="lazy"
              decoding="async"
              alt={s.alt}
              className="landing-shot !rounded-none !border-0 !shadow-none"
            />
          </div>

          <span className="landing-pill mt-5 self-start">
            <span className="landing-pill-dot" aria-hidden="true" />
            Step {s.n}
          </span>
          <h3 className="mt-4 flex items-center gap-2.5 text-[21px] font-semibold tracking-tight text-zinc-100">
            <s.icon className="h-5 w-5 shrink-0 text-blue-400" strokeWidth={1.9} aria-hidden="true" />
            {s.title}
          </h3>
          <p className="mt-2.5 text-[15px] leading-relaxed text-zinc-400">{s.copy}</p>
        </li>
      ))}
    </ol>
  </section>
)

export default HowItWorks
