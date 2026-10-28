import React from 'react'
import {
  BookOpen, BarChart3, Vault, PieChart, ShieldCheck, FileDown,
} from 'lucide-react'

/**
 * Feature grid — six implemented Monovise capabilities mapped to the
 * reference's 3×2 card layout with icon tiles. Every copy line describes
 * verified, shipped functionality (no roadmap items, no guarantees).
 */
const FEATURES = [
  {
    icon: BookOpen,
    title: 'Trade journal',
    copy: 'Log trades with pre- and post-trade notes, so the decision context is saved alongside the result.',
  },
  {
    icon: BarChart3,
    title: 'Analytics',
    copy: 'Win rate, risk/reward, profit factor, fees, and best/worst days are always computed from your data.',
  },
  {
    icon: FileDown,
    title: 'Import & export',
    copy: 'Bring trades in via CSV import with a downloadable template, and export your data back out any time.',
  },
  {
    icon: Vault,
    title: 'Goals',
    copy: 'Set profit or process goals and track progress on the dashboard with clear visual feedback.',
  },
  {
    icon: PieChart,
    title: 'Portfolio tracking',
    copy: 'Organize trades across portfolios to see per-account performance and balances.',
  },
  {
    icon: ShieldCheck,
    title: 'Local-first data',
    copy: 'Your journal is stored in your own browser — sign-out keeps the data, and exports keep you in control.',
  },
]

const Features: React.FC = () => (
  <section id="features" className="mx-auto max-w-6xl px-5 pt-32 sm:px-8 sm:pt-40" aria-labelledby="features-heading">
    <div className="mx-auto max-w-2xl text-center" data-landing-reveal>
      <p className="landing-kicker justify-center">
        <span className="landing-pill-dot" aria-hidden="true" />
        Features
      </p>
      <h2 id="features-heading" className="landing-h2 mt-4">
        Built for a repeatable trading process
      </h2>
    </div>

    <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {FEATURES.map((f, i) => (
        <li key={f.title} className="landing-card landing-card-hover p-7" data-landing-reveal style={{ '--i': i } as React.CSSProperties}>
          <span className="landing-icon-tile" aria-hidden="true">
            <f.icon className="h-6 w-6" strokeWidth={1.9} />
          </span>
          <h3 className="mt-6 text-[19px] font-semibold tracking-tight text-zinc-100">{f.title}</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-zinc-400">{f.copy}</p>
        </li>
      ))}
    </ul>
  </section>
)

export default Features
