/**
 * DEMO / DEVELOPMENT TESTIMONIAL DATA — NOT REAL CUSTOMER ENDORSEMENTS.
 *
 * Identity policy:
 * - Every person below is an explicitly fictional sample identity invented
 *   for layout/animation testing of the testimonial carousel.
 * - No real trading results, no profit figures, no company affiliations and
 *   no "verified customer" claims are attached to any sample.
 * - Copy describes journaling workflows only (recording, reviewing,
 *   spotting recurring mistakes, organizing notes).
 *
 * PRODUCTION LOCK: DemoTestimonialsGate decides whether this data may
 * render at all. Flip DEMO_TESTIMONIALS_VISIBLE to false (or replace this
 * dataset with owner-approved testimonials) before any public launch.
 */
export interface Testimonial {
  name: string
  role: string
  quote: string
}

export const DEMO_TESTIMONIALS_VISIBLE = true

export const TESTIMONIALS: readonly Testimonial[] = [
  { name: 'Sample — Ava R.', role: 'Demo profile', quote: 'Writing the post-trade note right after closing changed how I review my day. The entry, the reason, and the result finally live together.' },
  { name: 'Sample — Marcus T.', role: 'Demo profile', quote: 'Win rate and profit factor are just there when I open the board — no spreadsheet maintenance, no formula errors.' },
  { name: 'Sample — Priya S.', role: 'Demo profile', quote: 'My Edge showed me the same pattern showing up every week. Seeing it written down is different from feeling it.' },
  { name: 'Sample — Daniel K.', role: 'Demo profile', quote: 'The Key Reminders panel I set on Sunday is the first thing I see before a session. Process over impulse.' },
  { name: 'Sample — Ines M.', role: 'Demo profile', quote: 'Exporting everything to CSV took one click. My records stay mine.' },
  { name: 'Sample — Tom H.', role: 'Demo profile', quote: 'I journal pre-trade intent, not just P&L. Weeks later I can trace why a decision made sense at the time.' },
  { name: 'Sample — Sofia L.', role: 'Demo profile', quote: 'Goals with visible progress keep me honest about consistency rather than chasing one lucky day.' },
  { name: 'Sample — Jordan B.', role: 'Demo profile', quote: 'Everything lives in my browser. It opened, it worked, nothing to install.' },
  { name: 'Sample — Chen W.', role: 'Demo profile', quote: 'Reviewing the calendar view at month-end shows me my discipline, not just my results.' },
  { name: 'Sample — Nadia F.', role: 'Demo profile', quote: 'The journal is where my process lives now. The dashboard is just where the numbers report back.' },
  { name: 'Sample — Leo G.', role: 'Demo profile', quote: 'Cutting the CSV template out, importing a back-test, comparing behavior across weeks — all one tool.' },
  { name: 'Sample — Ruth D.', role: 'Demo profile', quote: 'I stopped guessing which mistakes were costly. The numbers separate feeling from outcome.' },
  { name: 'Sample — Omar A.', role: 'Demo profile', quote: 'Position sizing before entry, outcome after. Both recorded, both reviewable.' },
  { name: 'Sample — Maren V.', role: 'Demo profile', quote: 'Opening my journal and seeing my rules staring back at me is quietly effective.' },
  { name: 'Sample — Felix N.', role: 'Demo profile', quote: 'The pattern views turned vague frustration into something specific I can work on.' },
  { name: 'Sample — Hana Y.', role: 'Demo profile', quote: 'Three data-organized views — trade logs, calendar, insights — replaced the folder of charts I used to keep.' },
  { name: 'Sample — Viktor P.', role: 'Demo profile', quote: 'Fees and best/worst days computed from my own entries. Reviewing used to take an evening; now it takes minutes.' },
  { name: 'Sample — Alia Z.', role: 'Demo profile', quote: 'I keep the journal even on losing weeks. The trend across entries is what matters.' },
  { name: 'Sample — Ben O.', role: 'Demo profile', quote: 'It found my best day, my worst habit, and the gap between them.' },
  { name: 'Sample — Carla E.', role: 'Demo profile', quote: 'A post-trade note is only useful if it exists. Monovise makes writing one the default.' },
]
