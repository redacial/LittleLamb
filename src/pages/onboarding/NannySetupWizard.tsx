import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useAuth } from '../../context/AuthContext'
import { useNannyProfile, completeWizard, resumeStep, ratePatchValue } from '../../hooks/useProfile'
import { uploadProfilePhoto, uploadIntroVideo } from '../../lib/storage'
import { cleanText, cleanLine } from '../../lib/sanitize'
import { SELF_BADGES } from '../../lib/badges'
import {
  EXPERIENCE_BANDS,
  SPECIALTIES,
  ACTIVITIES,
  APPROACHES,
  LANGUAGES,
  INTERESTS,
  FUN_FACT_PROMPTS,
} from '../../lib/nannyProfileOptions'
import { WizardShell } from '../../components/onboarding/WizardShell'
import { ChipGroup } from '../../components/onboarding/ChipGroup'
import { AvailabilityEditor } from '../../components/onboarding/AvailabilityEditor'
import { useSpring, useChipHover } from '../../lib/motion'
import { Button, Input, Textarea, Avatar, Badge, RateRangeInput } from '../../components/ui'
import { validateRateValue } from '../../lib/rates'
import { cn } from '../../lib/cn'
import type { AvailabilityBlock, NannyProfile } from '../../types'

// 'Your rate' is appended LAST so the existing step indices (0-3) are untouched — the
// steps are hardcoded integers throughout, and renumbering them is where bugs hide.
const STEPS = ['Photo & bio', 'Intro video', 'Badges', 'Availability', 'Your rate']
const BIO_MAX = 500
const FUN_FACT_MAX = 120

export function NannySetupWizard() {
  const { user, profile } = useAuth()
  const uid = user?.uid
  const navigate = useNavigate()
  const { profile: nanny, loading, save } = useNannyProfile(uid)

  const [step, setStep] = useState(0)
  // Adopted exactly ONCE, on first hydration — see the matching note in FamilySetupWizard.
  const [resumed, setResumed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const stepTransition = useSpring('gentle')
  const chipHover = useChipHover()

  const [photoURL, setPhotoURL] = useState<string | null>(null)
  // Shown instantly from the picked file while the real upload runs; null otherwise.
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [photoPct, setPhotoPct] = useState<number | null>(null)
  const [videoPct, setVideoPct] = useState<number | null>(null)
  const uploading = photoPct !== null || videoPct !== null

  // Uploads run in the background so they never block Continue / Skip (David, 2026-11-30). The one
  // way to lose one is closing the tab mid-upload, so the browser asks first while one is running.
  useEffect(() => {
    if (!uploading) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [uploading])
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
  // A single dollar string — the nanny's floor (least they'll accept). See ratePatchValue.
  const [rate, setRate] = useState('')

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
      // Her floor is the bottom of the stored range.
      setRate(String(nanny.rateRange.minCents / 100))
    } else if (nanny.rateDraft) {
      // A rate she started typing but never completed — hand it back. The single value lives in
      // rateDraft.min (see ratePatchValue).
      setRate(nanny.rateDraft.min)
    }
    if (!resumed) {
      setStep(resumeStep(nanny.wizardStep, STEPS.length))
      setResumed(true)
    }
  }, [nanny, resumed])

  /**
   * Save a patch. Returns whether it succeeded — it does NOT throw. The old rethrow landed
   * in bare `await persist(...)` callers with no catch, becoming an unhandled rejection
   * while the step advanced anyway. See the fuller note in FamilySetupWizard.
   */
  async function persist(patch: Partial<NannyProfile>): Promise<boolean> {
    setError(null)
    setBusy(true)
    try {
      await save(patch)
      return true
    } catch {
      setError('We couldn’t save that. Please try again.')
      return false
    } finally {
      setBusy(false)
    }
  }

  /** Step back, recording the position in the background. See FamilySetupWizard.goBack. */
  function goBack(to: number) {
    setStep(to)
    void persist({ wizardStep: to })
  }

  // Not tied to `busy`: the step buttons stay usable while this runs (see `uploading` above).
  async function onPhoto(file: File) {
    if (!uid) return
    setError(null)
    const preview = URL.createObjectURL?.(file) ?? null
    setPhotoPreview(preview)
    setPhotoPct(0)
    try {
      const url = await uploadProfilePhoto(uid, file, setPhotoPct)
      setPhotoURL(url)
      await save({ photoURL: url })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.')
    } finally {
      setPhotoPreview(null)
      setPhotoPct(null)
      if (preview) URL.revokeObjectURL?.(preview)
    }
  }

  async function onVideo(file: File) {
    if (!uid) return
    setError(null)
    setVideoPct(0)
    try {
      const url = await uploadIntroVideo(uid, file, setVideoPct)
      setVideoURL(url)
      await save({ introVideoURL: url })
    } catch (e) {
      setError(e instanceof Error ? `Your video didn’t upload: ${e.message}` : 'Your video didn’t upload.')
    } finally {
      setVideoPct(null)
    }
  }

  async function nextFromBio() {
    // Everything on this step is optional now (lighter signup, D-overhaul): photo, experience band,
    // bio, and the fun fact are all tap-or-skip. A missing photo falls back to avatar initials, so a
    // sitter is never blocked from finishing. (She can add a photo later from My Profile.)
    const cleanBio = cleanText(bio, BIO_MAX)
    const ok = await persist({
      fullName: profile?.fullName ?? '',
      // Only when we have one: a photo still uploading saves itself when it lands (onPhoto), and
      // writing null here could race it and wipe it.
      ...(photoURL ? { photoURL } : {}),
      bio: cleanBio,
      personalStatement: cleanBio,
      // experienceBand is the new selection; keep yearsExperience written (empty) so any legacy
      // reader that still looks at it gets a defined value rather than undefined.
      experienceBand: experienceBand[0] ?? '',
      yearsExperience: nanny?.yearsExperience ?? '',
      funFact: cleanLine(funFact, FUN_FACT_MAX),
      funFactPrompt: funFactPrompt[0] ?? '',
      interests,
      wizardStep: 1,
    })
    if (ok) setStep(1)
  }

  async function nextFromVideo() {
    // The intro video is OPTIONAL (lighter signup, D-overhaul) — a sitter can skip it and add one
    // later from My Profile. If she did upload, onVideo already saved the URL; this records only the
    // position. The step stays in the flow (indices unchanged); it's just no longer a gate.
    void persist({ wizardStep: 2 })
    setStep(2)
  }

  async function nextFromBadges() {
    // The "about you" step — all selections optional, so there's never a validation gate here.
    const ok = await persist({
      specialties,
      activities,
      approaches,
      languages,
      selfBadges,
      wizardStep: 3,
    })
    if (ok) setStep(3)
  }

  async function nextFromAvailability() {
    // Availability is OPTIONAL now (lighter signup, D-overhaul). A sitter with no days set is simply
    // not-yet-bookable — the directory shows her but a family can't land a slot until she adds hours
    // (from My Profile or here later). Better to let her finish and appear than to block setup.
    const ok = await persist({ availability, wizardStep: 4 })
    if (ok) setStep(4)
  }

  async function finish() {
    if (!uid) return
    const invalid = validateRateValue(rate)
    if (invalid) {
      // She can't FINISH on an invalid rate — but what she typed is still hers. Save the draft
      // before refusing, so the correction starts from her number instead of a blank field.
      // Saved via save() directly, not persist(), because persist() clears the error we're about
      // to set.
      await save(ratePatchValue(rate, 'nanny')).catch(() => {})
      return setError(invalid)
    }
    // The rate is OPTIONAL — skipping it leaves the nanny matchable with everyone (rangesOverlap
    // treats a missing range permissively). A valid value is written as a {floor, RATE_MAX}
    // rateRange; an in-progress one is preserved as a draft. This is the LAST step, so anything
    // discarded here is never seen again.
    const ok = await persist({ ...ratePatchValue(rate, 'nanny'), wizardStep: 4 })
    if (!ok) return
    setBusy(true)
    try {
      await completeWizard(uid)
      setDone(true)
    } catch {
      setError('We couldn’t finish setup. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  function toggleBadge(id: string) {
    setSelfBadges((b) => (b.includes(id) ? b.filter((x) => x !== id) : [...b, id]))
  }

  if (loading) return <WizardShell steps={STEPS} current={step}><p>Loading…</p></WizardShell>

  if (done) {
    return (
      <WizardShell steps={STEPS} current={STEPS.length - 1}>
        <h1 className="text-display-md">You’re all set — welcome to Little Lamb</h1>
        <p className="mt-3 text-ll-ink">Your profile is live for families to discover.</p>
        <Button className="mt-6" onClick={() => navigate('/nanny', { replace: true })}>
          Go to your dashboard
        </Button>
      </WizardShell>
    )
  }

  return (
    <WizardShell steps={STEPS} current={step}>
      <AnimatePresence mode="wait">
      {step === 0 && (
        <motion.div
          key="step-0"
          className="space-y-5"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -12 }}
          transition={stepTransition}
        >
          <h1 className="text-display-md">Your photo & experience</h1>
          <div className="flex items-center gap-4">
            <Avatar name={profile?.fullName ?? 'Nanny'} src={photoPreview ?? photoURL} size="lg" />
            {photoPct !== null ? (
              <p role="status" className="text-sm font-bold text-ll-sage-deep">
                Uploading… {photoPct}%
                <span className="block font-normal text-ll-ink">You can keep going while it finishes.</span>
              </p>
            ) : (
              <label className="cursor-pointer text-sm font-bold text-ll-sage-deep hover:underline">
                {photoURL ? 'Change photo' : 'Add a profile photo'}
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && onPhoto(e.target.files[0])} />
              </label>
            )}
          </div>

          <div>
            <p className="label mb-2 text-ll-ink">How long have you cared for children?</p>
            <ChipGroup options={EXPERIENCE_BANDS} value={experienceBand} onChange={setExperienceBand} />
          </div>

          <div>
            <p className="label mb-1 text-ll-ink">A little about you</p>
            <p className="mb-2 text-sm text-ll-ink">Optional — a sentence or two helps families get to know you.</p>
            <Textarea
              label=""
              aria-label="Bio"
              hint={`${bio.length}/${BIO_MAX}`}
              maxLength={BIO_MAX}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
          </div>

          <div>
            <p className="label mb-1 text-ll-ink">Add a fun fact</p>
            <p className="mb-2 text-sm text-ll-ink">Optional, but it helps families get to know you. Pick a prompt, then finish the line.</p>
            <ChipGroup options={FUN_FACT_PROMPTS.map((p) => ({ id: p.id, label: p.label }))} value={funFactPrompt} onChange={setFunFactPrompt} idPrefix="prompt-" />
            {funFactPrompt[0] && (
              <div className="mt-3">
                <Input
                  label={FUN_FACT_PROMPTS.find((p) => p.id === funFactPrompt[0])?.lead ?? 'My answer'}
                  placeholder={FUN_FACT_PROMPTS.find((p) => p.id === funFactPrompt[0])?.placeholder}
                  maxLength={FUN_FACT_MAX}
                  value={funFact}
                  onChange={(e) => setFunFact(e.target.value)}
                />
              </div>
            )}
          </div>

          <div>
            <p className="label mb-2 text-ll-ink">A few things you love</p>
            <ChipGroup options={INTERESTS} value={interests} onChange={setInterests} multiple idPrefix="interest-" />
          </div>

          {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
          <Button onClick={nextFromBio} loading={busy}>Continue</Button>
        </motion.div>
      )}

      {step === 1 && (
        <motion.div
          key="step-1"
          className="space-y-5"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -12 }}
          transition={stepTransition}
        >
          <h1 className="text-display-md">Record a one-minute intro</h1>
          <p className="text-ll-ink">
            Say your name, your years of experience, and a little about yourself. Keep it under a
            minute — families love seeing a friendly face before they book.{' '}
            <span className="font-semibold text-ll-ink">This is optional</span> — you can skip it now
            and add one later from your profile.
          </p>
          {videoURL ? (
            <video src={videoURL} controls className="w-full rounded-ll-card bg-ll-ink/5" />
          ) : (
            <div className="grid place-items-center rounded-ll-card border-1.5 border-dashed border-ll-warm-gray bg-ll-paper p-10 text-center text-ll-ink">
              No video yet
            </div>
          )}
          {videoPct !== null ? (
            <p role="status" className="text-sm font-bold text-ll-sage-deep">
              Uploading… {videoPct}%
              <span className="block font-normal text-ll-ink">
                You can keep going — it’ll finish in the background. Just keep this tab open.
              </span>
            </p>
          ) : (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-ll-sage px-6 py-2.5 font-semibold text-ll-sage-deep hover:bg-ll-sage-mid hover:text-white">
              {videoURL ? 'Replace video' : 'Upload video'}
              <input type="file" accept="video/*" className="sr-only" onChange={(e) => e.target.files?.[0] && onVideo(e.target.files[0])} />
            </label>
          )}
          {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => goBack(0)}>Back</Button>
            {/* The CTA names the optionality: "Skip for now" until a video is uploaded, then
                "Continue". Either way it advances — the video is no longer a gate. */}
            <Button onClick={nextFromVideo} loading={busy}>
              {videoURL || videoPct !== null ? 'Continue' : 'Skip for now'}
            </Button>
          </div>
        </motion.div>
      )}

      {step === 2 && (
        <motion.div
          key="step-2"
          className="space-y-5"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -12 }}
          transition={stepTransition}
        >
          <h1 className="text-display-md">Tell families about you</h1>
          <p className="text-ll-ink">
            Tap whatever fits — it helps families find the right sitter for them. Everything here is optional.
          </p>

          <div>
            <p className="label mb-2 text-ll-ink">I’m great with</p>
            <ChipGroup options={SPECIALTIES} value={specialties} onChange={setSpecialties} multiple idPrefix="spec-" />
          </div>
          <div>
            <p className="label mb-2 text-ll-ink">Activities I bring</p>
            <ChipGroup options={ACTIVITIES} value={activities} onChange={setActivities} multiple idPrefix="act-" />
          </div>
          <div>
            <p className="label mb-2 text-ll-ink">My approach</p>
            <ChipGroup options={APPROACHES} value={approaches} onChange={setApproaches} multiple idPrefix="appr-" />
          </div>
          <div>
            <p className="label mb-2 text-ll-ink">Languages I speak</p>
            <ChipGroup options={LANGUAGES} value={languages} onChange={setLanguages} multiple idPrefix="lang-" />
          </div>

          <div>
            <p className="label mb-2 text-ll-ink">Badges</p>
            <p className="mb-2 text-sm text-ll-ink">
              Pick the traits that fit you. Credentials like TrustLine, CPR, and First Aid are added
              to your profile as self-reported — Little Lamb does not verify them.
            </p>
          <div className="flex flex-wrap gap-2">
            {SELF_BADGES.map((b) => {
              const on = selfBadges.includes(b.id)
              return (
                <motion.button
                  key={b.id}
                  type="button"
                  onClick={() => toggleBadge(b.id)}
                  aria-pressed={on}
                  {...chipHover}
                  className={cn(
                    'rounded-full px-3 py-1.5 font-mono text-mono-sm font-medium border-1.5 transition-colors',
                    on
                      ? 'bg-ll-sage-light text-ll-sage-deep border-ll-sage'
                      : 'bg-ll-paper text-ll-ink border-ll-sand hover:border-ll-sage',
                  )}
                >
                  {b.label}
                </motion.button>
              )
            })}
          </div>
            <div className="mt-3">
              <p className="eyebrow mb-2">Self-reported credentials</p>
              <div className="flex flex-wrap gap-2 opacity-70">
                <Badge label="CPR" type="verified" />
                <Badge label="First Aid" type="verified" />
                <Badge label="TrustLine" type="verified" />
              </div>
            </div>
          </div>
          {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => goBack(1)}>Back</Button>
            <Button onClick={nextFromBadges} loading={busy}>Continue</Button>
          </div>
        </motion.div>
      )}

      {step === 3 && (
        <motion.div
          key="step-3"
          className="space-y-5"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -12 }}
          transition={stepTransition}
        >
          <h1 className="text-display-md">Set your weekly availability</h1>
          <p className="text-ll-ink">
            Choose the days and hours you’re generally free. You can fine-tune any specific date
            later from your calendar.
          </p>
          <AvailabilityEditor value={availability} onChange={setAvailability} />
          {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => goBack(2)}>Back</Button>
            <Button onClick={nextFromAvailability} loading={busy}>Continue</Button>
          </div>
        </motion.div>
      )}

      {step === 4 && (
        <motion.div
          key="step-4"
          className="space-y-5"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -12 }}
          transition={stepTransition}
        >
          <h1 className="text-display-md">What do you charge?</h1>
          <p className="text-ll-ink">
            Families pay you directly — your rate just helps families whose budget fits yours find
            you on the board. You can change it any time, or skip it for now.
          </p>
          <RateRangeInput role="nanny" value={rate} onChange={setRate} />
          {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => goBack(3)}>Back</Button>
            <Button onClick={finish} loading={busy}>Finish setup</Button>
          </div>
        </motion.div>
      )}
      </AnimatePresence>
    </WizardShell>
  )
}
