import React from 'react'
import { TESTIMONIALS, DEMO_TESTIMONIALS_VISIBLE, type Testimonial } from './testimonialsData'

/**
 * Testimonials — restored section (reference layout: heading row, then two
 * continuous horizontal tracks of quote cards moving in opposite
 * directions; hover pauses; reduced motion shows a static flow).
 *
 * CONTENT POLICY: the data in testimonialsData.ts is an explicitly
 * fictional demo dataset ("Sample —" names, demo roles, no results or
 * affiliations) AND it is gated behind DEMO_TESTIMONIALS_VISIBLE. Replace
 * the dataset with owner-approved testimonials there to go live —
 * nothing else changes. Sample cards never imitate verified reviews:
 * avatars are neutral initials, no stars, no company logos.
 */
const Avatar: React.FC<{ name: string }> = ({ name }) => {
  const initials = name.replace(/^Sample — /, '').split(' ').map((w) => w[0]).join('').slice(0, 2)
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/12 bg-gradient-to-b from-blue-500/25 to-blue-950/40 text-[11px] font-semibold text-blue-200"
    >
      {initials}
    </span>
  )
}

const DemoNotice: React.FC = () => (
  <p className="mx-auto mt-8 flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-1.5 text-xs text-zinc-500">
    <span className="landing-pill-dot" aria-hidden="true" />
    Sample stories shown for testing while live reviews are pending —
    illustrative, not customer endorsements.
  </p>
)

const Track: React.FC<{ items: readonly Testimonial[]; reverse?: boolean }> = ({ items, reverse }) => {
  const doubled = [...items, ...items] // seamless loop: exact duplicate set
  return (
    <div
      className="landing-testi-track"
      data-reverse={reverse ? 'true' : undefined}
    >
      <ul className="landing-testi-inner" data-reverse={reverse ? '' : undefined}>
        {doubled.map((t, i) => (
          <li className="landing-testi-card" key={i}>
            <span className="landing-testi-quote-mark" aria-hidden="true">“</span>
            <p className="mt-3 text-[15px] leading-relaxed text-zinc-300">{t.quote}</p>
            <footer className="mt-4 flex items-center gap-2.5">
              <Avatar name={t.name} />
              <div className="text-left">
                <p className="text-[13.5px] font-semibold text-zinc-200">{t.name}</p>
                <p className="text-[12.5px] text-zinc-500">{t.role}</p>
              </div>
            </footer>
          </li>
        ))}
      </ul>
    </div>
  )
}

const Testimonials: React.FC = () => {
  const half = Math.ceil(TESTIMONIALS.length / 2)
  const rowA = TESTIMONIALS.slice(0, half)
  const rowB = TESTIMONIALS.slice(half)
  return (
    <section id="testimonials" className="mx-auto max-w-6xl px-5 pt-32 sm:px-8 sm:pt-40" aria-labelledby="testi-heading">
      <div className="max-w-3xl" data-landing-reveal>
        <p className="landing-kicker">
          <span className="landing-pill-dot" aria-hidden="true" />
          Testimonials
        </p>
        <h2 id="testi-heading" className="landing-h2 mt-4">Loved by traders who journal.</h2>
        <p className="landing-subcopy mt-5 max-w-lg">
          A record of what sample journaling workflows look like — the full,
          approved testimonial set will appear here once reviewer feedback is
          verified.
        </p>
      </div>

      {DEMO_TESTIMONIALS_VISIBLE ? (
        <>
          <div className="relative mt-12 overflow-hidden" data-landing-reveal>
            {/* edge fades keep cards dissolving into the background, no gaps */}
            <Track items={rowA} />
            <div className="mt-5">
              <Track items={rowB} reverse />
            </div>
          </div>
          <DemoNotice />
        </>
      ) : (
        /* Production placeholder state when demo content is hidden */
        <div className="landing-card mx-auto mt-12 max-w-2xl p-8 text-center" data-landing-reveal>
          <p className="text-[15px] text-zinc-400">
            Real customer testimonials are being collected. Read how the
            product works in the meantime.
          </p>
        </div>
      )}
    </section>
  )
}

export default Testimonials
