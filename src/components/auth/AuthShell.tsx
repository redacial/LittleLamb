import { Link } from 'react-router-dom'
import { Logo } from '../ui'
import { StickyNote, CheckDoodle } from '../theme'

/**
 * Two-panel auth layout. Left: the form, on clean paper. Right (desktop): a brand-sage band
 * carrying the community line — a local board where Santa Barbara families and sitters find each
 * other — set in the display face, with two small taped notes as the only decoration (Phase 5
 * paper + sticky-note language; text on the band and notes is ll-ink for AA). (No vetting
 * claim — Little Lamb is a listing service; D77.)
 */
/** React 18 has no typed `inert` prop; an empty-string attribute is the HTML boolean. */
const INERT = { inert: '' } as Record<string, string>

export function AuthShell({
  children,
  footer,
}: {
  children: React.ReactNode
  footer?: React.ReactNode
}) {
  return (
    <div className="grid min-h-screen bg-ll-paper lg:grid-cols-[1fr_1.05fr]">
      {/* Skip link — first focusable element, visible only on keyboard focus (WCAG 2.4.1). */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ll-ink focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ll-paper"
      >
        Skip to content
      </a>
      <div className="flex flex-col px-6 py-8 sm:px-10">
        <header>
          <Link to="/" className="inline-flex w-fit rounded-full">
            <Logo />
          </Link>
        </header>
        {/* WCAG 1.3.1: the form is the page's main landmark (was un-landmarked content). */}
        <main id="main" className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          {children}
        </main>
        {footer && <footer className="mx-auto w-full max-w-sm text-sm text-ll-ink">{footer}</footer>}
      </div>

      <aside className="relative hidden overflow-hidden bg-ll-brand-sage lg:block">
        <div className="relative flex h-full flex-col justify-between p-12 text-ll-ink">
          <p className="eyebrow font-mono text-ll-ink">Santa Barbara childcare</p>
          <div>
            <p className="font-display text-display-md leading-tight text-ll-ink">
              It takes a village. Find yours.
            </p>
            <p className="mt-6 max-w-prose text-ll-ink">
              Little Lamb is a local board where Santa Barbara families and sitters find each
              other — the kind of sitter you'd hear about from a friend, with the calendar built in.
            </p>
            {/* Decorative. `inert` (not just aria-hidden) so the tilt-hover notes can't take keyboard
                focus either — aria-hidden on focusable content fails WCAG 4.1.2. */}
            <div className="mt-10 flex flex-wrap gap-6" aria-hidden {...INERT}>
              <StickyNote tone="butter" rotate={-3} className="w-48 !p-4">
                <p className="flex items-center gap-2 font-display text-[1.35rem] leading-[1.05]">
                  <CheckDoodle className="h-5 w-5 shrink-0 text-ll-brand-sage-ink" />
                  Post a job
                </p>
              </StickyNote>
              <StickyNote tone="blush" rotate={2.5} className="mt-4 w-48 !p-4">
                <p className="flex items-center gap-2 font-display text-[1.35rem] leading-[1.05]">
                  <CheckDoodle className="h-5 w-5 shrink-0 text-ll-brand-sage-ink" />
                  Book directly
                </p>
              </StickyNote>
            </div>
          </div>
          <p className="text-sm text-ll-ink">Founded at Westmont College · littlelambnannies.com</p>
        </div>
      </aside>
    </div>
  )
}
