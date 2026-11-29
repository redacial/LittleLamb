import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { PublicShell } from './PublicShell'
import { LambMark } from '../../components/ui'
import {
  DrawnUnderline,
  StickyNote,
  CheckDoodle,
  ArrowDoodle,
  HeartDoodle,
  type NoteTone,
} from '../../components/theme'
import { useButtonHover } from '../../lib/motion'
import { cn } from '../../lib/cn'

/**
 * "/for-families" intermediate info page (CLAUDE.md §1.2). Reached from the homepage
 * "Get started" path. Explains how the listing service works and what's included before
 * sending families into /apply. Little Lamb is a job-listing service, NOT an agency — it
 * does not vet, screen, interview, or verify sitters; families choose and hire their own
 * (D77 + the business-plan legal copy rules).
 *
 * Theming: the paper + sticky-note language of the HomePage (Phase 5). Paper hero with taped
 * notes around the lamb, a sand wash for the steps, a two-note ledger for what is / isn't
 * included, and a terra brand band for the close. Text on notes and bands is always ll-ink.
 */
export function FamilyInfoPage() {
  return (
    <PublicShell>
      <Hero />
      <HowItWorks />
      <Included />
      <BottomCTA />
    </PublicShell>
  )
}

/* --------------------------------------------------------------- Shared bits */
function PrimaryButton({ to, children }: { to: string; children: ReactNode }) {
  const btnHover = useButtonHover()
  return (
    <motion.div {...btnHover} className="inline-block">
      <Link
        to={to}
        className="inline-flex h-12 items-center rounded-full bg-ll-brand-terra-ink px-7 text-base font-medium text-white shadow-[-4px_4px_0_0_rgba(169,87,58,0.25)] transition-colors hover:bg-ll-ink"
      >
        {children}
      </Link>
    </motion.div>
  )
}

function Kicker({ children, center }: { children: ReactNode; center?: boolean }) {
  return (
    <p className={cn('font-display text-2xl leading-none text-ll-brand-terra-ink', center && 'text-center')}>
      {children}
    </p>
  )
}

/* ----------------------------------------------------------------------- Hero */
function Hero() {
  const rise = 'motion-safe:animate-spring-in'
  const delay = (i: number) => ({ animationDelay: `${i * 70}ms` })

  return (
    <section className="relative overflow-hidden bg-ll-paper">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:py-24">
        {/* Left — copy */}
        <div>
          <p
            className={cn(
              'inline-flex -rotate-2 items-center gap-2 rounded-full bg-ll-note-sage px-4 py-1.5 font-display text-xl leading-none text-ll-brand-sage-ink',
              rise,
            )}
            style={delay(0)}
          >
            <HeartDoodle className="h-4 w-4" />
            For families
          </p>
          <h1
            className={cn('mt-5 font-display text-display-xl leading-[0.92] text-ll-ink', rise)}
            style={delay(1)}
          >
            How Little Lamb{' '}
            <DrawnUnderline tone="terra">works</DrawnUnderline>
            <br />
            for your family.
          </h1>
          <p className={cn('mt-6 max-w-md text-body-lg text-ll-warm-gray', rise)} style={delay(2)}>
            Finding a sitter shouldn’t mean digging through group chats. Little Lamb is a local
            board where you post what you need, browse sitter profiles, and book directly — you
            choose, interview, and hire your own sitter. Here is exactly how it works.
          </p>

          <div className={cn('mt-8 flex flex-wrap items-center gap-x-6 gap-y-4', rise)} style={delay(3)}>
            <PrimaryButton to="/apply">Get started</PrimaryButton>
            <Link
              to="/for-nannies"
              className="inline-flex items-center gap-1 font-display text-2xl leading-none text-ll-ink hover:underline"
            >
              Are you a nanny? Apply here <ArrowDoodle className="h-5 w-8" />
            </Link>
          </div>

          <p className={cn('mt-4 text-sm text-ll-warm-gray', rise)} style={delay(4)}>
            Your first two bookings are free. Browse anytime, no commitment.
          </p>
        </div>

        {/* Right — the lamb on a sage circle with taped notes stuck around it */}
        <div className={cn('relative mx-auto w-full max-w-sm', rise)} style={delay(2)}>
          <HeroBoard />
        </div>
      </div>
    </section>
  )
}

function HeroBoard() {
  return (
    <div className="relative pb-6 pt-10">
      <div className="mx-auto grid aspect-square w-[80%] place-items-center rounded-full bg-ll-sage-wash">
        <LambMark className="w-[74%]" />
      </div>
      <StickyNote tone="butter" rotate={-4} className="absolute -left-1 top-0 w-36 !p-4 sm:-left-6 sm:w-40">
        <p className="font-display text-[1.45rem] leading-[1.05]">Post a job</p>
      </StickyNote>
      <StickyNote tone="blush" rotate={4} className="absolute -right-1 top-1/3 w-36 !p-4 sm:-right-6 sm:w-40">
        <p className="font-display text-[1.45rem] leading-[1.05]">Book directly</p>
      </StickyNote>
      <StickyNote tone="sage" rotate={-2} className="absolute bottom-0 left-4 w-44 !p-4 sm:left-0">
        <p className="font-display text-[1.45rem] leading-[1.05]">Santa Barbara local</p>
      </StickyNote>
    </div>
  )
}

/* ---------------------------------------------------------------- HowItWorks */
/** How the listing service works: post → browse → book & pay directly. Taped step notes. */
function HowItWorks() {
  const steps: { n: string; title: string; tone: NoteTone; rotate: number; body: string }[] = [
    {
      n: '01',
      title: 'Post what you need',
      tone: 'blush',
      rotate: -2,
      body: 'Share the dates, hours, and any details — a date night, after-school pickups, or last-minute help when plans fall apart. It goes out to local sitters.',
    },
    {
      n: '02',
      title: 'Browse and choose',
      tone: 'butter',
      rotate: 1.5,
      body: 'See sitter profiles with photos, bios, self-reported credentials, and a one-minute intro video. You interview and choose whoever feels right for your family.',
    },
    {
      n: '03',
      title: 'Book and pay directly',
      tone: 'sage',
      rotate: -1,
      body: 'Book inside a sitter’s posted hours, or ask for a time that works. You pay your sitter directly — no money passes through Little Lamb.',
    },
  ]
  return (
    <section className="bg-ll-sand py-16 lg:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Kicker center>How it works</Kicker>
        <h2 className="mt-1 text-center font-display text-display-lg text-ll-ink">
          Three steps to{' '}
          <DrawnUnderline tone="sage">your</DrawnUnderline> sitter
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-body-md text-ll-warm-gray">
          Little Lamb is a local board that connects you with sitters. You choose, interview, and
          hire — we keep the finding simple.
        </p>
        <ol className="mt-14 grid gap-10 sm:grid-cols-3 sm:gap-8">
          {steps.map((s, i) => (
            <StickyNote
              key={s.n}
              as="li"
              tone={s.tone}
              rotate={s.rotate}
              className={cn(i === 1 && 'sm:-mt-5')}
            >
              <span className="font-display text-5xl leading-none text-ll-brand-terra-ink">{s.n}</span>
              <h3 className="mt-2 font-display text-display-sm text-ll-ink">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ll-ink">{s.body}</p>
            </StickyNote>
          ))}
        </ol>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------- Included */
/** What's included vs. what isn't — honest expectations (CLAUDE.md Part 20: wages are direct). */
function Included() {
  const included = [
    'A local board of Santa Barbara sitters and nannies',
    'Real profiles with photos, bios, self-reported credentials, and intro videos',
    'Simple booking. Post a time, choose your sitter, confirm.',
    'Your first two bookings free, then a $150/year subscription',
  ]
  const notIncluded = [
    'Vetting, interviewing, and hiring — you choose and vet your own sitter',
    'Sitter wages. You pay your sitter directly (cash, Venmo, etc.).',
    'Verifying credentials — sitter badges are self-reported, not verified by Little Lamb',
    'Time tracking or clock in / clock out. Hours are between you and your sitter.',
  ]
  return (
    <section className="bg-ll-paper py-16 lg:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Kicker center>What to expect</Kicker>
        <h2 className="mt-1 text-center font-display text-display-lg text-ll-ink">
          What is included, and what is not
        </h2>
        <div className="mt-14 grid gap-10 sm:grid-cols-[1.1fr_0.9fr] sm:gap-8">
          <StickyNote tone="sage" rotate={-1} as="article">
            <h3 className="font-display text-display-sm text-ll-brand-sage-ink">What you get</h3>
            <ul className="mt-4 space-y-3">
              {included.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-ll-ink">
                  <CheckDoodle className="mt-0.5 h-5 w-5 shrink-0 text-ll-brand-sage-ink" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </StickyNote>
          <StickyNote tone="blush" rotate={1.5} as="article" className="sm:mt-6">
            <h3 className="font-display text-display-sm text-ll-ink">Handled off-platform</h3>
            <ul className="mt-4 space-y-3">
              {notIncluded.map((item) => (
                <li key={item} className="flex gap-2.5 text-sm text-ll-ink">
                  <DotIcon className="mt-1.5 h-2 w-2 shrink-0 text-ll-brand-terra-ink" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </StickyNote>
        </div>
        <p className="mx-auto mt-10 max-w-2xl text-center text-sm text-ll-warm-gray">
          We make the part that is hard to do alone — finding local sitters — simple. You stay in
          charge of who you hire, and wages stay direct between you and your sitter.
        </p>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ BottomCTA */
function BottomCTA() {
  return (
    <section className="bg-ll-brand-terra py-20 lg:py-24">
      <div className="mx-auto max-w-3xl px-5 sm:px-8">
        <StickyNote tone="butter" rotate={-1} className="text-center sm:!p-12">
          <LambMark className="mx-auto mb-4 h-12 w-24" />
          <h2 className="mx-auto max-w-xl font-display text-display-lg text-ll-ink">
            Ready to find your next sitter?
          </h2>
          <p className="mx-auto mt-3 max-w-md text-body-md text-ll-ink">
            Tell us a little about your family and you’re in — your first two bookings are free.
          </p>
          <div className="mt-8">
            <PrimaryButton to="/apply">Apply now</PrimaryButton>
          </div>
        </StickyNote>
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------------- Icons */
function DotIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 8 8" className={className} fill="currentColor" aria-hidden>
      <circle cx="4" cy="4" r="4" />
    </svg>
  )
}
