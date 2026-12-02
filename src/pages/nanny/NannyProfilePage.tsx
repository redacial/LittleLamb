import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { useAuth } from '../../context/AuthContext'
import { useNannyProfile, setSmsOptIn } from '../../hooks/useProfile'
import { useBackgroundUpload } from '../../hooks/useBackgroundUpload'
import { uploadProfilePhoto, uploadIntroVideo } from '../../lib/storage'
import { cleanText, cleanLine } from '../../lib/sanitize'
import { SELF_BADGES, badgeLabel } from '../../lib/badges'
import {
  EXPERIENCE_BANDS,
  SPECIALTIES,
  ACTIVITIES,
  APPROACHES,
  LANGUAGES,
  INTERESTS,
  FUN_FACT_PROMPTS,
} from '../../lib/nannyProfileOptions'
import { PageHeader, PageBody } from '../../components/layout/AppLayout'
import { AvailabilityEditor } from '../../components/onboarding/AvailabilityEditor'
import { ChipGroup } from '../../components/onboarding/ChipGroup'
import { Card, CardLabel, Input, Textarea, Button, Avatar, Badge, RateRangeInput, SmsOptIn, UploadStatus } from '../../components/ui'
import { parseRateDollars, validateRateValue, nannyFloorRange } from '../../lib/rates'
import { ReferralCard } from '../../components/ReferralCard'
import { cn } from '../../lib/cn'
import { useChipHover } from '../../lib/motion'
import type { AvailabilityBlock } from '../../types'

const BIO_MAX = 500
const FUN_FACT_MAX = 120

/** Nanny My Profile — editable. Verified badges shown read-only. Completeness indicator. */
export function NannyOwnProfilePage() {
  const { user, profile } = useAuth()
  const uid = user?.uid
  const { profile: nanny, loading, save } = useNannyProfile(uid)

  const [photoURL, setPhotoURL] = useState<string | null>(null)
  const [bio, setBio] = useState('')
  const [funFact, setFunFact] = useState('')
  const [funFactPrompt, setFunFactPrompt] = useState<string[]>([])
  const [experienceBand, setExperienceBand] = useState<string[]>([])
  const [videoURL, setVideoURL] = useState<string | null>(null)
  const [selfBadges, setSelfBadges] = useState<string[]>([])
  const [specialties, setSpecialties] = useState<string[]>([])
  const [activities, setActivities] = useState<string[]>([])
  const [approaches, setApproaches] = useState<string[]>([])
  const [languages, setLanguages] = useState<string[]>([])
  const [interests, setInterests] = useState<string[]>([])
  const [availability, setAvailability] = useState<AvailabilityBlock[]>([])
  // A nanny stores a single FLOOR (the least they'll accept), held internally as {floor, RATE_MAX}.
  const [rate, setRate] = useState('')
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const chipHover = useChipHover()
  // SMS consent lives on users/{uid} (the live AuthContext profile). Unchecked unless she has
  // already opted in — consent is never a default (TCPA).
  const savedSmsOptIn = profile?.smsOptIn === true
  const [smsOptIn, setSmsOptInLocal] = useState(savedSmsOptIn)
  useEffect(() => setSmsOptInLocal(savedSmsOptIn), [savedSmsOptIn])

  useEffect(() => {
    if (!nanny) return
    setPhotoURL(nanny.photoURL ?? null)
    setBio(nanny.bio ?? '')
    setFunFact(nanny.funFact ?? '')
    setFunFactPrompt(nanny.funFactPrompt ? [nanny.funFactPrompt] : [])
    setExperienceBand(nanny.experienceBand ? [nanny.experienceBand] : [])
    setVideoURL(nanny.introVideoURL ?? null)
    setSelfBadges(nanny.selfBadges ?? [])
    setSpecialties(nanny.specialties ?? [])
    setActivities(nanny.activities ?? [])
    setApproaches(nanny.approaches ?? [])
    setLanguages(nanny.languages ?? [])
    setInterests(nanny.interests ?? [])
    setAvailability(nanny.availability ?? [])
    if (nanny.rateRange) {
      // The floor is the bottom of the stored range.
      setRate(String(nanny.rateRange.minCents / 100))
    }
  }, [nanny])

  // Profile completeness — quiet nudge (My Profile only, never the dashboard) per spec.
  const checks = [
    { label: 'Photo', done: !!photoURL },
    { label: 'Experience', done: experienceBand.length > 0 },
    { label: 'About you', done: specialties.length + activities.length + approaches.length + languages.length > 0 },
    { label: 'Fun fact', done: funFact.trim().length > 0 || interests.length > 0 },
    { label: 'Intro video', done: !!videoURL },
    { label: 'Badges', done: selfBadges.length > 0 },
    { label: 'Availability', done: availability.length > 0 },
    { label: 'Rate', done: !!nanny?.rateRange },
  ]
  const complete = checks.filter((c) => c.done).length

  /*
   * Uploads had NO try/catch at all. uploadProfilePhoto rejects for ordinary reasons — a
   * file over the size cap, a storage-rules refusal, a dropped connection — and the
   * rejection went nowhere: the avatar never changed and the page said nothing, so the
   * nanny re-picked the same oversized file over and over.
   *
   * The WIZARD versions of these exact two functions already handled this correctly; only
   * the post-onboarding editor did not. This is that same handling, including surfacing
   * the storage layer's own message ("Image must be under 5MB") rather than a generic
   * failure — the specific message is the one that tells her what to do next.
   */
  // Uploads run in the background (D88): "Save changes" never waits on them, and each saves its
  // own URL when it lands. Errors carry the server's reason (no more bare "storage/unknown").
  const photoUpload = useBackgroundUpload(
    (file, onProgress) => uploadProfilePhoto(uid!, file, onProgress),
    async (url) => {
      setPhotoURL(url)
      await save({ photoURL: url })
    },
  )
  const videoUpload = useBackgroundUpload(
    (file, onProgress) => uploadIntroVideo(uid!, file, onProgress),
    async (url) => {
      setVideoURL(url)
      await save({ introVideoURL: url })
    },
  )

  async function onSave() {
    const badRate = validateRateValue(rate)
    if (badRate) return setError(badRate)
    setError(null)
    const floor = parseRateDollars(rate)
    setBusy(true)
    try {
      await save({
        bio: cleanText(bio, BIO_MAX),
        funFact: cleanLine(funFact, FUN_FACT_MAX),
        funFactPrompt: funFactPrompt[0] ?? '',
        experienceBand: experienceBand[0] ?? '',
        specialties,
        activities,
        approaches,
        languages,
        interests,
        selfBadges,
        availability,
        // Only write when it parses — a cleared rate is left untouched rather than
        // half-written (removing a rate entirely is not yet a supported action).
        ...(floor !== null ? { rateRange: nannyFloorRange(floor) } : {}),
      })
      // Write the consent record only when the choice changed (never re-stamp an unchanged yes).
      if (uid && smsOptIn !== savedSmsOptIn) await setSmsOptIn(uid, smsOptIn)
      setSaved(true)
    } catch {
      // Previously try/finally with no catch: a failed write showed neither "Saved" nor
      // an error, so the click produced no feedback of any kind and she assumed her edits
      // were live. setSaved is deliberately left false so the two signals can never both
      // be absent.
      setError('We couldn’t save your changes. Please check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <PageBody><p className="text-ll-ink">Loading…</p></PageBody>

  return (
    <>
      <PageHeader title="My profile" subtitle="This is what families see when they discover you." />
      <PageBody>
        <div className="max-w-2xl space-y-6">
          <Card surface="butter" interactive>
            <CardLabel className="text-ll-ink">Profile completeness</CardLabel>
            <div className="mt-2 flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/80">
                <div
                  className="h-full rounded-full bg-ll-sage transition-all"
                  style={{ width: `${(complete / checks.length) * 100}%` }}
                />
              </div>
              <span className="font-mono text-mono-sm font-medium text-ll-peri-ink">
                {complete}/{checks.length}
              </span>
            </div>
            <ul className="mt-3 flex flex-wrap gap-2">
              {checks.map((c) => (
                <li
                  key={c.label}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border-1.5 px-2.5 py-1 font-mono text-mono-sm font-medium',
                    c.done
                      ? 'border-ll-peri bg-ll-peri-light text-ll-peri-ink'
                      : 'border-ll-sand bg-white text-ll-ink',
                  )}
                >
                  {c.done ? <CheckMark /> : <EmptyMark />}
                  {c.label}
                </li>
              ))}
            </ul>
          </Card>

          <Card surface="paper">
            <div className="flex items-center gap-4">
              <Avatar name={profile?.fullName ?? 'Nanny'} src={photoUpload.preview ?? photoURL} size="lg" />
              {photoUpload.pct !== null ? (
                <UploadStatus pct={photoUpload.pct} />
              ) : (
                <label className="cursor-pointer text-sm font-bold text-ll-sage-deep hover:underline">
                  Change photo
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && photoUpload.start(e.target.files[0])} />
                </label>
              )}
            </div>
            {photoUpload.error && <p role="alert" className="mt-2 text-sm font-semibold text-red-600">{photoUpload.error}</p>}
            {videoURL && <video src={videoURL} controls className="mt-4 w-full rounded-ll-input bg-ll-sand" />}
            {videoUpload.pct !== null ? (
              <div className="mt-3"><UploadStatus pct={videoUpload.pct} keepTabOpen /></div>
            ) : (
              <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm font-bold text-ll-sage-deep hover:underline">
                {videoURL ? 'Replace intro video' : 'Add intro video'}
                <input type="file" accept="video/*" className="sr-only" onChange={(e) => e.target.files?.[0] && videoUpload.start(e.target.files[0])} />
              </label>
            )}
            {videoUpload.error && <p role="alert" className="mt-2 text-sm font-semibold text-red-600">{videoUpload.error}</p>}
          </Card>

          <Card surface="paper" className="space-y-5">
            <div>
              <CardLabel>Experience</CardLabel>
              <div className="mt-2">
                <ChipGroup options={EXPERIENCE_BANDS} value={experienceBand} onChange={(v) => { setExperienceBand(v); setSaved(false) }} />
              </div>
            </div>
            <div>
              <CardLabel>Bio</CardLabel>
              <div className="mt-2">
                <Textarea label="" aria-label="Bio" maxLength={BIO_MAX} hint={`${bio.length}/${BIO_MAX} — optional`} value={bio} onChange={(e) => { setBio(e.target.value); setSaved(false) }} />
              </div>
            </div>
            <div>
              <CardLabel>Fun fact</CardLabel>
              <p className="mb-2 mt-1 text-sm text-ll-ink">Pick a prompt and finish the line — optional, but it helps families get to know you.</p>
              <ChipGroup options={FUN_FACT_PROMPTS.map((p) => ({ id: p.id, label: p.label }))} value={funFactPrompt} onChange={(v) => { setFunFactPrompt(v); setSaved(false) }} idPrefix="prompt-" />
              {funFactPrompt[0] && (
                <div className="mt-3">
                  <Input
                    label={FUN_FACT_PROMPTS.find((p) => p.id === funFactPrompt[0])?.lead ?? 'My answer'}
                    placeholder={FUN_FACT_PROMPTS.find((p) => p.id === funFactPrompt[0])?.placeholder}
                    maxLength={FUN_FACT_MAX}
                    value={funFact}
                    onChange={(e) => { setFunFact(e.target.value); setSaved(false) }}
                  />
                </div>
              )}
            </div>
          </Card>

          <Card surface="paper" className="space-y-5">
            <CardLabel>About you</CardLabel>
            <div>
              <p className="label mb-2 text-ll-ink">I’m great with</p>
              <ChipGroup options={SPECIALTIES} value={specialties} onChange={(v) => { setSpecialties(v); setSaved(false) }} multiple idPrefix="spec-" />
            </div>
            <div>
              <p className="label mb-2 text-ll-ink">Activities I bring</p>
              <ChipGroup options={ACTIVITIES} value={activities} onChange={(v) => { setActivities(v); setSaved(false) }} multiple idPrefix="act-" />
            </div>
            <div>
              <p className="label mb-2 text-ll-ink">My approach</p>
              <ChipGroup options={APPROACHES} value={approaches} onChange={(v) => { setApproaches(v); setSaved(false) }} multiple idPrefix="appr-" />
            </div>
            <div>
              <p className="label mb-2 text-ll-ink">Languages I speak</p>
              <ChipGroup options={LANGUAGES} value={languages} onChange={(v) => { setLanguages(v); setSaved(false) }} multiple idPrefix="lang-" />
            </div>
            <div>
              <p className="label mb-2 text-ll-ink">A few things you love</p>
              <ChipGroup options={INTERESTS} value={interests} onChange={(v) => { setInterests(v); setSaved(false) }} multiple idPrefix="interest-" />
            </div>
          </Card>

          <Card surface="paper">
            <CardLabel>Self-reported badges</CardLabel>
            <div className="mt-2 flex flex-wrap gap-2">
              {SELF_BADGES.map((b) => {
                const on = selfBadges.includes(b.id)
                return (
                  <motion.button
                    key={b.id}
                    type="button"
                    aria-pressed={on}
                    {...chipHover}
                    onClick={() => { setSelfBadges((s) => (on ? s.filter((x) => x !== b.id) : [...s, b.id])); setSaved(false) }}
                    className={cn(
                      'rounded-full border-1.5 px-3 py-1.5 font-mono text-mono-sm font-medium transition-colors',
                      on ? 'bg-ll-sage-light text-ll-sage-deep border-ll-sage' : 'bg-white text-ll-ink border-ll-sand',
                    )}
                  >
                    {b.label}
                  </motion.button>
                )
              })}
            </div>
            <CardLabel className="mt-4">Credentials</CardLabel>
            <div className="mt-2 flex flex-wrap gap-2">
              {(nanny?.verifiedBadges ?? []).length === 0 ? (
                <p className="text-sm text-ll-ink">
                  Credentials like TrustLine, CPR, or First Aid you hold. Shown to families as
                  self-reported — not verified by Little Lamb.
                </p>
              ) : (
                nanny!.verifiedBadges.map((b) => <Badge key={b} label={badgeLabel(b)} type="verified" size="sm" />)
              )}
            </div>
          </Card>

          <Card surface="paper">
            <CardLabel>Weekly availability</CardLabel>
            <div className="mt-3">
              <AvailabilityEditor value={availability} onChange={(v) => { setAvailability(v); setSaved(false) }} />
            </div>
          </Card>

          <Card surface="paper">
            <CardLabel>Your rate</CardLabel>
            <div className="mt-3">
              <RateRangeInput
                role="nanny"
                value={rate}
                onChange={(v) => { setRate(v); setSaved(false) }}
              />
            </div>
          </Card>

          {/* Sitters give their phone at signup (users/{uid}.phone); this shows the number booking
              texts would go to, next to the consent box for them. Never shown to families. */}
          <Card surface="paper" className="space-y-3">
            <CardLabel>Contact</CardLabel>
            <p className="text-sm text-ll-ink">
              Phone{' '}
              {profile?.phone ? (
                <span className="font-mono text-mono-sm font-medium">{profile.phone}</span>
              ) : (
                <span>— none on file</span>
              )}
            </p>
            <SmsOptIn checked={smsOptIn} onChange={(v) => { setSmsOptInLocal(v); setSaved(false) }} />
          </Card>

          {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}

          <div className="flex items-center gap-3">
            <Button onClick={onSave} loading={busy}>Save changes</Button>
            {saved && (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ll-sage-deep">
                <CheckMark />
                Saved
              </span>
            )}
          </div>

          {profile?.referralCode && <ReferralCard code={profile.referralCode} />}
        </div>
      </PageBody>
    </>
  )
}

function CheckMark() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <path d="M3 8.5 6.5 12 13 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function EmptyMark() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <circle cx="8" cy="8" r="5" />
    </svg>
  )
}
