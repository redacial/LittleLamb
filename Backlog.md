# Backlog.md — Resume Point

## 🔑 NOW — David's manual steps (2026-11-30)
- [x] **Provision live admin.** Done 2026-11-30: `hello@littlelambnannies.com` is admin on `littlelamb-sb-staging`. Steps are in
  `session-log/2026-11-30-admin-login-time-picker.md` (console Add user → service key →
  `node scripts/make-admin.mjs <email> "Name"`).
- [x] **Hosting deploy:** done 2026-11-30. littlelambnannies.com serves `index-H_JwliDq.js` (Phase 5, D80, D81, D83).
- [ ] Browser visual pass of Phase 5 + TimeSelect, especially at mobile width.

## AUTH-1 — Signup email/password validation (David, 2026-11-30) — NOT STARTED
- `/signup` + `/apply`: add a **confirm password** field that must match the first, with an inline error.
- Validate **email format** client-side before submit, with a friendly inline message.
- **Verify the email**: send a Firebase confirmation email (`sendEmailVerification`) on signup and gate the
  app until it's verified. Reuse the MFA work: `/mfa/verify-email` page + helpers in `src/lib/mfa.ts`.
- Test-first; mind Google sign-in (already verified) and the existing ToS checkbox (D78).

## 📱 Turn on booking texts — David's steps (D85, built 2026-11-30, OFF until done)
1. Create a Twilio account → buy a local (805) number.
2. Complete **A2P 10DLC** registration (Messaging → Regulatory Compliance): Brand (Little Lamb
   Nannies) + Campaign "Booking confirmations"; sample message = the text in D85; opt-in = the
   "Text me booking confirmations" checkbox. Approval takes ~1–3 weeks.
3. Set secrets, **uncomment `export { onSmsQueued }` in `functions/src/index.ts`**, then deploy:
   `firebase functions:secrets:set TWILIO_ACCOUNT_SID --project littlelamb-sb-staging` (also
   TWILIO_AUTH_TOKEN, TWILIO_FROM = +1805…), then
   `firebase deploy --only functions:onSmsQueued --project littlelamb-sb-staging`.
4. Firestore console → `config/sms` → add field `enabled: true`. (Set false to stop texts instantly.)
- Until step 3 the export stays commented out: the CLI validates every exported function's
  secrets on any deploy, so exporting it early blocks all functions deploys.
- Open question: admin can still edit a user's `smsOptIn` (admin override); consider restricting
  for TCPA hygiene.

## ⭐ TOP — Booking UX + Onboarding: major UI overhaul (David, 2026-09)
Walking the redesigned demo, David flagged that the **booking user experience needs a major UI
change** — not the logic (25h window / job-board routing / rate matching all work), the *flow and
screens* a family moves through. All items below are DEFERRED to a dedicated design pass; captured
here as INCOMPLETE. Direction/feel to be hashed out with David before building. Read
DESIGN_SYSTEM.md first; build the calendar grid as ONE shared component (family + nanny). These
supersede/absorb the older **F2** item below.

### BK-1. Week-view calendar, click through weeks (not month-at-a-glance) ✅ DONE (2026-11-04)
Google-Calendar-style **week view** as the default. Members page through weeks (prev/next) rather
than seeing a whole month. Absorbs F2. (Month/Week toggle can remain per CLAUDE.md §6.1, but week
is the primary view.)
> **DONE:** new `src/components/calendar/WeekGrid.tsx` (time-axis × 7 day columns, LL design
> language, reusable — props carry `availability` + `labelWith` for the future nanny view). The
> family calendar defaults to Week with a Month/Week toggle; prev/next page by week in week view.
> `MonthGrid` kept behind the toggle.

### BK-2. Drag-to-create a booking on the time grid ✅ DONE (2026-11-04)
Instead of click-a-day → then pick times in a modal: the user **drags down the time column** to
define the slot directly. Rules: **minimum 1 hour**, snap to **15-minute intervals** (e.g. drag
3:00–4:15). On release, a popover/modal opens **pre-filled with the dragged times**, and further
editing happens from there.
> **DONE:** drag down a day column in `WeekGrid` → on release the snapped slot (15-min, min 1h)
> opens the existing booking modal pre-filled with the times (`src/lib/time.ts` owns the snap +
> min-duration math, tested first). Time inputs now `step={900}`. Keyboard a11y path: a per-day
> "+" button opens the modal with the default window (drag is pointer-only). All booking LOGIC
> (createBooking, routing, rates, recurring) untouched — presentation only.

### BK-3. Suggested time bubbles for "Book a nanny"
When booking a specific nanny, offer **suggested time bubbles** (tappable quick-picks) to book into,
rather than starting from a blank grid. Exact feel/logic TBD with David (likely driven off the
nanny's availability + the family's history).

### BK-4. Remember & pre-fill the family's last choices
On a new booking, **auto-select the nanny the family used last** and remember saved booking info, so
repeat bookings are near-one-tap. (Family already has bookings history to derive this from.)

### BK-5. Pre-populate the notes field with the family's saved notes
In the booking view's notes box, **pre-fill with the family's saved/profile notes** so the family
sees what's already conveyed to the nanny, then adds booking-specific notes ON TOP — no duplicating
what's already on file.

### BK-6. Nanny-selection card picker with recommendation bubbling (DEFERRED — David, 2026-11-04)
Replace the booking modal's plain nanny `<Select>` dropdown with a **card view**: tappable nanny
cards that either (a) assign the nanny to the booking, or (b) open a **secondary modal showing the
full nanny bio** before choosing. **Once matchmaking logic is engrained, the most-recommended
nannies should bubble to the top** of the card list. Deferred this session because that ranking
needs matchmaking logic that doesn't exist yet; an interim heuristic (availability overlap for the
dragged slot via `isWithinAvailability` + rate overlap via `rangesOverlap`, both already imported
into `FamilyCalendarPage`) can sort it until then. Reuse/extend `src/components/NannyCard.tsx`.
Related: BK-3 (suggested time bubbles) and BK-4 (remember last nanny) feed the same "fast repeat
booking" goal.

### ONB-1. ⭐ IMPORTANT — TurboTax-style guided onboarding (INCOMPLETE — more to come)
Rework onboarding into a **thorough, detailed, guided flow with easy select-options that work like
TurboTax** — progressive branching questions with quick Yes/No / choice chips, then **freedom to add
free-text notes** on top of each. Example: "Pets? Y/N" → if Yes → "Breed?" → optional notes. Applies
across the family (and likely nanny) profile capture. This is a larger track than the booking items;
**David has more to add — treat as INCOMPLETE and keep appending.** The existing YesNo control
(`src/components/ui/YesNo.tsx`) and the pets-Y/N + birthday work from the 2026-09 redesign are the
seed of this pattern.

---

## POST-MVP — family booking UX (found by David walking the app, 2026-08-23)

Three findings from a real click-through of the family flow. (F2 is now absorbed by BK-1 above.)

**Status (2026-08-30):**
- **F1 — DONE.** The `bookingRules.ts` module + the rules-layer past-date backstop shipped
  (the backstop was re-anchored to Pacific on 2026-08-30 after the suite caught it accepting
  yesterday). Past days can't be opened or written.
- **F3 — DONE (2026-08-30).** Shared `Toast` component + outcome-aware confirmation on the family
  booking confirm. `resolveBookingStatus` drives the copy so confirmed / pending / same-day each
  read differently.
- **F2 — IN SCOPE FOR v1 (D71), NOT yet built.** Details below.

### F1. Booking dates are not validated — a past date is accepted ✅ DONE
**Verified.** `resolveBookingStatus` (`src/lib/rates.ts:104`) only tests `date === today` to route
same-day bookings; **nothing anywhere tests `date < today`.** `MonthGrid` uses `today` purely for
styling (`:104`), so past days are clickable and bookable. David booked a date that had already
passed and it went through.

David's direction: **do not over-engineer it.** One rule module owning all booking-time rules —
past-date rejection plus the 24h and 48h thresholds that are currently scattered or implicit:
- the 48h recurring auto-cancel window (`functions/src/scheduled/recurringCore.ts`)
- the same-day routing rule (`rates.ts:104`)
- the 48h nanny self-cancel threshold, still an open item in CLAUDE.md

Put them in one place with one set of tests so the client, the rules layer and the scheduled jobs
can't drift. Block past dates at BOTH the calendar (don't let the day open) and `confirm()` —
the UI guard is the courtesy, the submit guard is the correctness.

### F2. Calendar should be week-first with a real day/hour grid
Today it is month-only (`MonthGrid`), click-a-day, with no hour resolution — so a family cannot see
how a day is actually laid out. Wanted: **weekly by default, expandable to monthly**, Google
Calendar-style — the full day split by hour, with drag-and-drop to create and move events.

Note CLAUDE.md §6.1 already specs Month/Week/Day/List toggles, so this is closing a spec gap rather
than adding scope. The nanny calendar (§6.2) has the same requirement plus drag-to-set-availability,
so build the grid as one shared component, not twice.

### F3. No confirmation after booking — the family gets silence
**Verified.** `confirm()` in `FamilyCalendarPage.tsx` closes the modal and clears state; there is no
success message, and **no Toast component exists anywhere** in `src/components/ui/`. So a family
clicks Confirm and just... watches the modal vanish.

Needs to distinguish the outcomes, because they mean different things:
- **confirmed** → "Booked — thank you!"
- **pending** (outside the nanny's hours, or a rate mismatch) → "Sent to [nanny] to accept — we'll
  email you either way."
- **same-day/open** → "Posted for our nannies to pick up."

`resolveBookingStatus` already returns exactly this distinction, so the copy can be driven off its
result. A shared Toast in `components/ui/` is the reusable fix — several other flows (approve/reject,
badge save, policy save) currently succeed just as silently.

---


## ⚠️ HELD FOR DAVID'S REVIEW — two money-facing bugs (found 2026-08-18, NOT fixed)

Both are verified and neither is fixed, at David's instruction. Both are display/consistency bugs
rather than mischarges — **no card is charged incorrectly today** — but both mislead people about
money, and one is a trap for whoever touches it next.

### M1. Billing rates hardcoded in three UIs ✅ DONE (verified 2026-08-30, shipped earlier)
All three files now read `useBillingConfig()`: `FamilyBillingPage` uses the hook directly,
`AdminBillingPage` derives `SUBSCRIPTION`/`PER_BOOKING` from `billingConfig.subscriptionCents/100`,
`AdminAnalyticsPage` uses the hook. Tests exist (`FamilyBillingPage.test.tsx`,
`AdminBillingPage.rates.test.tsx`, `AdminAnalyticsPage.test.tsx`). D72 confirmed shipping it now
(billing-off is the safest window). The original description is kept below for history.

### M1 (original). Billing rates are hardcoded in three UIs while `config/billing` is authoritative
`src/pages/family/FamilyBillingPage.tsx:9-10`, `src/pages/admin/AdminBillingPage.tsx:9-10`,
`src/pages/admin/AdminAnalyticsPage.tsx:7-8` each declare `const SUBSCRIPTION = 25` /
`const PER_BOOKING = 1`.

The server reads rates from `config/billing` (`quarterlyCharge.ts` → `loadRates()`), and the admin
Settings > Billing tab writes that doc. So the moment anyone changes the price in Settings:
- the family's "estimated next bill" keeps showing the OLD price while their card is charged the NEW one,
- the admin's CSV export — the file handed to a bookkeeper — is computed from the stale constant,
- Analytics revenue is wrong.

`useBillingConfig()` already exists (`src/hooks/useAdmin.ts:43-69`) and is the fix: read the live
rates in all three files. Low effort. Held only because it touches money display.

### M2. Invoices are written by the server and read by nobody, and the type doesn't match
`grep "collection(db, 'invoices')" src/` → **zero matches.** Both invoice-history UIs are static
placeholder text, and `FamilyBillingPage`'s Download button regenerates a *client-side estimate*
rather than the stored invoice (`pdfPath` is written and stored but never offered).

The trap: the client `Invoice` type (`src/types/index.ts`) does not describe what is stored.
**`total` (dollars) vs the server's `totalCents`** — a $27.00 invoice is stored as `2700`. Wiring a
list to the declared type renders `$undefined`; "fixing" it by renaming without dividing ships a
100× overstatement. A full warning now sits at the type definition.

Recommended when David is ready: pick cents as the single representation, convert only at render,
and reconcile the whole type in ONE change rather than field-by-field.

---


> **UPDATE (Phase 6–7, 2026-06-11):** Two further phases shipped after the Phase 5 snapshot below.
> - **Phase 6 — Design System Migration ✅** Full migration off the old Warm Editorial system to the
>   locked **Premium Playful** `DESIGN_SYSTEM.md` (`ll-*` tokens, Caveat/DM Sans/DM Mono, Framer Motion
>   springs). Zero old tokens remain in `src/`. Decisions D19–D24.
> - **Phase 7 — Deferred Phase 4 polish ✅** All 7 deferred items done: public marketing site
>   (`/`, `/for-families`, `/for-nannies`, `/apply`); reviews on nanny dashboard + bookings page;
>   `notifications.ts` no-op email layer wired into booking writes (provider still BLOCKING);
>   `recurring.ts` 48h-conflict detection (+tests); `exporters.ts` CSV/PDF wired into billing;
>   admin Create-Booking override; MonthGrid drag-to-select. Plus resilience fixes (auth loader
>   watchdog, CSS-keyframe hero) and a full **design sweep** (`design-audit.md`) that caught and
>   fixed WCAG-AA contrast failures on the primary CTA, trust chips, and focus ring + added skip
>   links. Decisions D25–D34. **26 tests green, tsc clean, build OK.**
> - **Top remaining (not code-blockers):** emulator rules unit tests (Firebase CLI now installed);
>   real nanny photos + testimonials + founder bios (product/content, see design-audit.md);
>   Phase 7b design sweep of the authenticated screens; clear dev-only npm advisories via vite 8.


> **How to resume (per CLAUDE.md › Context Management):**
> 1. Read `CLAUDE.md` (spec + flows), `DECISIONS.md` (decisions so far), and this file.
> 2. Run `git log --oneline` to confirm what's committed.
> 3. Run `npm install` if `node_modules` is missing, then `npx tsc -b && npx vitest run` to confirm a green baseline.
> 4. Continue from **"NEXT UP"** below.

---

## STATUS SNAPSHOT (as of last commit)

- **Phase 1 — Foundation: ✅ COMPLETE & COMMITTED** (`feat: foundation — scaffold, firebase, design system`)
- **Phase 2 — Auth: ✅ COMPLETE & COMMITTED** (`feat: auth — email, google, role routing, pending state`). Login + Signup pages, Google sign-in, role toggle, AuthProvider, guard chain, index/holding redirects, real router, 15 tests green, security re-check logged in DECISIONS.md.
- **Phase 3 — Onboarding: ✅ COMPLETE & COMMITTED** (`feat: onboarding — family wizard, nanny wizard, firestore schema`). Full `firestore.rules` + `storage.rules` for every collection, `useProfile`/`storage`/`badges` libs, `WizardShell`/`AvailabilityEditor`, family 3-step wizard, nanny 4-step wizard, both holding pages, wired into router. Built solo (not via subagents) due to context budget — noted in DECISIONS D12. 15 tests green.
- **Phase 4 — Core App: 🟢 NEARLY COMPLETE — all routes are real screens.** DONE: role `AppLayout` (sidebar+drawer); all 3 dashboards; family + nanny calendars w/ calendar-first booking flow (status routing confirmed/pending/same-day); shared bookings pages (family cancel, nanny accept/decline); nanny directory + full profile (shared, booking buttons family-only); family + nanny My Profile editors (nanny completeness indicator, verified badges read-only); family billing; shared policies; full messaging (family/nanny/admin, All/Families/Nannies filter, Lucy/David reply tagging); admin nannies + families management (tabs, approve/reject, stage advance); admin platform bookings (filters, cancel); admin billing (4 tabs + donation tracker); admin analytics (5 tabs, live metrics); admin settings (6 config tabs). All hooks: `useBookings`, `useAdmin`, `useNannies`, `useMessages`, `useProfile`. Indexes added for every compound query.
  - **REMAINING Phase 4 polish (deferred, lower priority):** (1) Public marketing homepage + family/nanny info pages + application forms at `/` for signed-out visitors (currently `/` redirects to login; signup collects minimal fields — see D7b). (2) Reviews submission form/modal (prompt cards + admin-only storage rules exist; the write-a-review form UI is stubbed via dashboard buttons). (3) Referral link display surface (code + `referralUrl` exist on every user; needs a "share your link" UI panel). (4) Drag-to-select calendar slot (currently click-a-day). (5) Recurring booking 48h auto-cancel + same-day/open-booking email triggers — need a Cloud Function / scheduled job (email provider is a BLOCKING open item). (6) Admin "Create Booking" form (override). (7) Excel/PDF export buttons are present but not wired to a generator.
- **Phase 5 — Security Audit: ✅ COMPLETE & COMMITTED.** Worked all 17 checklist sections → `docs/security-audit.md`. Fixes: booking list authz tightened to per-doc `read` (closed cross-tenant read); `users` kept non-listable + nanny name denormalized; verified-badge immutability; firebase 10→12 (vulns 14→4, remainder dev-only); App Check (reCAPTCHA v3); tight CSP; `access.ts` + tests mirror the booking rule. 21 tests green. **Top launch follow-ups:** emulator rules unit tests (Firebase CLI was unavailable), Firestore backups/PITR, in-app MFA, privacy policy content, monitoring alerts, clear dev-only npm advisories via vite 8.
- (was) **Phase 5 — Security Audit: NEXT**

Baseline is green: `tsc -b` clean, 8 sanitize tests pass, `vite build` succeeds (as of Phase 1 commit). The Phase 2 files added since are listed below; **they have not yet been typechecked together** — verify before committing Phase 2.

---

## WHAT EXISTS RIGHT NOW

### Committed (Phase 1)
- Vite + React 18 + TS scaffold (hand-authored — see DECISIONS D1). Scripts: `dev`, `build`, `test`, `typecheck`.
- Tailwind design system: `tailwind.config.js` (sage/cream/terracotta/charcoal scales, `display`=Fraunces, `sans`=Nunito, booking-state tokens, shadows). Fonts loaded in `index.html`.
- `src/index.css` — base layer, focus-visible ring, reduced-motion, `.eyebrow`.
- `src/lib/firebase.ts` — env-only config, throws on missing var, emulator wiring.
- `.env.example` + gitignored `.env` (emulator-safe placeholders). `*.tsbuildinfo` gitignored.
- `firestore.rules` + `storage.rules` — **deny-all skeleton** with helpers `isAdmin()`, `hasRole()`, `isApproved()`, `userDoc()`. **MUST be expanded per-collection in Phase 3.**
- `firebase.json` — hosting security headers (HSTS, nosniff, frame-deny, referrer, permissions-policy), emulator ports.
- `src/types/index.ts` — ALL domain types: `UserDoc`, `Role`, `NannyStage`, `FamilyProfile`, `NannyProfile`, `Child`, `Badge`, `AvailabilityBlock`, `Booking`, `BookingStatus`, `Message`, `Conversation`, `Invoice`, `Review`, `Referral`.
- `src/lib/sanitize.ts` (+ test) — `cleanText`, `cleanLine`, `isValidEmail`, `normalizeEmail`, `cleanPhone`, `passwordError`, `friendlyAuthError`.
- `src/lib/cn.ts` — classname combiner.
- `src/components/ui/` — `Button`, `Card`+`CardLabel`, `Input`+`Textarea`+`Select`, `Badge`+`StatusPill`, `Logo`+`LambMark`, `Avatar`, `Modal`. Barrel at `index.ts`.
- Folder structure created: `components/{ui,layout}`, `hooks`, `pages/{auth,family,nanny,admin,public,onboarding}`, `context`, `lib`, `types`, `test`.
- `src/App.tsx` — **Phase 1 placeholder** (must be replaced with real router in Phase 2).

### Uncommitted (Phase 2, partial — already written to disk)
- `src/lib/referral.ts` — `generateReferralCode(uid)`, `referralUrl(code)`.
- `src/lib/auth.ts` — `fetchUserDoc`, `createAccount` (email/pw, writes users/{uid} with approved=false/status=pending), `signInWithEmail`, `signInWithGoogle` (provisions doc on first Google login, keeps stored role for returning users), `signOut`.
- `src/context/AuthContext.tsx` — `AuthProvider` + `useAuth()`. Listens to `onAuthStateChanged` + live `onSnapshot` of users/{uid} (role/approval reflect without re-login). `loading` until both resolve.
- `src/lib/routing.ts` — `homeRouteFor(profile)`: admin→/admin; !approved→/{role}/pending; approved&!wizardComplete→/{role}/setup; else→/{role}.
- `src/components/RouteGuards.tsx` — `RequireAuth`, `RequireRole({roles})`, `RequireApprovedAndOnboarded`, `FullScreenLoader`. RBAC decided from server-trusted profile.
- `src/hooks/useReferralCapture.ts` — captures `?ref=` into sessionStorage; `clearCapturedReferral()`.

---

## NEXT UP — finish Phase 2 (Auth)

Build these, then verify + commit:

1. **`src/pages/auth/LoginPage.tsx`** — email/password + Google sign-in. Role toggle ("I am a Family / I am a Nanny") per the spec's login screen. On success, redirect via `homeRouteFor(profile)` (read from `useAuth` after sign-in, or navigate to `/` and let an index redirect resolve). Use `friendlyAuthError`. Warm Editorial styling, mobile-first, WCAG AA, visible focus.
2. **`src/pages/auth/SignupPage.tsx`** — minimal account-creation entry OR fold account creation into the Phase 3 application forms (the flow docs say the *application form* creates the account). **Decision needed & to document:** simplest path = the public application forms (Phase 3) call `createAccount`; the `/signup` route can redirect to the family application. For Phase 2, a thin signup with role select + Google is enough to prove the flow; full field collection happens in Phase 3 forms. Capture referral via `useReferralCapture`, pass to `createAccount`/`signInWithGoogle`, then `clearCapturedReferral()`.
3. **Replace `src/App.tsx`** with the real `<Routes>`:
   - Public: `/login`, `/signup` (+ Phase 3 will add `/`, `/for-families`, `/for-nannies`, application forms).
   - Index `/` → redirect to `homeRouteFor(profile)` (or public homepage in Phase 3).
   - Guarded groups using `RequireAuth` → `RequireRole` → `RequireApprovedAndOnboarded`.
   - Wrap the tree in `<AuthProvider>` (currently `main.tsx` renders `<App/>` inside `<BrowserRouter>` — add provider in `App.tsx` or `main.tsx`).
   - Add placeholder route elements for `/admin`, `/family`, `/nanny`, `/family/pending`, `/nanny/pending`, `/family/setup`, `/nanny/setup` so guards resolve (real screens come in Phase 3/4).
4. **Auth security re-check (checklist §1–3)** — confirm: every guarded route requires auth; role/approval read server-side only; generic errors; no secrets client-side; password policy enforced on signup. Document findings in DECISIONS.md.
5. **Tests:** add a `routing.test.ts` for `homeRouteFor` (admin/pending/wizard/dashboard cases) — pure function, easy win. Optionally a guard smoke test.
6. **Verify:** `npx tsc -b && npx vitest run && npx vite build`. Fix until green.
7. **Commit:** `feat: auth — email, google, role routing, pending state`

---

## Phase 3 — Onboarding (parallelizable: 3 workstreams)

- **A — Family:** public application form (fields from CLAUDE.md §2.1: full name, email, password, phone, neighborhood, #children+ages, special notes, "how did you find us" suppressed if referral). Calls `createAccount({role:'family'})`. Holding page `/family/pending` (under-review msg + optional early-wizard prompt). 3-step wizard (`/family/setup`): Step1 Family Profile, Step2 Contact, Step3 Payment Card (required — stub Stripe/card UI, store `hasPaymentMethod`). Wizard blocks dashboard until `wizardComplete=true`. Save progress to `families/{uid}` on each step (resume on reload).
- **B — Nanny:** application form (§2.2: name, email, password, phone, years experience, personal statement, referral). Holding page `/nanny/pending` with 4-stage progress bar (application_received → under_review → interview_scheduled → decision_made), Calendly link shown at interview_scheduled. 4-step wizard (`/nanny/setup`): Step1 Photo+Bio(≤500), Step2 Intro Video(≤1min, required, Storage upload), Step3 Badges (self-reported select; verified shown read-only, color-coded), Step4 Weekly Availability (recurring hours/day → `AvailabilityBlock[]`). Save to `nannies/{uid}` per step.
- **C — Firestore schema + rules:** expand `firestore.rules` for EVERY collection (users, families, nannies, bookings, messages, conversations, invoices, reviews, referrals). Rules: families read/write own family doc; nannies read/write own nanny doc; nanny public profile readable by approved users; families read only their own bookings, nannies read only bookings where `nannyId==uid` (+ open/unmatched); admin read/write everything; messages gated by participant membership; reviews admin-read-only; **never trust client role/approved** — only admin can flip `approved`. Add matching `storage.rules` for `profile-photos/{uid}`, `intro-videos/{uid}` (size + content-type limits). Add needed composite indexes to `firestore.indexes.json`.
- **Commit:** `feat: onboarding — family wizard, nanny wizard, firestore schema`

---

## Phase 4 — Core App (one subagent per feature where parallelizable)

Build every flow in CLAUDE.md. Checklist:

**Layout/nav:** Family sidebar, Nanny sidebar (no Billing), Admin sidebar (no My Profile). Persistent layout wrapper per role (`components/layout/`).

**Dashboards:** Family (next booking, bookings-this-quarter, review-prompt cards, messages preview, "Book a Nanny" CTA). Nanny (next booking, pending-requests count, open-bookings card, availability glance, review prompts, messages preview). Admin (priority stack: same-day booking BANNER → unmatched bookings → nanny cancellation requests → pending nanny apps → pending family apps → failed payments).

**Calendars:** Family (month/week/day/list, green=confirmed/amber=pending, click→detail modal, drag→booking flow). Nanny (same toggles, 3 slot states empty/available/booked, drag-add availability, click-remove, booked locked).

**Bookings pages:** Family (list, cards, view/cancel). Nanny (list, accept/decline pending, leave review, history). Admin (platform-wide, filters status/date/family/nanny, cancel/reassign/edit, Create Booking form with full override).

**Our Nannies:** Browse (cards: photo, badges, bio excerpt, availability indicator, view/book). Full profile (photo, bio, intro video, color-coded badges, availability grid, families-worked-with, book + request-outside-hours). Nanny view = same but booking buttons hidden.

**My Profile:** Family (all editable fields §10.1). Nanny (editable + verified badges read-only + completeness indicator + families-worked-with).

**Messages:** Family (family↔admin, family↔nanny; list+thread; new message). Nanny (nanny↔admin anytime; nanny↔family only if completed booking exists). Admin (unified inbox, All/Families/Nannies filter, new message, internal Lucy/David reply tagging shown only to admin — families/nannies see "Admin Team", statuses unread/read/replied/mark-unread).

**Billing:** Family (bookings-this-quarter, invoice history, PDF download, billing model $25/qtr + $1/booking). Admin Billing & Accounting (4 tabs: Overview, Current Billing, Invoice History, Accounting w/ 10%-of-revenue donation tracker + "Mark as Donated" + Excel export).

**Analytics (admin):** 5 tabs Overview/Platform Health/Revenue/Bookings/Growth — all metrics in CLAUDE.md Part 14.

**Policies pages** (family + nanny). **Settings** (all 3 roles; admin: email templates, badge management, platform policies editor, billing config, Calendly field).

**Booking flows end-to-end:** calendar-first; nanny-first path A & B; open bookings; recurring + 48h auto-cancel; same-day → admin routing; family cancellation; nanny cancellation via message to admin.

**Referral system:** unique link per account (have `referralCode`/`referralUrl`), auto-tag on signup (have `useReferralCapture`), attribution stored. **Reviews:** post-booking prompt card, skip logic, accessible from bookings page, admin-only visibility.

- **Commit:** `feat: core app — all screens, flows, and features complete`

---

## Phase 5 — Security Audit

Work all 17 checklist sections in `docs/security-checklist.md`. Specific TODOs already identified:
- **§6/§7 Firestore rules** — final airtight pass; verify every collection denies cross-tenant reads/writes; test with emulator if possible.
- **§9** — tighten CSP in `firebase.json` once all external origins known (Firebase, Google fonts, Calendly, any payments).
- **§13 Dependency Management** — `npm audit` showed 14 vulns (12 moderate/1 high/1 critical) at install; run `npm audit fix`, re-evaluate, document any left.
- **§14 Rate limiting / anti-abuse** — wire Firebase App Check (reCAPTCHA v3; `VITE_FIREBASE_APPCHECK_SITE_KEY` placeholder already in env) for auth/abuse protection.
- **Firestore/Storage rules emulator tests** — `firebase` CLI was NOT installed during the build (DECISIONS D12). Install `firebase-tools`, add `@firebase/rules-unit-testing`, and write rule unit tests covering the access matrix (cross-tenant denial, self-approve denial, verifiedBadges immutability, reviews admin-only, message participant gating). This is the most important outstanding security verification.
- Confirm no secrets in source (`.env` gitignored ✓). Generic errors everywhere. Run tests recursively until green.
- **Commit:** `security: full audit complete, all issues resolved`

---

## OPEN DECISIONS TO DOCUMENT (in DECISIONS.md as made)
- Signup vs application-form account creation split (see Phase 2 item 2). Lean: application forms create accounts; `/signup` redirects to family application.
- Payment card step: stub vs real Stripe. Lean: stub UI storing `hasPaymentMethod` flag (no real PCI scope in this build) — document clearly.
- Intro video storage approach (direct-to-Storage upload with rules-enforced size cap).
- Calendly: env-config field only (no live integration) — it's a BLOCKING open item in the flow docs.
- Email provider (SendGrid/Resend) and Calendar API are BLOCKING open items — build UI/triggers as no-op stubs documented as pending.

---

## CURRENTLY OPEN (2026-08-11)

Live tracker for work that is still outstanding. Everything above this line is the original
build plan and is historical — read `session-log/NEXT-SESSION.md` for the actual next steps.

### Small / mechanical
- ✅ ~~Root `npm run lint` is broken.~~ **Done 2026-08-11 (D59).** ESLint 9 + flat config at
  root and in `functions/`; 0 errors in both, lint step re-added to CI. Note the regression it
  caused and how it was fixed — a root flat config silently switches `functions/` into flat
  mode, which broke the `firebase deploy` predeploy hook.
- **`--max-warnings 0` ratchet.** 3 `react-refresh/only-export-components` warnings remain
  (`MonthGrid.tsx:172`, `RateRangeInput.tsx:28`, `WaitlistModal.tsx:32`). Move the
  non-component exports to sibling files, then add the flag so new warnings can't accumulate.
- **Mail quota has no admin surface.** `quota_exceeded` mail docs are terminal and logged but
  invisible in the UI — if a legitimate user trips the cap, nobody finds out.

### Configuration tasks (console, not code — need David)
> Use the **`launch-concierge`** agent (`.claude/agents/launch-concierge.md`) for these — it
> carries the project IDs, click-paths and current state, and runs in a parallel terminal.

- ✅ ~~Blaze upgrade~~ — **done 2026-08-11.** Unblocked all 7 functions, email, and billing.
- ✅ ~~Firestore backups / PITR~~ — **done 2026-08-11.** The one item whose downside was
  permanent, unrecoverable data loss. Deferred five sessions before it landed.
- **Stripe test keys** — highest value remaining; 15 min, no business verification needed.
- **Resend API key** — not actually DNS-blocked: `onboarding@resend.dev` works immediately for
  pipeline testing. Only the real sender domain needs DNS.
- **App Check reCAPTCHA v3 site key.** Enforcement is wired but inert until a key exists.
  `createSetupIntent`/`savePaymentMethod` set `enforceAppCheck: true`, so card capture is
  dead-on-arrival until then. See `docs/app-check-runbook.md`.
- **Wix DNS access** — the only blocker that can slip launch by months, and the only one with
  no workaround. Owner unknown.
