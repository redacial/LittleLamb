# Plan: WCAG 2.1 AA remediation + intro-video captions

**Branch:** `a11y/wcag-21-aa-fixes`
**Date:** 2026-12-11
**Why:** ADA Title III and California's Unruh Act are enforced against WCAG 2.1 AA in practice.
An axe scan of the 8 public routes (desktop + 375px) plus a code review of the authed app found
the issues below. The previous sweep (design-audit.md, Phase 7) fixed most public-page contrast;
these are what is left, plus the app-side gaps that sweep never reached.

Rule for every behavioral change (CLAUDE.md): test first, watch it fail for the right reason,
then fix. Pure token/class swaps are config-level and are verified by the axe re-scan instead.

---

## Task 1. Intro-video captions + transcript (WCAG 1.2.1, 1.2.2, 1.2.3) — the big one

Nanny intro videos are prerecorded audio+video with no captions and no transcript. Deaf and
hard-of-hearing families get nothing. This is also a known Unruh lawsuit trigger.

**Design (DECISIONS D82):**
- **Generation:** a Storage-triggered Cloud Function `onIntroVideoFinalized` fires on
  `intro-videos/{uid}/intro.*`. It calls the Google Cloud **Video Intelligence API**
  (`SPEECH_TRANSCRIPTION`, `en-US`, automatic punctuation) directly on the `gs://` object. That
  API reads video containers natively, so no ffmpeg/audio-extraction step. A 1-minute clip
  finishes well inside the function timeout.
- **Cue building (pure, unit-tested):** `functions/src/captions/cues.ts` turns word-level time
  offsets into caption cues: ≤ 42 chars per line, ≤ 2 lines, ≤ 6 s per cue, break early on
  sentence punctuation or a pause > 0.7 s. Industry caption-style limits (DCMP / Netflix).
- **Storage of captions:** cues are stored **on the nanny doc** as
  `introVideoCaptions: { status, cues: [{start,end,text}], source, videoPath, updatedAt }`.
  Not as a .vtt file in Storage: a cross-origin `<track>` needs bucket CORS config, and the cue
  list for a 60 s clip is a few KB. The client builds the WebVTT text and serves it from a
  same-origin `blob:` URL, so no CORS setup and no extra read rule.
- **Staleness guard:** the function re-reads the object's generation before writing; if the
  nanny re-uploaded mid-transcription, the stale result is dropped.
- **Statuses:** `pending` (client sets on upload) → `ready` | `failed` | `no_speech`.
- **Human correction:** auto captions get names and kid-speak wrong. The nanny's own profile
  page gets a **caption editor**: every cue's text is editable, saved back as `source: 'edited'`.
  If generation failed or found no speech, she can type a transcript instead.
- **Playback (`IntroVideo.tsx`):** `<track kind="captions" srclang="en" default>` from the blob
  URL; a "Read the transcript" `<details>` under the video; a status line while captions are
  pending. Pure helpers `cuesToVtt` / `sanitizeCueText` live in `src/lib/captions.ts`
  (unit-tested; strips `<`, `>`, `-->`, and line breaks so caption text can never break the VTT
  file or inject markup).
- **Rules:** `introVideoCaptions.cues.size() <= 300` guard on the owner update path.
- **Deploy prerequisite (David):** enable `videointelligence.googleapis.com` on both projects.
  Documented in `docs/captions-runbook.md`. Until enabled, the function writes `failed` and the
  nanny sees "type a transcript instead", so nothing breaks.

## Task 2. Intro-video unmute control + motion (1.4.3, 2.3.3 / reduced motion)
- "Tap to hear" button: white on `ll-terra` 2.67:1 → `ll-brand-terra-ink` (5.11:1).
- Do not autoplay when the user prefers reduced motion. **Test first.**

## Task 3. Focus visibility (2.4.7, 1.4.11)
- Replace every `ring-ll-sage` / `outline-ll-sage` focus override (~2.3:1) with `ll-sage-mid`
  (the global ring, ≥ 4:1): `Tabs.tsx`, `NannyListCard.tsx`, `NannyDashboard.tsx`,
  `AdminPeoplePage.tsx`, `AdminWaitlistPage.tsx`, `YesNo.tsx`, plus any others grep finds.
- `Input.tsx` focus: border `ll-sage-deep` + solid `ring-ll-sage-mid`, not `ring-ll-sage/30`.

## Task 4. Form-control boundaries + placeholder (1.4.11, 1.4.3)
- Input/select/textarea border: `ll-warm-gray/40` (1.83:1) → a value ≥ 3:1 vs white.
- YesNo unselected border: `ll-cream-dark` (1.24:1) → same ≥ 3:1 border.
- Placeholder: `ll-warm-gray/60` (2.64:1) → `ll-warm-gray` (6.29:1).

## Task 5. Toasts (2.2.1 Timing Adjustable, 4.1.3 Status Messages)
- Error toasts never auto-dismiss; they stay until closed. **Test first.**
- Non-error toasts pause their timer while hovered or focused. **Test first.**
- Error toasts render in a `role="alert"` region; others stay `role="status"`.

## Task 6. Radio groups keyboard pattern (4.1.2, 2.1.1) — open since the August audit (K-3)
- Shared `useRovingRadio` behavior for `RoleToggle` and `YesNo`: only the checked radio is
  tabbable; Arrow keys move + select; Home/End. **Test first.**

## Task 7. Auth pages structure (1.3.1, 2.4.1, 4.1.2)
- Decorative sticky notes are `aria-hidden` but focusable (framer tilt adds tabindex) → `inert`.
- Wrap the form column in `<main id="main">`; add the same skip link the other shells have.

## Task 8. Remaining contrast misses from axe (1.4.3)
- 12px `text-ll-terra-deep` eyebrows on the landing page (3.87, 4.08).
- Sticker labels: `brand-sage-ink` on `note-sage` (4.46), `brand-terra-ink` on `note-blush`
  (4.11). Pick the nearest darker token that clears 4.5:1; no hue change.

## Task 9. Links distinguishable without color (1.4.1)
- Inline links inside body text (e.g. Terms of Service on /apply) are permanently underlined.

## Task 10. Unique page titles (2.4.2)
- Every route gets a descriptive `document.title` ("Log in · Little Lamb Nannies"). One route→
  title map + a hook in `App.tsx`. **Test first.**

## Task 11. Landmarks (1.3.1, best practice)
- `/apply`: nested `<aside>` inside `<main>` → plain `<div>`.
- `AppLayout`: label the sidebar `<nav aria-label="Main">`.

## Task 12. Verify + document
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:functions`, rules tests if the
  emulator can run here.
- Re-run the axe scan on all public routes, desktop + mobile: target 0 violations.
- DECISIONS.md D82 (captions architecture) + D83 (focus/border token rules), design-audit.md
  addendum, Backlog.md, session-log entry, `docs/captions-runbook.md`.
- Push the branch and open a PR.

## Out of scope / needs a human
- Manual VoiceOver/NVDA pass on a real device (automated tools catch roughly a third).
- Enabling the Video Intelligence API and deploying the function (David, on Blaze).
- An accessibility statement page (copy needs Lucy + David's sign-off): drafted in backlog.
