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
 * "/for-nannies" info page (CLAUDE.md §1.3 / nanny flow §1.2). Distinct from the family
 * page: it speaks to sitters about joining the board, walks through the sign-up → profile →
 * set-hours → get-booked path (no approval gate — Little Lamb is a listing service, not an
 * agency; D77), and describes the platform (profile, availability, bookings, never charged).
 * Sends them to /apply?role=nanny.
 *
 * Theming: the paper + sticky-note language of the HomePage (Phase 5). Art-left paper hero
 * with taped notes, benefit notes on a sand wash, a staircase of step notes on paper, a compact
 * platform grid on the sage wash, and a sage brand band for the close. Text on notes and bands
 * is always ll-ink.
 */
export function NannyInfoPage() {
  return (
    <PublicShell>
      <Hero />
      <Benefits />
      <Process />
      <LifeOnPlatform />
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

function Kicker({ children }: { children: ReactNode }) {
  return (
    <p className="text-center font-display text-2xl leading-none text-ll-brand-terra-ink">{children}</p>
  )
}

/* ----------------------------------------------------------------------- Hero */
function Hero() {
  const rise = 'motion-safe:animate-spring-in'
  const delay = (i: number) => ({ animationDelay: `${i * 70}ms` })

  return (
    <section className="relative overflow-hidden bg-ll-paper">
      {/* Art-left / copy-right inverts the family hero, keeping sections distinct. */}
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[0.95fr_1.05fr] lg:py-24">
        {/* Left — the lamb on a sage circle with taped notes */}
        <div className={cn('relative order-2 mx-auto w-full max-w-sm lg:order-1', rise)} style={delay(2)}>
          <HeroBoard />
        </div>

        {/* Right — copy */}
        <div className="order-1 lg:order-2">
          <p
            className={cn(
              'inline-flex -rotate-2 items-center gap-2 rounded-full bg-ll-note-blush px-4 py-1.5 font-display text-xl leading-none text-ll-brand-terra-ink',
              rise,
            )}
            style={delay(0)}
          >
            <HeartDoodle className="h-4 w-4" />
            For nannies, Santa Barbara
          </p>
          <h1
            className={cn('mt-5 font-display text-display-xl leading-[0.92] text-ll-ink', rise)}
            style={delay(1)}
          >
            Do work you{' '}
            <DrawnUnderline tone="sage">love</DrawnUnderline>,
            <br />
            for families who value you.
          </h1>
          <p className={cn('mt-6 max-w-md text-body-lg text-ll-warm-gray', rise)} style={delay(2)}>
            Little Lamb is a local board of Santa Barbara sitters and nannies. Build a profile, set
            your own hours, and let families find and book you — so you can focus on the kids, not
            on chasing leads.
          </p>

          <div className={cn('mt-8 flex flex-wrap items-center gap-x-6 gap-y-4', rise)} style={delay(3)}>
            <PrimaryButton to="/apply?role=nanny">Apply now</PrimaryButton>
            <Link
              to="/for-families"
              className="inline-flex items-center gap-1 font-display text-2xl leading-none text-ll-ink hover:underline"
            >
              Looking for childcare? See how it works <ArrowDoodle className="h-5 w-8 shrink-0" />
            </Link>
          </div>

          <p className={cn('mt-4 text-sm text-ll-warm-gray', rise)} style={delay(4)}>
            Always free for nannies. Set your own hours. Keep what you earn.
          </p>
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
      <StickyNote tone="sage" rotate={-4} className="absolute -left-1 top-0 w-36 !p-4 sm:-left-6 sm:w-40">
        <p className="font-display text-[1.45rem] leading-[1.05]">Loved locally ♡</p>
      </StickyNote>
      <StickyNote tone="butter" rotate={3} className="absolute -right-1 top-1/3 w-36 !p-4 sm:-right-6 sm:w-40">
        <p className="font-display text-[1.45rem] leading-[1.05]">Never charged a fee</p>
      </StickyNote>
      <StickyNote tone="blush" rotate={-2} className="absolute bottom-0 left-4 w-44 !p-4 sm:left-0">
        <p className="font-display text-[1.45rem] leading-[1.05]">You set your hours</p>
      </StickyNote>
    </div>
  )
}

/* --------------------------------------------------------------------- Benefits */
function Benefits() {
  const benefits: { title: string; tone: NoteTone; rotate: number; body: string }[] = [
    {
      title: 'Families who come to you',
      tone: 'butter',
      rotate: -1.5,
      body: 'Families browse the board and book inside your hours, so the right jobs come to you instead of you chasing leads across group chats.',
    },
    {
      title: 'You set your own hours',
      tone: 'sage',
      rotate: 1.5,
      body: 'Open the days and times that work for your life. Families can only book within the availability you choose. You are never on the hook for hours you did not offer.',
    },
    {
      title: 'You are never charged',
      tone: 'blush',
      rotate: 1,
      body: 'Joining and using Little Lamb is always free for sitters. No membership fees, no cut of your wages. Families pay you directly.',
    },
    {
      title: 'A profile that shows your best',
      tone: 'butter',
      rotate: -1,
      body: 'A real photo, your bio, your credential badges, and a one-minute intro video let families meet the real you before they book.',
    },
  ]
  return (
    <section className="bg-ll-sand py-16 lg:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Kicker>Why join</Kicker>
        <h2 className="mt-1 text-center font-display text-display-lg text-ll-ink">
          A network worth being{' '}
          <DrawnUnderline tone="terra">part of</DrawnUnderline>
        </h2>
        <div className="mt-14 grid gap-10 sm:grid-cols-2 sm:gap-8">
          {benefits.map((b, i) => (
            <StickyNote
              key={b.title}
              as="article"
              tone={b.tone}
              rotate={b.rotate}
              // odd notes drop a touch for editorial rhythm (breaks the flat grid)
              className={cn(i % 2 === 1 && 'sm:mt-4')}
            >
              <h3 className="font-display text-display-sm text-ll-ink">{b.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ll-ink">{b.body}</p>
            </StickyNote>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------------- Process */
/** How joining works: sign up → build a profile → set hours → get booked. No approval gate. */
function Process() {
  const steps: { n: string; title: string; tone: NoteTone; rotate: number; body: string }[] = [
    {
      n: '01',
      title: 'Sign up',
      tone: 'blush',
      rotate: -2,
      body: 'Create a free account in a few minutes. Anyone in the Santa Barbara area can join as a sitter.',
    },
    {
      n: '02',
      title: 'Build your profile',
      tone: 'butter',
      rotate: 1.5,
      body: 'Add a photo, a short bio, a one-minute intro video, and any credentials you hold (TrustLine, CPR, references) — shown to families as self-reported.',
    },
    {
      n: '03',
      title: 'Set your hours',
      tone: 'sage',
      rotate: -1,
      body: 'Open the days and times that work for you. Families can only book inside the availability you choose.',
    },
    {
      n: '04',
      title: 'Get booked',
      tone: 'blush',
      rotate: 2,
      body: 'Your profile goes on the board and families book you directly. They pay you directly too — Little Lamb never takes a cut.',
    },
  ]
  // Staircase: each step sits a little lower than the last on wide screens.
  const stair = ['', 'lg:mt-3', 'lg:mt-6', 'lg:mt-9']
  return (
    <section className="bg-ll-paper py-16 lg:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Kicker>How joining works</Kicker>
        <h2 className="mt-1 text-center font-display text-display-lg text-ll-ink">
          From sign-up to your first booking
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-body-md text-ll-warm-gray">
          No gatekeeping. Build your profile, set your hours, and you’re on the board.
        </p>
        <ol className="mt-14 grid gap-10 sm:grid-cols-2 sm:gap-8 lg:grid-cols-4">
          {steps.map((s, i) => (
            <StickyNote key={s.n} as="li" tone={s.tone} rotate={s.rotate} className={stair[i]}>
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

/* ----------------------------------------------------------------- LifeOnPlatform */
/** What the platform is like once you've joined. Compact paper cards on the sage wash. */
function LifeOnPlatform() {
  const items = [
    { label: 'Your profile', body: 'Photo, bio, badges, and a one-minute intro that families see first.' },
    { label: 'Your availability', body: 'Set recurring weekly hours. Families only book inside the slots you open.' },
    { label: 'Your bookings', body: 'Accept requests that fit your schedule, or pick up open ones nearby.' },
    { label: 'Your pay', body: 'Families pay you directly. You are never charged, so you keep what you earn.' },
  ]
  return (
    <section className="bg-ll-sage-wash py-16 lg:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Kicker>Once you are in</Kicker>
        <h2 className="mt-1 text-center font-display text-display-lg text-ll-ink">
          What the platform is like
        </h2>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((it) => (
            <li key={it.label} className="rounded-ll-card bg-ll-paper p-5 shadow-soft">
              <p className="flex items-center gap-2 font-mono text-mono-sm font-medium text-ll-brand-sage-ink">
                <CheckDoodle className="h-4 w-4 shrink-0" />
                {it.label}
              </p>
              <p className="mt-2 text-sm text-ll-ink">{it.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ BottomCTA */
function BottomCTA() {
  return (
    <section className="bg-ll-brand-sage py-20 lg:py-24">
      <div className="mx-auto max-w-3xl px-5 sm:px-8">
        <StickyNote tone="butter" rotate={1} className="text-center sm:!p-12">
          <LambMark className="mx-auto mb-4 h-12 w-24" />
          <h2 className="mx-auto max-w-xl font-display text-display-lg text-ll-ink">
            Ready to join the Santa Barbara board?
          </h2>
          <p className="mx-auto mt-3 max-w-md text-body-md text-ll-ink">
            Sign up in a few minutes, build your profile, and set the hours that work for you.
          </p>
          <div className="mt-8">
            <PrimaryButton to="/apply?role=nanny">Apply now</PrimaryButton>
          </div>
        </StickyNote>
      </div>
    </section>
  )
}
