import React from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Menu, X } from 'lucide-react'

const SECTION_LINKS = [
  { label: 'How it works', hash: '#how-it-works' },
  { label: 'Features', hash: '#features' },
  { label: 'Pricing', hash: '#pricing' },
  { label: 'FAQ', hash: '#faq' },
]

/**
 * Fixed frosted navigation, mirroring the reference's proportions:
 * wordmark left · centered section links · Sign in + primary CTA right.
 * Anchors scroll within the landing page; app links route to real routes.
 */
const LandingNav: React.FC = () => {
  const [open, setOpen] = React.useState(false)
  const location = useLocation()
  const menuRef = React.useRef<HTMLDivElement>(null)

  // Ask the landing page for a smooth scroll instead of the browser default
  // jump (hash navigation only smooth-scrolls when it is opted in per page).
  const go = (hash: string) => (e: React.MouseEvent) => {
    const target = hash.slice(1)
    const el = document.getElementById(target)
    if (el) {
      e.preventDefault()
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      el.setAttribute('tabindex', '-1')
      el.focus({ preventScroll: true })
      history.replaceState(null, '', hash)
    }
    setOpen(false)
  }

  // Close the mobile menu on route change (e.g. Get started pressed).
  React.useEffect(() => { setOpen(false) }, [location.pathname])

  // Esc closes the mobile menu and returns focus to the toggle (keyboard UX).
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        menuRef.current?.querySelector<HTMLButtonElement>('[aria-controls]')?.focus()
      }
    }
    if (open) {
      document.addEventListener('keydown', onKey)
      return () => document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <header className="landing-nav" ref={menuRef}>
      <nav
        aria-label="Monovise marketing navigation"
        className="mx-auto flex h-[76px] max-w-6xl items-center justify-between px-5 sm:px-8"
      >
        {/* Wordmark: brand-neutral mark + live text, same pairing as the app */}
        <Link to="/" className="flex items-center gap-2.5" aria-label="Monovise home">
          <img
            src="/images/monovies-mark.png"
            alt=""
            aria-hidden="true"
            draggable={false}
            className="h-9 w-auto select-none"
          />
          <span className="text-[19px] font-semibold tracking-tight text-zinc-50">Monovise</span>
        </Link>

        {/* Desktop links */}
        <ul className="hidden items-center gap-9 md:flex">
          {SECTION_LINKS.map(l => (
            <li key={l.hash}>
              <a
                href={l.hash}
                onClick={go(l.hash)}
                className="text-[15.5px] font-medium text-zinc-300 transition-colors hover:text-white"
              >
                {l.label}
              </a>
            </li>
          ))}
        </ul>

        <div className="hidden items-center gap-3 md:flex">
          <Link
            to="/signin"
            className="landing-pill !h-11 !px-5 !text-[15px] hover:!bg-white/10 transition-colors"
          >
            Sign in
          </Link>
          <Link
            to="/dashboard"
            className="landing-cta-primary !h-11 !px-5 !text-[15px]"
            style={{ height: undefined }}
          >
            Get started
          </Link>
        </div>

        {/* Mobile toggle */}
        <button
          type="button"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="landing-mobile-menu"
          onClick={() => setOpen(o => !o)}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/12 bg-white/5 text-zinc-100 hover:bg-white/10 md:hidden"
        >
          {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </nav>

      {/* Mobile menu */}
      {open && (
        <div
          id="landing-mobile-menu"
          className="border-t border-white/8 bg-[#0B0B0E]/95 px-5 pb-6 pt-3 md:hidden"
        >
          <ul className="flex flex-col">
            {SECTION_LINKS.map(l => (
              <li key={l.hash}>
                <a
                  href={l.hash}
                  onClick={go(l.hash)}
                  className="block border-b border-white/6 py-3.5 text-[16px] font-medium text-zinc-200"
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-col gap-3">
            <Link to="/signin" className="landing-cta-ghost justify-center">Sign in</Link>
            <Link to="/dashboard" className="landing-cta-primary justify-center">Get started</Link>
          </div>
        </div>
      )}
    </header>
  )
}

export default LandingNav
