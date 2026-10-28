import React from 'react'
import { Plus } from 'lucide-react'

/**
 * FAQ — reference layout: display heading left, supporting copy + link
 * right, then numbered expandable rows. The dedicated disclosure markup
 * keeps the interaction keyboard-friendly without extra JS (native <details>).
 * Every answer describes verified Monovise behavior — no claims about
 * security certifications, supported exchanges, or upcoming features.
 */
const FAQS = [
  {
    q: 'What is Monovise?',
    a: 'Monovise is a trading journal and review workspace. It combines trade logging, performance analytics, goals, portfolios, and pattern reviews in one place so you can trade with a repeatable process.',
  },
  {
    q: 'Where is my data stored?',
    a: 'Your journal, goals, portfolios, and settings are stored locally in your own browser. Nothing is uploaded to an account database, and signs-out leave your data intact — sign back in and everything is where you left it.',
  },
  {
    q: 'Can I move my data in or out?',
    a: 'Yes. Trades can be imported from CSV using a downloadable template, and your trades can be exported back out to CSV whenever you want a copy.',
  },
  {
    q: 'Which instruments and markets does Monovise support?',
    a: 'Monovise is instrument-agnostic: any position you can record as a trade with a symbol, size, entry, and exit works — equities, futures, options, crypto, and more.',
  },
  {
    q: 'Does Monovise place trades or manage my money?',
    a: 'No. Monovise does not connect to your brokerage, execute orders, or manage funds. It records and reviews the trades you already make.',
  },
  {
    q: 'How much does Monovise cost?',
    a: 'Plan details are being finalized and pricing is not published yet. The app itself is available in your browser now, so you can explore journaling, analytics, and reviews today.',
  },
]

const Faq: React.FC = () => (
  <section id="faq" className="mx-auto max-w-6xl px-5 pt-32 sm:px-8 sm:pt-40" aria-labelledby="faq-heading">
    <div className="grid gap-8 md:grid-cols-[1.4fr_1fr]">
      <h2 id="faq-heading" className="landing-h2 max-w-md" data-landing-reveal>
        Got questions?
        <br />
        We've got answers.
      </h2>
      <div className="max-w-sm" data-landing-reveal>
        <p className="landing-subcopy">
          The essentials on how Monovise works, where your data lives, and
          what happens with your money.
        </p>
      </div>
    </div>

    <div className="mt-12 space-y-4">
      {FAQS.map((f, i) => (
        <div key={f.q} className="landing-faq-row px-6 py-1.5" data-landing-reveal style={{ '--i': i } as React.CSSProperties}>
          <details>
            <summary
              className="flex items-center gap-5 py-5"
            >
              <span
                className="inline-flex h-9 w-11 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-white/4 text-[13px] font-semibold text-zinc-400"
                aria-hidden="true"
              >
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="flex-1 text-[17px] font-medium tracking-tight text-zinc-100">{f.q}</span>
              <Plus className="landing-faq-chevron h-5 w-5 shrink-0 text-blue-400" strokeWidth={2.25} aria-hidden="true" />
            </summary>
            <p className="pb-6 pl-[76px] pr-8 text-[15px] leading-relaxed text-zinc-400">
              {f.a}
            </p>
          </details>
        </div>
      ))}
    </div>
  </section>
)

export default Faq
