import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { FirebaseError } from 'firebase/app'
import { useAuth } from '../../context/AuthContext'
import { createAccount, signInWithGoogle } from '../../lib/auth'
import { homeRouteFor } from '../../lib/routing'
import {
  friendlyAuthError,
  isValidEmail,
  passwordError,
  cleanLine,
  cleanPhone,
} from '../../lib/sanitize'
import { useReferralCapture, clearCapturedReferral } from '../../hooks/useReferralCapture'
import { RoleToggle, type SignupRole } from '../../components/auth/RoleToggle'
import { GoogleButton } from '../../components/auth/GoogleButton'
import { Button, Input, Select } from '../../components/ui'
import { StickyNote, CheckDoodle } from '../../components/theme'
import type { ReferralSource } from '../../types'
import { PublicShell } from './PublicShell'

/**
 * "/apply" — the combined application + account-creation form (CLAUDE.md §2.1 family /
 * §2.2 nanny). This is the real form the homepage "Get started" points to: it creates the
 * account in the pending state via createAccount(), then the existing auth redirect carries
 * the user to their holding page.
 *
 * Account creation ONLY (2026-11-28). Everything the setup wizard asks — children, notes and
 * phone for families; experience and a personal statement for sitters — is asked there, not
 * here, so nobody answers the same question twice. Sitters keep Phone because their wizard
 * never asks for it. createAccount() still accepts the legacy application answers (older
 * accounts carry them and the admin view reads them); this form simply no longer sends any.
 *
 * Theming: paper + sticky notes, matching the marketing HomePage (D77). Inputs stay
 * straight-bordered — wobble is marketing-only per DESIGN_SYSTEM.md.
 */
const SOURCE_OPTIONS: { value: ReferralSource; label: string }[] = [
  { value: 'google', label: 'Google' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'friend', label: 'A friend' },
  { value: 'other', label: 'Other' },
]

export function ApplicationPage() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const referralCode = useReferralCapture()
  const [searchParams] = useSearchParams()

  const initialRole: SignupRole = searchParams.get('role') === 'nanny' ? 'nanny' : 'family'
  const [role, setRole] = useState<SignupRole>(initialRole)

  // Shared fields
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [source, setSource] = useState<'' | ReferralSource>('')

  const [agreedToTerms, setAgreedToTerms] = useState(false)

  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (user && profile) navigate(homeRouteFor(profile), { replace: true })
  }, [user, profile, navigate])

  if (user && profile) return <Navigate to={homeRouteFor(profile)} replace />

  // Suppress the "How did you find us?" dropdown when a referral link was captured —
  // attribution is already known. Otherwise the selected source (or null) is sent.
  const showSourceDropdown = !referralCode
  const referralSource: ReferralSource | null = referralCode
    ? 'referral_link'
    : source === ''
      ? null
      : source

  /**
   * The Terms acknowledgment is a required, affirmative step (D77 / business plan): Little Lamb
   * is a job-LISTING service, so a family must actively accept that THEY choose, vet, and hire
   * sitters before any account is created. Both signup paths run this first. Returns false (and
   * surfaces the reason) when the box is unticked, so neither createAccount nor signInWithGoogle
   * fires without an acceptance to record.
   */
  function termsBlock(): boolean {
    if (!agreedToTerms) {
      setError('Please accept the Terms of Service to continue.')
      return true
    }
    return false
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (termsBlock()) return

    const name = cleanLine(fullName, 80)
    const cleanedPhone = cleanPhone(phone)
    if (name.length < 2) return setError('Please enter your full name.')
    if (!isValidEmail(email)) return setError('Please enter a valid email address.')
    const pwErr = passwordError(password)
    if (pwErr) return setError(pwErr)

    setBusy(true)
    try {
      await createAccount({
        email: email.trim().toLowerCase(),
        password,
        fullName: name,
        // Families give their phone in the wizard's contact step; only sitters give it here.
        phone: role === 'nanny' ? cleanedPhone : '',
        role,
        referredBy: referralCode,
        referralSource,
      })
      clearCapturedReferral()
      // Redirect handled by the effect once the new profile snapshot arrives.
    } catch (err) {
      setError(err instanceof FirebaseError ? friendlyAuthError(err.code) : 'Something went wrong.')
      setBusy(false)
    }
  }

  async function handleGoogle() {
    setError(null)
    if (termsBlock()) return
    setBusy(true)
    try {
      await signInWithGoogle(role, {
        referredBy: referralCode,
        referralSource,
      })
      clearCapturedReferral()
    } catch (err) {
      setError(err instanceof FirebaseError ? friendlyAuthError(err.code) : 'Something went wrong.')
      setBusy(false)
    }
  }

  const isFamily = role === 'family'

  return (
    <PublicShell>
      <section className="relative overflow-hidden bg-ll-paper">
        <div className="mx-auto grid max-w-6xl items-start gap-12 px-5 py-12 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:py-16">
          <aside className="lg:sticky lg:top-24">
            <p className="eyebrow">{isFamily ? 'Join as a family' : 'Join as a sitter'}</p>
            <h1 className="mt-3 font-display text-display-lg leading-[0.95] text-ll-ink">
              {isFamily ? 'Find a sitter you trust' : 'Join the sitter board'}
            </h1>
            <p className="mt-4 max-w-md text-body-md text-ll-warm-gray">
              {isFamily
                ? 'Make your account here. Next, a short setup tells sitters about your family.'
                : 'Make your free account here. Next, a short setup builds the profile families see.'}
            </p>

            {/* Taped sticky notes — the same paper language as the homepage hero. */}
            <ul className="relative mt-10 hidden max-w-sm gap-6 lg:grid">
              {(isFamily
                ? [
                    { tone: 'butter' as const, rotate: -3, text: 'First two bookings free' },
                    { tone: 'sage' as const, rotate: 2, text: 'Browse local sitter profiles' },
                    { tone: 'blush' as const, rotate: -1.5, text: 'No commitment to join' },
                  ]
                : [
                    { tone: 'butter' as const, rotate: -3, text: 'Always free for sitters' },
                    { tone: 'sage' as const, rotate: 2, text: 'Set your own hours' },
                    { tone: 'blush' as const, rotate: -1.5, text: 'Keep what you earn' },
                  ]
              ).map((n, i) => (
                <StickyNote
                  key={n.text}
                  as="li"
                  tone={n.tone}
                  rotate={n.rotate}
                  className={i % 2 ? 'ml-10 !p-4' : '!p-4'}
                >
                  <p className="flex items-center gap-2 font-display text-[1.45rem] leading-[1.05]">
                    <CheckDoodle className="h-5 w-5 shrink-0 text-ll-brand-sage-ink" />
                    {n.text}
                  </p>
                </StickyNote>
              ))}
            </ul>

            {/* Mobile: the same three points as a compact list (notes are desktop-only). */}
            <ul className="mt-6 space-y-3 lg:hidden">
              {(isFamily
                ? ['First two bookings free', 'Browse local sitter profiles', 'No commitment to join']
                : ['Always free for sitters', 'Set your own hours', 'Keep what you earn']
              ).map((line) => (
                <li key={line} className="flex gap-2.5 text-sm text-ll-warm-gray">
                  <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-ll-sage-deep" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </aside>

          {/* The form — clean, straight-bordered inputs, tilt only on the submit card */}
          <div>
            {referralCode && (
              <p
                role="status"
                className="mb-6 rounded-ll-input border-1.5 border-ll-sage-light bg-ll-sage-light px-3 py-2 text-center text-sm text-ll-sage-deep"
              >
                You were referred. Welcome! We will note who sent you.
              </p>
            )}

            <div className="mx-auto max-w-xs">
              <RoleToggle value={role} onChange={setRole} />
            </div>

            <form onSubmit={handleSubmit} className="mt-8 space-y-4" noValidate>
              <Input
                label="Full name"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
              <Input
                label="Email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              {!isFamily && (
                <Input
                  label="Phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              )}
              <Input
                label="Password"
                type="password"
                autoComplete="new-password"
                hint="At least 8 characters, with a letter and a number."
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />

              {showSourceDropdown && (
                <Select
                  label="How did you find us? (optional)"
                  value={source}
                  onChange={(e) => setSource(e.target.value as '' | ReferralSource)}
                >
                  <option value="">Select one...</option>
                  {SOURCE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              )}

              {/* Affirmative Terms acknowledgment (D77 / business plan). Little Lamb is a job
                  LISTING service, not an agency — this is the family actively accepting that
                  THEY choose, vet, and hire sitters. Required: both signup paths are gated on
                  it, so a passive "by signing up you agree" line won't do. The label text that
                  follows "I'm responsible for choosing…" is the checkbox's accessible name. */}
              <label className="flex cursor-pointer items-start gap-3 rounded-ll-input border-1.5 border-ll-sand bg-ll-sand/50 p-3.5">
                <input
                  type="checkbox"
                  checked={agreedToTerms}
                  onChange={(e) => setAgreedToTerms(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 rounded accent-ll-sage-deep"
                />
                <span className="text-sm text-ll-warm-gray">
                  {isFamily
                    ? 'I understand Little Lamb is a listing service, not an agency, and that I’m responsible for choosing, interviewing, and hiring my own sitter. '
                    : 'I understand Little Lamb is a listing service, not an agency, and that I’m responsible for choosing which families I work with. '}
                  I agree to the{' '}
                  <Link to="/terms" className="text-ll-sage-deep underline-offset-2 hover:underline">
                    Terms of Service
                  </Link>
                  .
                </span>
              </label>

              {error && (
                <p role="alert" className="text-sm font-semibold text-red-600">
                  {error}
                </p>
              )}

              <Button type="submit" className="w-full" loading={busy}>
                {isFamily ? 'Create account' : 'Create sitter account'}
              </Button>
            </form>

            <div className="my-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-wide text-ll-warm-gray">
              <span className="h-px flex-1 bg-ll-ink/10" />
              or
              <span className="h-px flex-1 bg-ll-ink/10" />
            </div>

            <GoogleButton onClick={handleGoogle} loading={busy} label="Continue with Google" />

            <p className="mt-6 text-center text-sm text-ll-warm-gray">
              Next up: a few quick setup steps, then you’re in.
            </p>
          </div>
        </div>
      </section>
    </PublicShell>
  )
}

/* ---------------------------------------------------------------------- Icons */
function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" aria-hidden>
      <path d="M3 8.5l3 3 7-7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
