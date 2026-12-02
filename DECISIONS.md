# DECISIONS.md

Autonomous build decisions for Little Lamb Nannies, logged per CLAUDE.md ("document everything in DECISIONS.md"). Newest decisions appended under each phase.

---

## Phase 1 — Foundation

### D1. Scaffolding method: hand-authored Vite config instead of `npm create vite`
**Why:** The target directory was a non-empty git repo (CLAUDE.md, /docs, /.claude already present). `npm create vite@latest .` prompts interactively to scaffold into a non-empty folder, and interactive prompts are not supported in this environment. Hand-authoring `package.json`, `vite.config.ts`, `tsconfig*.json`, and `index.html` produces the identical `react-ts` template output deterministically without clobbering existing files.

### D2. Typography: Fraunces (display serif) + Nunito (body/UI)
**Why:** CLAUDE.md's Design Direction says "Warm Editorial — serif headings" and bans Inter/Roboto/Arial/Space Grotesk; the Logo Brief names Nunito/Poppins (rounded sans). These pull in different directions. Resolution: **Nunito** for body/UI (satisfies the logo brief and is explicitly allowed) and **Fraunces** — a warm, optical-size editorial serif — for display headings (satisfies "serif headings" + the premium/human-forward aesthetic). Fraunces is not on the banned list. This pairing is the anti-slop signature: a serif display voice over a friendly rounded sans, rather than the default single-sans SaaS look.

### D3. Color system extends the brand brief into full tonal scales
**Why:** The brief gives four anchor colors (#7BAE8A sage, warm cream, dusty terracotta, deep charcoal). UI needs hover/active/ring/disabled states, so each anchor was expanded into a 50–900 scale with the brief value pinned at its named step (sage-400 = #7BAE8A, terracotta-400 = #CF7351). Booking states use semantic tokens (confirmed=sage, pending=amber, booked=slate-blue) per the calendar color-coding spec.

### D4. Firebase web API key lives in `.env` and `.env.example` with `VITE_` prefix
**Why:** CLAUDE.md requires "Firebase config via .env only, never hardcoded." Vite exposes `VITE_*` to the client by design — this is correct for Firebase web config, which is a public project identifier, not a secret. Real access control is enforced by Firestore/Storage rules + App Check, documented inline in `.env.example`. `src/lib/firebase.ts` throws a clear startup error if any var is missing. A gitignored `.env` with emulator-safe placeholders lets the app boot in dev.

### D5. Security rules ship locked-down (deny-all) in Phase 1
**Why:** CLAUDE.md: "All Firestore rules explicit, no open reads or writes." The skeleton `firestore.rules` and `storage.rules` default-deny everything and define the trust-critical helpers (`isAdmin`, `hasRole`, `isApproved`) that read role/approval **server-side** from the user doc — never trusting client claims. Per-collection grants are added in Phase 3 alongside the schema they protect, so rules are never broader than the data model that exists.

### D6. Centralized input sanitization (`src/lib/sanitize.ts`)
**Why:** CLAUDE.md: "Sanitize every user input before any database write." A single module provides `cleanText`/`cleanLine` (strip control chars, bound length), email/phone normalization, a password policy, and `friendlyAuthError` (maps Firebase codes to generic messages so system internals never leak to users — satisfies the Error Handling checklist section). Firestore rules enforce the same length bounds server-side (defense in depth).

### D7b. (Phase 2) Account creation lives in signup/application, not a separate flow
**Why:** The flow docs say the application form itself creates the account. For Phase 2, `SignupPage` collects the minimum (name, email, phone, password) via `createAccount`, which writes `users/{uid}` with server-trusted defaults `approved:false, status:'pending'`. The richer per-role questionnaires (neighborhood, children, experience) are collected by the Phase 3 application forms, which will reuse the same `createAccount`/profile-write path. This avoids duplicating account creation in two places.

### D7c. (Phase 2) Google sign-in never lets a returning user change role
**Why:** `signInWithGoogle(role)` only applies the passed role when provisioning a *new* user doc. For an existing user it returns the stored doc unchanged — so a returning admin can't be downgraded and a family can't self-promote to nanny/admin by toggling the role switch. New Google users are provisioned `approved:false` like everyone else.

### D7d. (Phase 2) Payment-card step will be a stubbed flag, not live PCI
**Why:** No real payment processor is wired in this build. The wizard's required card step (Phase 3) will store a `hasPaymentMethod` boolean and present card UI without transmitting real card data, keeping the app out of PCI scope. Documented now so the "required card" requirement is met as a UX gate, not a real charge.

---

## Phase 2 — Auth — Security Re-Check (checklist §1–3)

Ran the Authentication, Middleware, and RBAC sections of `docs/security-checklist.md` against the implementation:

- **§1 Authentication:** Uses Firebase Auth (trusted, maintained library) for email/password + Google — no hand-rolled crypto. Password reset/session handling is Firebase-managed. Signup enforces a password policy (`passwordError`: ≥8 chars, letter+number). MFA is available on Firebase but not enabled in-app yet → tracked for Phase 5 (§14 anti-abuse / App Check). **PASS with note.**
- **§2 Middleware Protection:** SPA has no server middleware; the equivalent is the guard chain `RequireAuth → RequireRole → RequireApprovedAndOnboarded` plus the real enforcement boundary — **Firestore security rules**. Client guards are UX only; the deny-all rules skeleton + Phase 3 per-collection rules are the actual gate. Documented that client checks are not the security boundary. **PASS.**
- **§3 RBAC:** Role + `approved` are read from the server-trusted `users/{uid}` doc via `useAuth`, never from a client-supplied value. `RequireRole` redirects mismatched roles to their own home. Admin status in rules is resolved via `get()` on the user doc, not a custom claim the client could forge. **PASS.**
- **§4/§5 (touched):** Firebase web config is public-by-design and `.env`-sourced (not a leaked secret). `friendlyAuthError` maps all Firebase error codes to generic user messages — no system/DB details leak to the UI. Secrets scan of `src/` found nothing; `.env` is gitignored and untracked. **PASS.**

**Issues fixed during re-check:** none blocking. **Carried to Phase 5:** enable Firebase App Check (anti-abuse/rate-limiting, §14); consider in-app MFA prompt; tighten CSP; address `npm audit` findings; code-split the Firebase bundle.

### D7. Security headers configured in `firebase.json` hosting
**Why:** Addresses checklist §9 (Secure Communications): HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, and a Permissions-Policy are set as hosting headers now so they're not forgotten at deploy. CSP will be tightened in Phase 5 once all external origins (Firebase, fonts, Stripe/Calendly if added) are known.

---

## Phase 3 — Onboarding

### D8. Firestore rules enforce the privilege boundary; client guards are UX only
**Why:** Every collection now has explicit rules (`firestore.rules`). The trust-critical invariants are enforced server-side, not in React: (a) `users` create forbids self-creating an admin and forces `approved:false/status:'pending'`; (b) a self `users` update may not change `role`, `approved`, or `status` — only an admin can; (c) `nannies` update may not change `verifiedBadges` (admin-only certifications); (d) cross-tenant reads are denied — families read only their own family doc, nannies read only bookings assigned to them or open/unmatched ones; (e) `reviews` are admin-read-only (never public per spec); (f) messages require conversation participant membership and only admins may attach the internal Lucy/David `repliedBy` tag. `strMax` length guards back up client sanitization (defense in depth).

### D9. Storage rules cap size + content-type per path
**Why:** `storage.rules` allows owner-only writes to `profile-photos/{uid}` (images, ≤8 MB) and `intro-videos/{uid}` (video, ≤60 MB ≈ one minute, satisfying the "max 1 minute" intent via a size proxy since rules can't read duration). Invoices and everything else are deny-by-default. `src/lib/storage.ts` mirrors these limits client-side for friendly errors.

### D10. Wizard progress persists to the role profile doc on each step
**Why:** The flow docs require "progress saved on browser close." Each wizard `Continue` writes the partial profile to `families/{uid}` / `nannies/{uid}` via `useProfile` (merge writes). Re-entering the wizard hydrates from that doc, so a user resumes where they left off. `wizardComplete` lives on the `users` doc and is only flipped true on the final step → it gates dashboard access via `RequireApprovedAndOnboarded`.

### D11. Payment step is a stubbed flag (confirms D7d)
**Why:** The required Step 3 card form collects nothing sensitive server-side; it sets `hasPaymentMethod:true`. No card data is transmitted or stored. Real Stripe integration is deferred and flagged — keeps the build out of PCI scope while still enforcing "cannot proceed without a card" as a UX gate.

### D12. Firebase CLI unavailable in this environment → rules tested manually now, emulator in Phase 5
**Why:** `firebase` CLI is not installed and installing it mid-build is out of scope. Rules are standard v2 CEL and were reviewed line-by-line against the access matrix. Emulator-based rule unit tests are queued for Phase 5 (noted in Backlog).

---

## Phase 5 — Security Audit

### D13. Booking list authorization tightened to per-document `read`
**Why:** The initial `bookings` rule allowed any approved member to `list`. Firestore list rules are all-or-nothing against the query, so that let a family run an unscoped query and read other families' bookings. Replaced the blanket `list` with a per-document `read` rule keyed on ownership (familyId/nannyId/admin/open-status-for-nannies). Firestore now only accepts list queries whose constraints guarantee every returned doc satisfies the rule — closing cross-tenant reads. Mirrored in `src/lib/access.ts` (+ tests) for the UI and as living documentation.

### D14. Private user data kept non-listable; nanny name denormalized
**Why:** `users/{uid}` holds phone, email, and referral attribution. The nanny directory originally listed `users` to get display names, which would have required opening that private collection. Instead `fullName` is denormalized onto the public `nannies/{uid}` profile doc; the directory and profile pages read only `nannies`. `users` stays admin-listable only.

### D15. Verified badges immutable from the client
**Why:** Admin-verified certifications (CPR, First Aid) are a trust signal. Rules now forbid a nanny from seeding `verifiedBadges` on create (must be empty/absent) or changing them on update — only admins assign them.

### D16. firebase 10 → 12 to clear bundled-undici advisories
**Why:** `npm audit` flagged 14 vulns; most were a vulnerable `undici` bundled inside firebase 10. Upgrading to firebase 12 (auth/firestore/storage APIs used are stable across the gap) cut it to 4, all dev-tooling-only (esbuild/vite/vitest), none in the shipped bundle. Clearing those needs a breaking vite 8 upgrade — deferred and documented.

### D17. App Check + CSP added
**Why:** Wired Firebase App Check (reCAPTCHA v3) for anti-abuse (§14), no-op without a site key so dev/emulator still work. Added a tight Content-Security-Policy to hosting headers (§9) scoped to the exact origins in use (Firebase, Google Fonts, reCAPTCHA, Calendly), with `object-src 'none'` and `frame-ancestors 'none'`.

### D18. Rules emulator tests deferred (Firebase CLI unavailable)
**Why:** The build environment has no `firebase` CLI and no network to install it, so `@firebase/rules-unit-testing` against the emulator couldn't run. Rules were reviewed line-by-line against the access matrix and the booking predicate is unit-tested via `access.ts`. Emulator rule tests are the #1 launch follow-up (Backlog).

---

## Phase 6 — Design System Migration (Warm Editorial → Premium Playful)

Context: `DESIGN_SYSTEM.md` was locked at v1.0 with a **new** "Premium Playful" system that fully supersedes the old "Warm Editorial" one the app was originally built on (D2). CLAUDE.md was updated to match ("NEVER use … Fraunces, Nunito (old system — fully replaced)"). The committed app still used the old tokens, so this phase migrates every component.

### D19. iCloud conflict file reconciled into canonical CLAUDE.md
**Why:** The working tree had `CLAUDE.md` deleted and an untracked `CLAUDE (1).md` (an iCloud sync-conflict duplicate) that was newer and a strict superset — it added the DESIGN_SYSTEM.md reference, the Premium Playful direction, the plugin-setup block, and the design-sweep loop. Promoted `CLAUDE (1).md` to `CLAUDE.md` and removed the duplicate so there is one authoritative spec.

### D20. Token strategy: hard replacement, not an alias layer
**Why:** CLAUDE.md/DESIGN_SYSTEM.md require the old fonts/tokens to not appear anywhere. `tailwind.config.js` was rewritten to the locked `ll-*` palette + Caveat/DM Sans/DM Mono. Rather than keep old-name aliases (which would let stale tokens linger invisibly), every `sage-N`/`cream-N`/`terracotta-N`/`charcoal*` class was swept to its `ll-*` equivalent per `docs/migration-token-map.md`. Final `grep` over `src/` confirms **zero** old-token references. The `confirmed`/`pending`/`booked` semantic booking tokens were kept (remapped onto sage/terra/peri).

### D21. Periwinkle is the trust color
**Why:** The new system adds a periwinkle family with a specific job (DESIGN_SYSTEM.md §Trust Signal Hierarchy): background-check-confirmed chips, verification badges, credential chips, and nanny-card borders. Verified badges moved from sage→periwinkle; self-reported traits use sage. Trust chips render in DM Mono (the "trust label" treatment) and are never hidden/truncated on mobile.

### D22. Motion via a reduced-motion-safe helper module
**Why:** DESIGN_SYSTEM.md §Motion mandates spring physics on all interactive elements and `useReducedMotion()` wrapping. Added `src/lib/motion.ts` (springStandard/Gentle/Snappy + `useButtonHover`/`useCardHover`/`useChipHover`/`useSpringIn`), each returning an instant opacity-only transition when reduced motion is preferred. Motion is applied to buttons, interactive cards, chips, modals, drawers, and wizard step transitions — **not** to dense tables, data lists, or calendar day cells (where it would read as noise). `<Button>` springs by default; `<Card>` springs only with `interactive`.

### D23. framer-motion@11 added; audit delta is dev-only
**Why:** Installing framer-motion re-evaluated the dependency tree and `npm audit` rose from 4→11, but every new advisory is in dev tooling (esbuild via the bundler, uuid inside firebase-tools) — none in framer-motion's runtime or the shipped bundle. Consistent with D16: clearing them needs the breaking vite 8 upgrade, still deferred. The React/framer-motion event-type clash on `motion.button` (onDrag/onAnimation*) is resolved by omitting those handlers from the Button prop type.

### D24. The migration was fanned out to subagents; foundation done solo
**Why:** Per CLAUDE.md ("use subagents for all parallelizable work"), the design foundation (config, fonts, CSS, motion lib) and the high-reuse UI primitives + AppLayout were migrated solo first (everything depends on them), then the ~30 page/component files were swept by four parallel subagents over disjoint file sets. Verified green after merge: `tsc -b` clean, 21 tests pass, `vite build` succeeds, zero old tokens.

---

## Phase 7 — Deferred Phase 4 Polish (the 7 backlog items)

### D25. Reviews were already wired for family; extended to nanny + Bookings
**Why:** `ReviewModal` + `useSubmitReview` existed and were wired into the family dashboard only. Per spec, reviews are for both roles and accessible "at any time" from the Bookings page even after skipping the dashboard prompt. Added the same review-prompt-card pattern to the nanny dashboard and a "Leave a review" action on past booking rows in the shared `BookingsPage` (authorRole derived from the page's `role`).

### D26. Automated emails + calendar invites = a typed no-op stub layer (`notifications.ts`)
**Why:** Email provider (SendGrid vs Resend) and the Calendar API (Google vs iCal) are both **blocking open items** (#13/#14) — no real provider can be wired. Instead `src/lib/notifications.ts` defines a discriminated-union `NotificationEvent` covering every automated email in CLAUDE.md (Part 19 / §6 / §8) and a single `deliver()` no-op that logs in dev. Every booking write path in `useBookings` now fires the correct event (fire-and-forget, wrapped so a notify failure can never reject the booking). Wiring a real provider later is a one-function change. `calendarInvite()` is a matching documented stub.

### D27. Recurring 48h auto-cancel detection is pure + unit-tested; execution deferred
**Why:** `src/lib/recurring.ts` `findRecurringConflicts()` implements the §11.4 rule (recurring booking whose nanny dropped covering availability AND starts within 48h) as a pure function with `nowISO` injected for testability — 5 vitest cases in `recurring.test.ts`. The scheduled execution (a cron / Cloud Function that runs it, cancels, and notifies) is deferred because it needs server infra + the email provider; the detection logic is ready to drop in.

### D28. Exports are dependency-free CSV + print-to-PDF (`exporters.ts`)
**Why:** Rather than add a heavy SheetJS/PDF dependency, `exporters.ts` ships RFC-4180 CSV (Excel opens `.csv` directly) via a Blob download, and a branded print-ready invoice window that uses the browser's "Save as PDF". Wired into the admin billing "Download billing table (Excel)" button (real per-family CSV) and the family billing "Download this quarter (PDF)" button. Server-side `.xlsx`/PDF rendering is a documented future upgrade.

### D29. Admin Create Booking is a full override (no availability check)
**Why:** Added a "Create booking" modal to `AdminBookingsPage` (§7.3): select family + nanny + date/time + notes, status forced to `confirmed`, no availability restriction. Address defaults to empty (admin confirms offline / edits later) — surfaced in the form hint. Families/nannies come from `useUsersByRole('family')` and `useNannyDirectory`.

### D30. MonthGrid gains drag-to-select-range, click still works
**Why:** Added pointer-drag range selection to `MonthGrid` via an optional `onPickRange(start,end)` callback. A no-distance press still fires `onPickDay`, and keyboard activation always does single-day pick — so the calendar-first click flow and the nanny calendar are unchanged (backward compatible). A11y preserved (`aria-pressed`, Enter/Space handlers).

### D31. Public marketing site built; signed-out `/` is now the homepage
**Why:** Built `src/pages/public/` — `HomePage` (trust-forward hero, 3-step process, trust strip, teased nanny preview, CTA), `FamilyInfoPage` (`/for-families`), `NannyInfoPage` (`/for-nannies`, distinct content), and `ApplicationPage` (`/apply`, the real combined application + account-creation form per §2.1/§2.2 — reuses the SignupPage `createAccount`/Google/referral wiring; richer fields collected for UX, persisted again in the wizard). `IndexRedirect` now renders `HomePage` for signed-out visitors instead of bouncing to `/login`. Routes added in `App.tsx`. The design follows the locked Premium Playful system; periwinkle DM-Mono trust chips are the signature motif, addressing §Trust Hierarchy ("parents share home access with a stranger").

### D32. Auth loader watchdog — never trap users on an infinite spinner
**Why:** `AuthProvider` gated the whole app on Firebase resolving `onAuthStateChanged`; if the backend is slow/unreachable, users saw an infinite `FullScreenLoader`. Added an 8s watchdog: after the grace period, fall through as signed-out so the public site still loads (a real auth callback still takes precedence). Surfaced while verifying the homepage rendered without a reachable backend.

### D33. Hero entrance uses a CSS keyframe, not JS opacity gating
**Why:** The homepage hero initially used framer-motion `initial:{opacity:0}` → `animate:{opacity:1}`. If the JS animation loop never commits (stalled load, some headless/embedded contexts), the most important content stayed invisible. Switched the hero entrance to the `motion-safe:animate-spring-in` CSS keyframe, which commits its visible end state on its own and is disabled under `prefers-reduced-motion` via index.css. Content is now never gated on an animation completing. (Framer Motion still drives genuinely-interactive hover/tap elsewhere.)

### D34. Design tooling reconciled: ux-ui-mastery present, sumi cloned
**Why:** CLAUDE.md references a "design sweep" of `/grade /fix /style /qa /a11y` commands attributed to ux-ui-mastery + chef-sumi. In reality ux-ui-mastery (already installed) exposes different command names (`/design-review`, `/accessibility-check`, `/ai-ux-audit`…), and sumi was not installed at all. Cloned sumi from `github.com/phazurlabs/sumi` (it provides the actual `/grade /fix /style /qa /a11y /audit /roast /tokens` verbs). Plugin slash-commands only register at session startup, so the sweep is run by reading the command markdown directly this session; sumi `/grade` requires real screenshots, so the audit runs at the end against rendered screens.

---

## Phase 8 — Backend written "around Blaze" (2026-08-04)

### D35. Backend written but not deployed; deploy is Blaze-gated
**Why:** Cloud Functions and any outbound call (email/Stripe) require the Firebase **Blaze** plan, which David enables separately. Rather than wait, the whole `functions/` backend was written so it compiles + unit-tests green now and only needs `firebase deploy` + secrets on Blaze day. Every stub the previous phases left as a clean seam (D11/D26/D27) is now implemented behind that seam. Nothing user-facing shipped; the live landing site is unchanged.

### D36. Open items #13 → Resend and #14 → iCal
**Why:** These were flagged BLOCKING (no provider could be wired). Choosing them is what unblocked the backend. Email delivery is **server-side**: the client `notify()` (unchanged signature + call sites) now writes a `mail/{id}` doc, and `onMailCreated` sends via Resend — so the provider key never reaches the browser (the TIMELINE constraint). iCal is a hand-rolled RFC 5545 generator (no dependency) reused by both the client `calendarInvite()` and the email function.

### D37. Shared code copied into `functions/src/shared/`, not cross-imported
**Why:** The client compiles under Vite (bundler resolution, `import.meta`, DOM libs); `functions/` compiles CommonJS for Node. Cross-importing pulls incompatible tsconfig settings. The three shared pieces (the `NotificationEvent` union, pure `findRecurringConflicts`, the pure iCal generator) are side-effect-free, so they're **copied** and guarded by `notifications-events.test.ts` (diffs the copy's event-type list against the client source) so drift fails CI. Update the copy if the client original changes.

### D38. Email persists the client-computed event (doc-then-trigger), not server re-derivation
**Why:** At each call site the client already computes the exact discriminated-union event + payload. Persisting THAT (option a) is less code and a single source of truth vs. re-deriving events from Firestore diffs server-side (option b), which would duplicate the transition logic and can't reconstruct events that aren't 1:1 with a single write. `deliver()` writing a `mail` doc is the one-file change the D26 stub promised.

### D39. Stripe written but inert; billing gated behind `config/billing.enabled`
**Why:** The billing engine must exist but must not move money before David is ready. Two gates: (1) nothing charges until deployed on Blaze; (2) `quarterlyCharge` dry-runs (computes totals + writes invoices, skips the real PaymentIntent) unless `config/billing.enabled === true` (default false, flipped from the AdminSettings Billing tab). Session code uses Stripe **test mode** only. Card capture uses Elements (card data browser→Stripe, out of PCI scope); `hasPaymentMethod`/`stripeCustomerId` became **server-write-only** (rule-enforced + tested).

### D40. Client Stripe degrades gracefully when no publishable key is set
**Why:** Real Elements capture needs `VITE_STRIPE_PUBLISHABLE_KEY` + deployed functions. Without the key (today / local dev), the family wizard shows a "card at launch" fallback that still lets onboarding complete, so the app stays runnable while the backend is stood up. Real capture activates automatically once the key is present.

### D41. First security-rules unit tests; isolated `firestore-tests/` package
**Why:** Backlog flagged rules emulator tests as the top outstanding security gap. Added `@firebase/rules-unit-testing` (11 cases, emulator) covering every rule changed this session. It peers `firebase@11` while the client is on `firebase@12`, and `functions/` needs `firebase-admin@13` — so `functions/` and `firestore-tests/` are **isolated packages** (own node_modules) to avoid peer-dep conflicts rather than forcing incompatible resolutions into the client tree.

### D42. npm advisories: functions prod = one upstream `uuid`; dev-only otherwise
**Why:** The new `functions/` prod deps show 8 *moderate* advisories, all a single transitive `uuid` bounds-check issue pulled via Google's `@google-cloud/*`/`teeny-request` inside `firebase-admin`. Fixing needs an upstream Google bump; forcing it downgrades `firebase-admin` to v10 (breaking, net-worse). High/critical advisories are all dev-only `vitest`/`vite`/`esbuild` that never ship in the deployed bundle. Documented in `docs/security-audit.md` rather than force-breaking the toolchain — same posture as D-series client advisories.

---

## Phase 9 — Event wiring + in-app messaging removed (2026-08-05)

### D43. Fired the 3 application notification events
**Why:** The email backend handled all events, but `application_approved` / `application_rejected` / `application_status_updated` had no client call site — so once deployed, approving a nanny would email nothing. `useAdminActions` `approve`/`reject`/`advanceStage` now fire them after the write (fire-and-forget, per the D26/`useBookings` pattern). The needed `fullName`/`role` were already held by the caller (`AdminPeoplePage` row / `AdminDashboard` `ApplicationList`), so the signatures were widened rather than adding a Firestore read.

### D44. In-app messaging removed entirely (product veto)
**Why:** The client vetoed in-app messaging. Removed the whole feature, not just its notification: `MessagesPage`, `useMessages`, the `/messages` routes + sidebar items (all 3 roles), the `Message`/`Conversation` types, the `conversations`+`messages` Firestore rules block + the `conversations` composite index, the `new_message` `NotificationEvent` variant (client + functions copy + template + recipient routing + their tests), the dashboard "Messages" preview cards (family + nanny, with their now-orphaned `ArrowRight`/`cn` imports), and the messaging references in the seed script. The drift-guard count dropped 12→11 events. **Reverses** the messaging parts of D26 (the `new_message` event) and D-series message rules (firestore.rules item f). Note: this leaves the **nanny cancellation request channel** an open business decision — the spec routed it through admin messaging (now gone); handled off-platform until Lucy decides. The `mail` outbound-email collection is unaffected — that is not user messaging. CLAUDE.md still contains the old messaging spec (Part 12, §4.8/4.9, admin §9, nav lists); it is left as historical spec rather than rewritten, superseded by this decision.

---

## Phase 10 — Billing safety, reliability, and pay-rate matching (2026-08-10)

### D45. quarterlyCharge claims the cycle BEFORE charging (double-charge fix)
**Why:** The loop read due families, created a Stripe PaymentIntent, and advanced
`nextChargeDate` *afterwards*. A function timeout or scheduler retry mid-loop would
re-charge every family already processed — with real money, on Blaze day. Now the cycle is
advanced inside a transaction that bails if another run already moved `nextChargeDate`
(the claim-then-act pattern already proven in `onMailCreated`), the Stripe call carries an
`idempotencyKey` derived from the pre-generated invoice id, and `maxInstances: 1` prevents
interleaved runs. A failed charge deliberately does NOT roll the cycle back — the invoice
records `failed` and raises a `billing_alert` for explicit admin retry; rolling back would
re-charge on the next run.

### D46. Added the missing composite index for the billing bookings query
**Why:** `quarterlyCharge` queries `bookings where familyId == X and status == 'confirmed'
and date >= Y`. No composite index matched it, so it would have thrown on its first real
run. `families where nextChargeDate <= today` is a single-field inequality and needs no
composite index — deliberately not added.

### D47. New `quarterly_invoice` notification event (11 → 12 variants)
**Why:** `quarterlyCharge` ended with a bare `// Queue the invoice email` comment: families
would have been charged and never sent an invoice. There was no suitable existing variant
(the union had no billing events at all), so one was added to the client union AND the
functions copy, with its template case and family-only recipient routing — it carries no
`nannyId`, so it needs an explicit case rather than falling through to the booking branch.
The drift-guard count moved 11 → 12. Enqueueing is wrapped so a mail-queue failure can
never abort a billing run.

### D48. Stripe webhook dedupes by event.id and acks handler errors with 200
**Why:** Stripe redelivers events and retries any non-2xx. `markInvoice` is a merge and so
idempotent by luck, but `billing_alerts.add()` is not — replays raised duplicate admin
alerts. Each `event.id` is now claimed in a `stripe_events` marker doc (server-only,
explicitly deny-all in the rules) and replays ack early. Handler errors return **200**, not
500: the event is already claimed so a retry would be ignored anyway, and 5xx only makes
Stripe retry for days and eventually disable the endpoint. Signature failure still returns
400, and a failed *claim* still returns 500 so the event isn't dropped.

### D49. ErrorBoundary wraps the app, outside AuthProvider
**Why:** No error boundary existed anywhere, so any render-time throw white-screened the
whole app — for a parent mid-booking, indistinguishable from "the platform lost my
booking". Placed OUTSIDE `AuthProvider` so a throw in the one component every route
depends on is caught too. Uses the shared `Button`: DESIGN_SYSTEM.md nominates
`bg-ll-terra` for CTAs, but white-on-terra is only 2.67:1 and `Button` already resolves
this to `terra-deep` (4.64:1) — a documented trap worth not re-stepping into. This also
added the repo's first component test; `@testing-library/react` had been installed but
unused.

### D50. Admin hooks return `{ items, error }` — an outage must not look like an empty queue
**Why:** `useAllBookings` / `usePendingApplications` / `useBillingAlerts` degraded a
permission error or outage to an empty array, which renders identically to "nothing to
do". An admin seeing an empty approvals queue would reasonably conclude there are no
pending applicants while real people sat unreviewed — and the dashboard actively said
"Nothing needs your attention right now." Signatures changed (9 call sites across 4 pages)
rather than smuggling the error onto the array. New `LoadErrorNotice` renders in place of
the empty state.

### D51. Pay rates: integer cents, soft-downgrade, snapshot on the booking
**Why:** Three choices, each with a live alternative:
- **Cents, not dollars** — matches the `config/billing` precedent and keeps Firestore-rules
  comparisons exact (no float bounds checks).
- **Soft-downgrade, not hard filter** — a non-overlapping nanny stays listed and bookable,
  flagged "outside your budget", and booking one creates a `pending` request the nanny
  accepts or declines. This mirrors the existing `withinHours → pending` rule rather than
  inventing a second pattern; hard filtering would hide supply and could empty the
  directory for a family with a low budget.
- **Snapshot on the booking** — `rateMinCents`/`rateMaxCents`/`rateAgreed` are written at
  creation so a later profile edit can't retroactively rewrite an agreed rate, and rules
  make the snapshot immutable for both parties (admin retains override). Where the ranges
  overlap the snapshot is the overlap window; where they don't it's the nanny's asking rate
  with `rateAgreed: false`, so a nanny never accepts on a wrong assumption.

Ranges are **optional** and a missing range matches permissively — accounts predating the
feature must not vanish from the directory. Every surface showing a rate also renders
`<RateDisclaimer>`: Little Lamb is not an employer and does not process wages, so a rate
must never read as one the platform sets, collects, or guarantees.

`resolveBookingStatus` moved into the pure `src/lib/rates.ts`, lifting the booking status
rules out of a click handler so they are unit-tested for the first time.

### D52. Nanny wizard gained "Your rate" as the LAST step
**Why:** Wizard steps are hardcoded integers throughout (`setStep(2)`, `step === 3`), so
inserting a step mid-flow means renumbering every subsequent branch — exactly where bugs
hide. Appending it as step 4 leaves indices 0–3 untouched. The family side instead got its
budget fields appended to **step 0**, avoiding renumbering entirely and keeping that wizard
at 3 steps (its step 2 is the payment step, which must stay last).

---

## Phase 11 — Operational hardening (2026-08-11)

### D53. CI: two jobs, three `npm ci`, and root lint deliberately excluded
**Why:** There was no CI of any kind — 111 green tests ran only when someone remembered,
while D37 already claimed "drift fails CI". Shape is driven by two facts found in the repo:
this is **three independent npm projects** (root, `functions/`, `firestore-tests/`), not a
workspace, so CI needs three `npm ci`; and `npm run test:rules` starts its own Firestore
emulator, needing **Java**, so it gets a separate job rather than slowing the fast path.
Steps are separate rather than the existing `test:all`, which chains with `&&` and would
hide every failure after the first.

**Root `npm run lint` is NOT in CI** because it is broken: the script is `eslint .` but the
root project has no eslint dependency and no config, so it exits **127**. A step that always
fails is worse than no step, and "fix it by deleting the assertion" would be worse still —
so it is excluded, called out in the workflow comment, and tracked in `Backlog.md`. Client
code is currently lint-unchecked; `tsc --noEmit` is the only static gate.

Each gate was verified to actually go **red** (broken assertion → `npm test` exit 1; type
error → typecheck exit 2 and functions build exit 1) and green again when restored. The
workflow has still never run on a real runner — noted in the file itself.

### D54. App Check enforced on callables ONLY, never on the waitlist rule
**Why:** App Check was inert in two independent ways: the site key is empty in every env
*and* nothing enforced it server-side, so pasting a key in would have protected nothing.
Enforcement now exists on both `onCall` handlers, plus a production warning when the key is
missing so failing open is visible rather than silent.

Deliberately **not** enforced in `firestore.rules`. The public waitlist create is the only
live conversion path on the site; a misconfigured key there would take the signup form
offline, which is a worse outcome than the abuse it prevents. Waitlist abuse is addressed by
the quota work (D55) instead. `docs/security-audit.md` §14 was marked ✅ and claimed backends
accept requests only after attestation — downgraded to ⚠️ with the real state stated.

### D55. Mail quota: `createdBy` + metering inside the existing claim transaction
**Why:** Any signed-in user could enqueue unlimited `mail` docs — an email-amplification
vector billed to our Resend account once functions deploy. Metering needs an attributable
author, and mail docs carried only the *event*, so the client now stamps `createdBy` and the
rule pins it to `uid()` (a forged author would let a flood be attributed elsewhere, defeating
both the meter and the audit trail).

The counter is read-modify-written **inside the transaction that already claims the doc**,
not in a second one: concurrent floods then contend on the same counter instead of racing
past a separate check. Over quota resolves the doc to a terminal `quota_exceeded` and never
calls the provider. Server-enqueued mail (`quarterlyCharge`, `recurringAutoCancel`) carries
no `createdBy` and is exempt — it is our own scheduled code. `mail_quota` is server-only and
**not even admin-readable**: a counter a client could reset is not a counter.

Window is a UTC day bucket rather than a true sliding window — a sliding window needs every
prior send's timestamp (unbounded array or a read per send). A burst straddling midnight can
get ~2x the cap briefly, which is irrelevant for an abuse ceiling set far above honest usage.

### D56. Bundle: the landing win came from a dynamic import, not from code splitting
**Why:** Lazying 18 post-auth routes cut app first-paint 1,002,848 → 891,919 (**−11%**), but
did **nothing** for the landing page — all its chunks load on first paint anyway, so
`manualChunks` only redistributed bytes across files. Splitting a bundle is not shrinking it.

The real cause was a static `firebase/firestore` import in `src/landing/waitlist.ts` pulling
~292KB into first paint for a single `addDoc` most visitors never trigger. Moving it to a
dynamic import at submit time took landing first-paint from 591,559 → **287,720 (−51%)**. All
validation runs before the write, so error paths never touch Firebase. This is the only
bundle real users load today, since the app has never been deployed.

### D57. The planned `recurringAutoCancel` N+1 did not exist; the real cost was the scan
**Why:** The plan called for memoizing per-nanny availability reads. On inspection
`recurringCore.ts:64` **already dedupes** with a `Set` — the callback is invoked once per
unique nanny, not per booking. No cache was added: it would have been dead code that looks
like a fix and measures as nothing. A read-count regression test was added instead (verified
to fail when the dedupe is removed).

The genuine cost was `listCandidateBookings` scanning **every** future recurring booking
hourly with no upper bound, growing forever as families book further out. Since the rule only
ever acts within 48h, a 4-day horizon was added — correct and free.

### D58. Listener caps must announce themselves, especially where lists are COUNTED
**Why:** Four hooks live-listened to entire, forever-growing collections. Capping at 200 is
the easy half; the important half is that silent truncation is the same class of bug as D50
(a failed read rendering as an empty queue) — a partial list that looks complete produces
confident wrong conclusions. `AdminList` gains `truncated` and the UI surfaces it.

Analytics and Billing get a **stronger** warning than the plain list pages, because they
don't list — they **count**. Revenue, family-to-nanny ratio and completion rate are all
derived by filtering these arrays, so a capped read makes those figures silently *wrong*
(understated), not merely short. Those pages now say the numbers are indicative.
`useNannyDirectory` also still swallowed errors (the one hook D50 missed) — a failed read
told families "No nannies yet" when the network was fine.

### D59. One flat ESLint config per npm project — and the regression that taught us why
**Why:** Root `npm run lint` was `eslint .` with no eslint dependency and no config, so it
exited 127 and was deliberately excluded from CI (D53). All client code was lint-unchecked.

ESLint 9 + flat config at root, with `react-hooks` as the load-bearing plugin: every admin
listener is a `useEffect` returning an `onSnapshot` unsubscribe, so `exhaustive-deps` is the
rule that catches a stale listener. It immediately paid for itself by validating D60's
dependency arrays. Non-type-checked preset on purpose — the type-aware one duplicates the
`tsc -b` step that already runs separately.

**The regression:** ESLint resolves config by walking **up** the tree, so the new root flat
config switched `functions/` into flat mode too, silently ignoring its `.eslintrc.cjs` and
rejecting `--ext .ts`. `firebase.json` runs that exact script as a **predeploy hook**, so
`firebase deploy --only functions` aborted before uploading anything. A lint change broke the
deploy path. Fixed at the root cause: `functions/` gets its own flat config (as `.mjs`, since
the package must stay CommonJS) and is upgraded to ESLint 9 to match.

Both configs were probed with a deliberate unused variable before being trusted. A flat
config whose `files` glob matches nothing exits 0 and reports "no problems" — indistinguishable
from a clean run, and the exact failure this item existed to prevent.

### D60. Growing `limit()`, not `startAfter` cursors, for live admin lists
**Why:** D58 capped four listeners at 200 with a notice, which bounded cost but left older
records **unreachable** — the notice said "check back here once paging is added".

Cursor pagination would mean one live listener per page (AdminBillingPage mounts three of
these hooks at once, so five expansions = fifteen listeners), plus stitching several
independent `docChanges()` streams back into one ordered array. A doc deleted from page 1
does not shift page 2's window, because each cursor is pinned to a snapshot of a document
that may itself have been edited or removed. Since Analytics and Billing **count** these
arrays and D58 is explicit that miscounting is the failure mode that matters, correctness
beat efficiency: one listener over one ordered array is correct by construction.

**The trade, stated rather than hidden:** widening re-reads the whole window, so five
expansions of 50 cost 750 reads rather than 250. Acceptable — a handful of internal admins,
expansion is a deliberate click not infinite scroll, and the previous code already
re-downloaded up to 200 docs on *every write*. Page size 200 → 50 makes the common case
(one page, nobody clicks) cheaper than before.

`useNannyDirectory` was deliberately **excluded**: it is a one-shot `getDocs`, and forcing it
into a snapshot-shaped helper would either convert the directory to a live listener for every
family and nanny on page load, or bolt a single-caller branch into the hook.

### D61. `truncated` is not optional, and two pages were dropping it
**Why:** Found while migrating. `AdminDashboard` dropped `truncated` from all three of its
hooks while deriving its queue by filtering a bounded window client-side — so a partial read
rendered *"Nothing needs your attention right now"*. Same-day booking requests are the #1
action item on that page. `AdminPeoplePage` dropped both `truncated` **and** `error`, so a
permission failure rendered "Nobody in this list" — the D50 bug, still live.

Both are the same lesson D50 and D58 already recorded: a partial or failed read that renders
as an empty one produces a confident wrong conclusion. The type system can't enforce this —
destructuring is free to ignore a field — so it needs a review habit, not just a return type.

### D62. Firestore indexes had never been deployed, and no script deployed them
**Why:** `firestore.indexes.json` declared 6 composite indexes; no npm script shipped them and
they were absent from `littlelamb-sb`. Both scheduled functions query against them, so each
would have thrown `FAILED_PRECONDITION` on first run — a runtime failure a functions deploy
does not surface. Added `deploy:indexes:{staging,prod}` and deployed to prod. Indexes are
schema only: nothing billable, safe ahead of the functions themselves.

### D63. Reset paging during render, not in an effect — two bugs from one misplacement
**Why:** Found by adversarial review of D60, then verified with probes rather than accepted on
argument. Resetting `pages` in a `useEffect` keyed on `buildQuery` caused two distinct failures:

1. **A wasted listener per query change.** React ran the subscribe effect first — with the NEW
   query but the OLD page count — then applied the reset, tearing it down and re-subscribing.
   Measured window sizes `[20, 10]`: roughly a full extra window of document reads on every
   role switch.
2. **Stale rows from the previous query rendered during the switch.** `items` and `error`
   survived the reset. This is user-visible because React does **not** remount
   `AdminPeoplePage` across `/admin/nannies` → `/admin/families` — same component type at the
   same tree position, so the instance is reused. Nanny rows rendered briefly under the
   "Families" header with family-labelled approve/reject buttons wired to `role="family"`.

Both share one root cause, fixed by React's documented "adjusting state when props change"
pattern: compare the previous `buildQuery` during render and correct state before anything
commits. No stale frame is shown and no listener opens against the wrong window.

Also noted and deliberately NOT changed: `loadMore` calls `setLoadingMore` inside a `setPages`
updater, which is impure. Testing showed it produces no wrong behaviour — StrictMode discards
the extra invoke rather than double-incrementing, and a real double-click lands in separate
React batches (plus `Button` disables itself via `loading`). It is a style violation, not a
correctness bug, and "fixing" it would have been churn dressed as rigour.

### D64. LazyMotion does NOT shrink the landing bundle — measured, reverted, closed
**Why:** The landing page is the only bundle real users load today: 287,720 bytes first paint,
of which framer-motion is 122KB (42%). `LazyMotion` + `domAnimation` was the obvious next
lever and had been named in two successive handoffs.

**It was built, measured, and made things worse: 287,720 → 289,817 bytes (+2,097).** The split
itself worked — a 29KB async chunk containing the animation features was correctly emitted and
deferred — but framer-motion's *core renderer* (~120KB) is a static dependency of the `m`
components themselves and cannot be deferred by any configuration. So the page paid for an
extra request and got nothing back.

Two things were found along the way and are worth keeping:
- `manualChunks: { motion: ['framer-motion'] }` actively defeats `LazyMotion`, forcing the
  library back into one eagerly-preloaded chunk (measured: it grew to 150KB and stayed in the
  preload list). Any future attempt must exclude the landing target from that map.
- The measurement was only trustworthy because the baseline was re-measured from a clean
  `git stash` in the same session, rather than compared against a number from a previous one.

**The only real lever left is removing framer-motion from the landing tree entirely.** All 14
usages there are hover/tap effects (scale, translate, rotate) that CSS can express, which would
recover the full 122KB. **David decided against it** (2026-08-11): `DESIGN_SYSTEM.md` mandates
spring physics everywhere and explicitly bans "stiff transitions", and ~97KB gzipped loads
acceptably on 4G. The brand feel is worth more than the bytes on a marketing page.

**Do not re-attempt LazyMotion.** It is not an untried idea; it is a tried and rejected one.

### D65. The functions deploy was never actually live — `@firebase/app` missing in the container
**Why this matters:** Two prior handoffs recorded "all 7 functions deployed." They were listed by
`functions:list` but **every one was in `state: FAILED`** — registered resources whose Cloud Run
containers never started. The public URLs returned the Cloud Run "no service" 404. Nothing worked:
no email, no billing, no waitlist notification. A launch off that state would have shipped a dead
backend that *looked* deployed.

**Two stacked causes, found this session (2026-08-11 late):**

1. **Stale HTTPS stubs blocked every redeploy.** An early, incomplete deploy had registered the
   functions as **HTTPS**-triggered. The current code defines them as event/scheduled/callable, so
   every later deploy hit `Changing from an HTTPS function to a background triggered function is not
   allowed` and left them FAILED. Fix: `firebase functions:delete <all> --force`, then deploy fresh.

2. **The real container crash: `Cannot find module '@firebase/app'`.** Read from the Cloud Run logs
   (`firebase functions:log`), not guessable from the deploy output. The require chain is
   `firebase-functions/lib/v2/providers/database.js` → `firebase-admin/lib/database` →
   `@firebase/database-compat/dist/index.standalone.js` → `require('@firebase/app')`. That package
   is **not a declared dependency anywhere in the `firebase-admin@13.10` / `firebase-functions@6.6`
   tree**, so it is absent from the pruned `/workspace/node_modules` the container builds — even
   though we use no Realtime Database at all (the v2 barrel eagerly loads the RTDB provider). It
   boots locally only because a dev machine's `node_modules` happens to resolve it transitively.

   **Fix: pin `@firebase/app` (`^0.11.5`) directly in `functions/package.json`** so it ships to the
   container. `@firebase/util` stayed at 1.15.2 (npm kept the tree consistent). Verified: the exact
   failing `require('@firebase/app')` now resolves, `lib/index.js` loads, 44 functions tests green.

   **Do NOT remove `@firebase/app` from `functions/package.json`** — it looks unused (nothing in our
   code imports it) but it is load-bearing for the container. This is the classic "phantom
   dependency" trap; the five earlier code-level hypotheses in the handoff (module-scope `.value()`,
   pdfkit, Node 22-vs-20, `lib/` not shipping, missing runtime deps) were all wrong because they
   never read the container log.

**Verification that the backend is actually live** (not just listed): every function shows
`state: ACTIVE` in `functions:list`, and `stripeWebhook` returns HTTP **400** ("Missing signature")
— not 404 — to an unsigned POST.

### D66. Test-first is a hard rule, because three shipped bugs prove it
**Why this matters:** `nextChargeDate` never initialized (billing invoiced nobody), booking emails
dead at four call sites, and a decline notifying the wrong party. **In all three the code looked
correct and the existing tests passed.** Tests written after the fact assert what the code *does*,
not what it *should* do — which is exactly why none of them caught these.

So: write the test, **run it and watch it fail for the right reason**, then implement. A test that
passes on its first run is suspect — either the behavior already worked or the assertion is wrong.

"The right reason" is load-bearing. During this session an agent wrote a failing test that failed
with `TypeError: initialBillingCycle is not a function` — a missing-export error, which proves
nothing. It correctly rejected its own test and rewrote it to drive the real shipped callable,
getting `expected undefined not to be undefined`. That is the difference between a test that
demonstrates a bug and one that merely fails.

Where a test passed on the first run, the fix was verified by **sabotage** — re-breaking the
implementation and confirming the assertion bites. Recorded in `CLAUDE.md` § Testing.

### D67. The billing backfill starts a fresh 90-day cycle and never backdates
**Why this matters:** D65-era families have no `nextChargeDate` and are invisible to billing
forever. The obvious fix — reconstruct each family's real cycle from their signup date — is
actively dangerous.

The due query is `where('nextChargeDate','<=',today)`. **`<=` means today counts as due.** So any
backdated value makes a family immediately due *and* backdates `cycleStart`, and `cycleStart` is
the lower bound for counting billable bookings — so the first invoice would sweep in every booking
ever made. For a family with 40 historical bookings that is a $65 surprise instead of $25.

**This is not made safe by billing being off.** `enqueueMail` sits *outside* the `if (enabled)`
block (`quarterlyCharge.ts:227`), so a due family receives a real invoice email even in dry-run.
Dry-run protects the card, not the inbox.

Everyone therefore gets a fresh 90-day cycle from the day of the backfill; nobody is billed for
anything predating it. The pre-launch revenue forgone is zero. The decision is delegated to
`initialBillingCycle()` — the same unit-tested function `savePaymentMethod` uses — so the backfill
and the live path cannot drift, and re-running is a no-op.

Families without a card are skipped deliberately: they can never be charged, and their cycle should
start when they actually become billable, which `savePaymentMethod` already handles.

### D68. The local no-op mail transport is gated on TWO conditions, not one
**Why this matters:** the feature is "don't send email locally." The failure mode that actually
hurts is the inverse — `MAIL_TRANSPORT=noop` leaking into production and **silently** killing every
approval, booking confirmation and invoice. Silent, because a no-op returns success, so `mail` docs
would read `status: 'sent'` while nothing was delivered.

So the guard requires `MAIL_TRANSPORT === 'noop'` **and** `FUNCTIONS_EMULATOR === 'true'`.
`FUNCTIONS_EMULATOR` is set only by the emulator runtime and never by deployed Cloud Run —
`firebase-functions` trusts the same signal internally. A stray flag in production is therefore
inert rather than catastrophic. The property is pinned by a test named for it, verified by removing
the second condition and watching that test fail.

It also sits *above* `getClient()`, so a no-op run never reads `RESEND_API_KEY` and works with no
key configured at all.

### D69. Don't use the pubsub emulator to test scheduled functions — call the function
**Why this matters:** the obvious path (add `"pubsub"` to `firebase.json`, trigger the schedule)
looks right and is a dead end. **The emulator does not run a cron.** `onSchedule` merely registers
a Pub/Sub topic (`firebase-tools/lib/emulator/functionsEmulator.js:788`), so "triggering" it means
hand-publishing a base64 envelope to a topic whose name you have to guess from the region-qualified
trigger id.

Calling the extracted `runQuarterlyCharge(deps)` directly is strictly better: `now` is injectable
(so cycle boundaries are testable — the pubsub path hardcodes `new Date()`), `enabled` is explicit
rather than depending on a Firestore doc, and it returns `{invoiced, skipped}` instead of requiring
log scraping. That is what the extraction in D-billing was for. `scripts/run-billing.mjs`.

### D70. Launch with billing OFF; the wizard's "add a card later" fallback is the launch posture
**Why this matters:** Little Lamb has no EIN yet, so Stripe business verification can't complete and
live payments are impossible before launch. Rather than block launch on money, we ship with
`config/billing.enabled = false` (its current, safe state) and turn it on post-EIN.

**Decision (David, 2026-08-30):** the family setup wizard's PaymentStep already has a graceful
fallback for "Stripe not configured" — a "secure card capture activates at launch, you won't be
charged today" acknowledgement that lets onboarding complete without a card. **That fallback is the
launch posture**, not test-mode Elements. So at launch the card step must resolve to the fallback,
not to a live/test card field. Concretely: `stripeEnabled` (publishable key present) must be *false*
in the launch build, or the step must otherwise route to the fallback. Card capture returns when
billing is turned on. Everything else in onboarding/booking/matching works fully with billing off;
the only missing capability is the automated quarterly charge, reconciled by hand for early families.

### D71. The week/hour calendar (F2) is in scope for v1
**Why this matters:** it was deferred to post-MVP when found (Backlog F2), but it's the biggest gap
between the shipped month-only click-a-day calendar and CLAUDE.md §6.1/§6.2 (Month/Week/Day/List +
drag). **Decision (David, 2026-08-30): build it for v1.** One shared week/hour grid component serving
both the family calendar and the nanny availability editor (nanny adds drag-to-set-availability on
top), so they can't drift. It is sequenced *after* the launch-gating work — the app is deployable
and testable without it, so it must not block the first deploy or the three-role pass.

### D72. Ship the live-billing-rates fix (M1) now, even though billing is off
**Why this matters:** three UIs hardcode `SUBSCRIPTION = 25` / `PER_BOOKING = 1` while the server
reads `config/billing`; `useBillingConfig()` already exists. It was held for David's review because
it touches money *display*. **Decision (David, 2026-08-30): ship it now.** With billing off nothing
is charged, so this is the *safest possible* window to correct the display — no risk of a
charge/estimate mismatch during the change, and it's done before billing is ever turned on.

### D73. New brand logo, and a warm sticky-note marketing page (2026-10-29)
**Why:** David supplied the new brand kit: a sleeping-lamb line drawing with a handwritten
"Little Lamb Nannies" wordmark, in sage, terra, ink and white (iCloud `Marketing/Brand/`). He also
asked for the marketing page to feel family-oriented rather than like a developer startup:
sticky notes, handwriting, and warm rounded shapes. The copy should lead with the two kinds of
help: **last-minute care** (same-day and short-notice posts that go to the whole circle) and
**ongoing care** (weekly recurring bookings with a familiar nanny).

- **Logo:** transparent PNGs, cropped and resized into `public/brand/`. `Logo` and `LambMark` now
  render those images, so the change reaches every app surface without touching call sites.
  `withSubline` is deprecated and ignored, because the wordmark already says "Nannies".
- **Favicon:** a white lamb on a sage rounded square, used by both builds.
- **Tokens:** the brand kit's exact colours are added as *new* tokens (`ll-paper`, `ll-brand-*`,
  `ll-note-*`) and used only on the landing page. The app's audited `ll-sage` / `ll-terra` scales
  are unchanged, so no app contrast changes. The base brand hues fail AA under white text, so
  buttons and links use the `-ink` shades.
- **Copy rule:** every claim on the page maps to something the product does, and is commented next
  to it in `LandingPage.tsx`. Pricing is still never shown.
- **Not done:** the app's `src/pages/public/HomePage.tsx` (an older near-copy of the landing page,
  not live) keeps the old layout.

### D74. Nanny profile overhaul — photo-first cards, fun fact, accessible intro video (2026-11-04)
**Why:** David is about to fill in real nanny data and wants the nanny-facing experience to
showcase each person with "maximum ease" — a scannable, warm, "Tinder-style" directory card
(name + fun fact over the photo) and a full profile whose intro video starts as you read, so you
hear the nanny's voice. UX research (NN/G text-over-image + marketplace-trust; W3C WCAG 1.4.2)
shaped two deviations from the literal brief, both confirmed with David:

- **Trust below the photo, not on it; "years of experience", not age.** The photo carries the
  personality (name + a one-line `funFact` over a bottom gradient scrim, contrast-safe on any
  upload). The background-check chip, experience and badges sit BELOW in a rigid, identical layout
  on every card so families can compare — DESIGN_SYSTEM.md §Trust Signal Hierarchy and NN/G both
  put vetting as the top signal. A raw caregiver age reads dating-app; experience reads
  professional, so we did NOT add an age field. (David picked "Tinder-style, warm-professional".)
- **Intro video autoplays MUTED + one-tap unmute, never auto-sound.** WCAG 1.4.2 forbids
  auto-playing audio >3s without a stop/volume mechanism, and merely opening a profile is not a
  user request for sound. `IntroVideo` autoplays muted + looping with native controls always on,
  and a labelled "Tap to hear [FirstName]" button that unmutes from the start — a user-initiated
  action, so compliant. (David picked "Autoplay muted + one-tap unmute".)

**What changed:**
- New `funFact?: string` on `NannyProfile` (≤120 chars), guarded in `firestore.rules`
  (`strMax('funFact', 120)` on nanny create+update). Optional; every reader tolerates absence.
- New `src/components/NannyCard.tsx` (the directory card) and `src/components/IntroVideo.tsx`
  (the accessible video), both unit-tested first (test proven to fail before the code existed).
  `NanniesDirectory` now renders `NannyCard`; the shared `NannyProfilePage` renders `IntroVideo`
  and the fun fact.
- Fun-fact field added to the nanny setup wizard (Photo & bio step) and the nanny My Profile
  editor (+ a "Fun fact" tick in the completeness indicator). Seed data gets a `funFact` on all
  12 nannies.

### D75. Landing page re-skinned to the app's design language — sticky notes retired (2026-11-04)
**Why:** The sticky-note / colour-blocked-band marketing page from D73 read as a separate,
"fun creative" microsite, not as the front door of the actual product. David asked that the
public page match the app's design — readable first, still warm and playful. Making the public
site and the (unfinished) app look like one product also lowers the trust cost of the eventual
hand-off from waitlist to real app.

**What changed (landing only — no app-behaviour change):**
- `src/landing/pages/LandingPage.tsx` and `src/landing/components/LandingShell.tsx` rewritten in
  the app's own vocabulary (the same DESIGN_SYSTEM.md tokens the app's `HomePage`/`PublicShell`
  use): cream page, blurred cream nav with the sage logo (not a solid sage bar with the white
  logo), `eyebrow` mono kickers, Caveat `display-*` headings over readable DM-Sans `ll-warm-gray`
  body, `rounded-ll-card` cards on `ll-cream-dark/60` with warm `shadow-soft`/`shadow-pop-*` and a
  subtle tilt on hover, `Blob`/`Grain`/`DrawnUnderline`/`FloatLoop`/`Sparkle` accents, and the
  periwinkle `trust-chip` as the recurring vetting motif.
- **Retired the sticky-note aesthetic outright:** removed the `.sticky-note`/`.sticky-tape` CSS
  from `index.css` and the landing-only tokens from `tailwind.config.js` (`ll-paper`,
  `ll-brand-*`, `ll-note-*`, `ll-sand`, `ll-sage-wash`) — all now unreferenced. `landing.html`
  `theme-color` moved from paper `#FAF6F0` to app cream `#F5F0E8`. The `white` logo tone is no
  longer used anywhere.
- **Kept everything that matters:** all section content (tonight/weekly dual pitch, two kinds of
  care, how-we-vet, how-it-works, for-nannies, who-we-are, bottom CTA), the single-page anchor
  nav, and the waitlist/contact modal (`WaitlistModal` was already on the app's component library,
  so it was untouched). Every claim still maps to something the product does, commented inline;
  pricing is still never shown.
- **Supersedes D73's token note.** The brand hex values still live in the logo artwork
  (`public/brand/*`); they are just no longer Tailwind tokens. The app's audited `ll-sage` /
  `ll-terra` scales are unchanged.
- **Not done:** the app's `src/pages/public/HomePage.tsx` (an older near-copy, not live) already
  used this same language, so it needed no change.
- Verified: typecheck + ESLint clean on changed files; both `build` (app) and `build:landing`
  succeed.

### D76. Family calendar → Google-Calendar-style week view + drag-to-create (2026-11-04)
**Why:** executes the deferred booking design pass (Backlog BK-1/BK-2, scoped for v1 in D71).
David wants the family calendar to feel like Google Calendar: a **week view as default** where you
**drag down a day column** to define a time slot, which opens a popover pre-filled with those times
— all in Little Lamb colours/feel, not Google's. Confirmed with David this session: Week+Month
toggle (week default); build this pass for the **family** calendar only but as a **shared,
reusable grid**; keep the current nanny `<Select>` dropdown for now and **defer** the
recommendation-sorted nanny card picker (Task 3 / BK-6) because the matchmaking logic that would
drive "most-recommended bubbling" doesn't exist yet.

**Hard line held — presentation only.** None of the booking business logic changed:
`createBooking`, `resolveBookingStatus`, `resolveRecurring`, rate matching, and the 25h
job-board routing (`canBook`/`MIN_LEAD_HOURS`) are untouched. The week grid merely feeds the same
`start`/`end`/`nannyId`/`notes`/`recurring` state into the same `confirm()` path, so the three
money/notification bugs this project has already shipped can't recur through a UI rewrite.

**What changed:**
- New `src/lib/time.ts` (+ test, written first): `hhmmToMinutes`/`minutesToHHMM`/`snapTo15`/
  `resolveSlot` — the 15-minute snap and 1-hour minimum live in ONE place so the drag UI, manual
  time-input edits, and tests can't disagree. (Booking *business* rules stay in `bookingRules.ts`.)
- New `src/components/calendar/WeekGrid.tsx` (+ test, written first): time-axis (6am–10pm, 15-min
  rows) × 7 day columns; pointer-drag down a column → `onCreateSlot(date, start, end)`; past-day
  columns inert (mirrors `MonthGrid`); per-day keyboard "+" button as the pointer-free a11y path;
  booking blocks reuse `MonthGrid`'s glyph+colour+aria status convention (WCAG 1.4.1); optional
  `availability` prop shades the selected nanny's "usually free" bands (a cue, never a block).
  Props carry `availability` + `labelWith` so the nanny availability-editor view can reuse the
  same grid later (Backlog's "ONE shared component").
- `src/pages/family/FamilyCalendarPage.tsx`: `view` state (default `week`) + Week/Month segmented
  toggle; prev/next pages by week in week view, by month in month view; renders `WeekGrid` or
  `MonthGrid`; wires `onCreateSlot` into the existing modal (now the drag-filled event popover);
  time inputs `step={900}`.
- Deferred to **BK-6**: nanny card picker + secondary bio modal + recommendation bubbling.
- Verified: `time` (8) + `WeekGrid` (8) + `FamilyCalendarPage` (14) green; typecheck + ESLint clean
  on changed files; `npm run build` (app) succeeds. Full suite + visual `npm run demo` pass pending
  (David runs the demo).

### D77. Sticky-note design restored as the primary system + legal-model realignment to a job-listing service (2026-11-19)
**Why this matters — and why it reverses D75.** David asked to bring back the D73 "sticky-note"
aesthetic (paper background, taped notes, handwriting, warm brand bands) as the app's PRIMARY
design language, with the marketing HomePage leading and the app matching it. That alone reverses
**D75** (2026-11-04), which had retired sticky notes in favour of the app's cream/blob language.
D75's reasoning (one product, lower trust-handoff cost) still holds — so we satisfy it the other
way: the whole app moves TO the sticky-note language, not the marketing page away from it.

He then attached the **Little Lamb LLC business plan (Fall 2026)**, which makes this more than a
re-skin. The business plan reclassifies Little Lamb as a **California job *listing* service, NOT an
employment agency** — a legal distinction that keeps LL out of agency-only rules (e.g. mandatory
TrustLine). The app today implements the OPPOSITE (agency) model in both copy AND logic, so the
redesign must realign the product. **Binding copy rules** (from the business plan):
- Forbidden words in user-facing copy: "vetted", "screened", "pre-screened", "agency",
  "match/matchmaking", "introduce", "recommend" (as LL picking sitters).
- LL must NOT claim to interview, meet, background-check, approve, or verify sitters. Families
  choose/interview/vet/hire/pay sitters themselves. LL only REMOVES profiles that break the Terms.
- Credentials (TrustLine, CPR, First Aid, references) → "self-reported, not verified by Little Lamb."
- Model: families post jobs → browse → book & pay the sitter directly. Motto "It takes a village.
  Find yours." Pricing: free for the first two bookings, then $150/year (sitters pay nothing).

**David's scope decisions (2026-11-19):** full model realignment (copy AND the real
approval/badge logic); noun usage is a "sitters & nannies" mix (keep `'nanny'` as the CODE
identifier — role/route/type/collection — rename only user-facing prose); fix the old-pricing
leaks AND state the new model; sticky-note full on public pages, paper+fonts+warmth on the app with
dense data UI kept readable; make sticky-note THE design system.

**Load-bearing facts that shape the safe path (no data migration in the main phases):**
- The sitter-approval invariant (nannies stay pending for admin review) is real, rules-enforced,
  and tested — this is the ONE genuine rules/auth reversal and is strictly test-first. The safe
  realignment: sitters self-activate at signup like families; admin keeps remove/deactivate (the
  business plan's own TOS-enforcement lever, reusing the existing `inactive`/`rejected` states).
- `'unmatched'` is a persisted BookingStatus enum — the WORD changes in UI only, the enum stays.
- `verifiedBadges` is a persisted, client-immutable array — "verified vs self-reported" collapses
  as presentation/copy; the data and the immutability rule stay.

**Phasing (see `.claude/plans/` + `session-log`):** 0 tokens/primitives, 1 legal copy + Terms page,
2 HomePage re-skin (deploy), 3 sitter self-activation (test-first), 4 app shell + light-touch
surfaces (deploy). Deferred as separate follow-ups: admin agency-tooling removal, dropping the
`'verified'` BadgeType / badge-array migration, a persisted ToS-acceptance checkbox.

**Foundation landed this commit (Phase 0):** restored the sticky-note Tailwind tokens (`ll-paper`,
`ll-brand-sage/-ink`, `ll-brand-terra/-ink`, `ll-note-butter/-sage/-blush`, `ll-sand`,
`ll-sage-wash`), the `.sticky-note`/`.sticky-tape` CSS, and a shared `<StickyNote>` + doodle
primitives (`CheckDoodle`/`ArrowDoodle`/`HeartDoodle`) in `src/components/theme`. No existing page
changed yet.

### D78. Affirmative, persisted Terms-of-Service acceptance at signup (2026-11-20)

Follows D77. Under the job-LISTING model, the family — not Little Lamb — is responsible for
choosing, interviewing, and hiring their sitter. The signup forms only carried a **passive** "by
creating an account you agree…" line, and nothing recorded that the user accepted. That is the
weakest possible footing for the exact liability the listing-service model is built to limit.

**Decision:** signup now requires an **affirmative, ticked** acknowledgment, and the acceptance is
**persisted**.
- New optional field `UserDoc.termsAcceptedAt?: Timestamp | null`. Its **presence is the
  acceptance**; its value records **when**. Stamped with `serverTimestamp()` in both
  `createAccount` and the first-time branch of `signInWithGoogle` (`src/lib/auth.ts`). Optional so
  every pre-existing account (which has none) still reads and writes.
- A required checkbox on **`/apply`** (`ApplicationPage`) and **`/signup`** (`SignupPage`), naming
  the duty ("I'm responsible for choosing, interviewing, and hiring my own sitter… I agree to the
  Terms of Service"). Both the email/password and the Google path are gated on it — neither
  `createAccount` nor `signInWithGoogle` fires without an acceptance to record.
- **`/login` left unchanged** (David's call): it is a sign-in screen for existing users; a Terms
  checkbox there is confusing. Its Google button can still provision a first-time account (which
  gets `termsAcceptedAt` stamped), but there is no on-screen tick on the login page.
- **Rules:** `firestore.rules` `termsAcceptedAtOk()` — if `termsAcceptedAt` is present it MUST be a
  `timestamp`, on both create and self-update, so a forged client can't store an arbitrary
  string/number in the legal record. Optional-by-absence preserved.

**Test-first** (behavioral): inverted/added tests before the implementation — `auth.test.ts` (stamp
on both paths), `firestore.rules.test.ts` (timestamp accepted, non-timestamp rejected),
`ApplicationPage.test.tsx` + new `SignupPage.test.tsx` (both signup paths blocked until the box is
ticked). Closes the "persisted ToS-acceptance checkbox" item deferred under D77.

### D79. The `verifiedBadges`→`selfBadges` "migration" is WON'T-DO — the split is a permission boundary (2026-11-20)

D77 deferred a "drop the `'verified'` BadgeType / migrate `verifiedBadges`→`selfBadges` (a real
migration)" item. On inspection (David confirmed the call), that migration is **not the right change
and will not be done** — the note's premise went stale once the D77 badge-modal reframe settled the
model. Recording so no future session re-attempts it:

- **The two arrays are a permission boundary, not a presentation duplication.** `nannies/{uid}
  .selfBadges` is **nanny-writable** (traits picked in the setup wizard). `nannies/{uid}
  .verifiedBadges` is **admin-only + client-immutable** by rule (`firestore.rules` nanny update:
  `verifiedBadges == existing().verifiedBadges`), written ONLY by `VerifiedBadgesModal` via
  `useNannyVerifiedBadges.save`. It records the credentials a sitter *reported* holding (TrustLine/
  CPR/First Aid) — the admin recording lever D77 deliberately KEPT when it dropped the "verified"
  *claim*. Merging the arrays into `selfBadges` would let a nanny self-add "CPR"/"TrustLine" to her
  own profile with no record of who entered it — a regression, the opposite of D77's intent.
- **The only real residue is cosmetic and not worth a migration.** The `BadgeType` discriminant is
  still literally the string `'verified'` (persisted as metadata in `config/badges`), though it now
  means "credential chip, self-reported" (periwinkle, no checkmark). That internal value is **never
  shown to a user** — the chip reads "CPR", and `Badge.tsx` renders the "self-reported, not verified
  by Little Lamb" tooltip regardless. Renaming it `'credential'` would need a real `config/badges`
  data migration + back-compat read for zero user-visible gain, so it is left as-is.

Net: KEEP the `selfBadges`/`verifiedBadges` split and the `'verified'` type value. Item closed.

### D80. Signup is account creation only — the setup wizard owns every profile question (2026-11-28)
David: the signup form must not ask anything the setup wizard asks. Before this, `/apply` asked
families for phone, children/ages, and special needs, and asked sitters for years of experience and a
personal statement. The wizard then asked all of it again, in better shape: structured children
with birthdays, an experience band, and a bio that writes the same `personalStatement` field.
- `/apply` and `/signup` now collect only **name, email, password, referral source, and the Terms
  acknowledgment** (D78). **Sitters keep Phone** because the sitter wizard never asks for it. Families
  give their phone in the wizard's contact step.
- `createAccount()` and `ApplicationAnswers` are left unchanged. Older accounts carry those
  answers, and the admin `ApplicationSummary` still reads them. The form just stops sending them.
- With admin pre-approval gone (D77, self-activation), the application answers had no reviewer
  left. The wizard data is the profile.
- `/apply` left panel: the old floating blob mask + sticker badges became taped sticky notes,
  matching the homepage (D77 paper language). The stale "holding page until approved" footer was
  rewritten too.

### D81. All descriptive text is ink (black), not warm gray (2026-11-28)
David asked for descriptive text to be black instead of the greyish `ll-warm-gray`. Every
`text-ll-warm-gray` (212 uses in 59 files: body, hints, subtitles, captions, inactive tabs) became
`text-ll-ink`. Kept on purpose: white text on filled buttons; `placeholder:text-ll-warm-gray/60`
(a black placeholder reads as a typed value); the faded `text-ll-ink/20` of the unfilled review
stars. Hierarchy now comes from size, weight and font (Caveat / DM Sans / DM Mono), not grey.
DESIGN_SYSTEM.md's `ll-warm-gray` row now says it is not for text.

### D82. `make-admin.mjs` targets the live project by default (2026-11-30)
The live site (littlelambnannies.com) runs on `littlelamb-sb-staging` (staging-as-prod,
2026-11-17), but the script was hardcoded to the unused `littlelamb-sb`. It now defaults to
`littlelamb-sb-staging`, accepts `--project` only from an allowlist (`littlelamb-sb-staging`,
`littlelamb-sb`), and keeps its refusals (emulator env, missing Auth user). If the account also has a
`families/` or `nannies/` profile, it warns and deletes nothing. Create admin logins with
**console → Authentication → Add user**, not app signup, so no stray family profile is made.
Service-account key patterns are gitignored. Becoming admin is still impossible in-app (rules).

### D83. Google-style TimeSelect replaces native `<input type="time">` (2026-11-30)
David disliked the native picker's segmented hour/minute blocks. `TimeSelect` is an editable WAI-ARIA
combobox. Typed times are accepted (`2:30p`, `1430`; an exact typed minute is kept), and the list
offers 15-minute options. End pickers start at the start time and label durations. Changing the start
shifts the end so the booking keeps its length, capped at 23:45 with no midnight wrap. Used in the
family booking modal, admin Create Booking, and the sitter availability editor. Logic lives in
`src/lib/timePicker.ts`.

### D84. Admin sees sitters the way families do (2026-11-30)
David asked for the admin Nannies page to match the family view. It now reuses the family
directory pieces: `NannyListCard` on the left and `NannyProfilePane` (with `canBook=false`) on the
right. The admin levers (status, Credentials, Reviews, Approve/Remove/Reinstate) sit in a bar above
the pane. They are extracted as `PersonActions`, so the family row list and the sitter pane behave
the same. The status tabs still filter from `users/{uid}`, and the profile joins in from
`nannies/{uid}`. A sitter with no profile doc gets a dashed "Profile not set up yet" card, and the
levers still work. The first sitter in the tab is auto-selected so the pane is never empty. Below lg
the pane stacks above the list. The admin Families page is unchanged.

### D85. Booking confirmations: newsletter email, add-to-calendar, opted-in texts (2026-11-30)
David asked for an email on every booking, plus a text with the same information. It should be
concise and newsletter-like, with an easy way to add the booking to any calendar.
- **Layout** (`functions/src/email/layout.ts`): table-based, inline-styled email HTML in the paper
  palette, with a plain-text part. A booking email has a headline written for the reader, a details
  "ticket" (date · time + length · other party · address) and a bookings-page link.
- **Role-specific copy:** recipients are split by audience (`resolveRecipientsByAudience`), and
  `deliver.ts` sends one email per audience, idempotency-keyed `${mailId}-${audience}`. When a
  sitter claims a job-board post, `open_booking_picked_up` now goes to `family+nanny`, so the
  sitter gets a confirmation too.
- **Add to calendar:**
  - Google and Outlook get prefilled-event URLs, Pacific-time and DST-aware.
  - "Apple / other" is `littlelambnannies.com/cal?t=<token>`, served by the `bookingCalendar`
    function through a hosting rewrite as a `METHOD:PUBLISH` .ics.
  - The token is 192-bit random and lives in `calendar_links/{token}` → bookingId. Rules make it
    server-only. A cancelled booking returns 410.
  - The .ics attachment stays as a fallback.
- **Texts (Twilio):**
  - Only to people who opted in (`users/{uid}.smsOptIn`, set by an unchecked checkbox next to the
    phone; rules force `smsOptInAt` to server time).
  - Confirmations only, ≤320 characters, always ending with STOP.
  - Queued to `sms_outbox` and sent by a separate `onSmsQueued` function. The Twilio secrets bind
    only there, so email deploys without Twilio.
  - Switched on by admin via `config/sms {enabled:true}`. It's re-checked at send time, and a text
    failure never fails the email.

### D86. Profile photos are shrunk in the browser before upload (2026-11-30)
David found the sitter-setup photo upload "taking forever" on the live site. Photos were uploaded at
camera size (phones: 3–8 MB; storage allows 8 MB) with no progress. The SDK also retries silently
for up to 10 minutes.
- `shrinkImage` (`src/lib/imageResize.ts`) re-encodes to a JPEG of ≤1200px (a few hundred KB),
  respecting EXIF rotation. It keeps the original if the browser can't decode the image (HEIC
  outside Safari), or if the result would be larger.
- `uploadProfilePhoto` uses a resumable upload with progress.
- `storage.maxUploadRetryTime = 60s`, with a clear timeout message.
- The sitter wizard shows the picked photo instantly plus "Uploading… N%".
- Every photo surface shares `uploadProfilePhoto`, so all of them get the shrink.

### D87. Uploads never block the setup wizard (2026-11-30)
David: in sitter setup "you can't continue or skip for now while it's trying to process the
photo/video". Uploads shared the wizard's single `busy` flag, so the step buttons spun until a raw
video (up to 60 MB) finished.
- Uploads now have their own progress state (`photoPct` / `videoPct`). Continue and Skip always
  work, and an upload finishes in the background and saves itself when it lands.
- The photo step no longer writes `photoURL: null`, so a late upload can't be wiped.
- `beforeunload` warns only while an upload is running.
- Videos use the same resumable upload with progress and the 60s stall cap as photos (D86). They
  are not compressed in the browser.

### D88. One background-upload hook for every photo/video spot; readable upload errors (2026-12-02)
David: My Profile still blocked "Save changes" during uploads (D87 only covered sitter setup). An
upload also failed with the useless `storage/unknown`.
- **`useBackgroundUpload`** (`src/hooks/useBackgroundUpload.ts`) is now the only upload path, used
  by sitter setup, family setup, sitter My Profile and family My Profile. For each upload it:
  - previews instantly and shows progress (`UploadStatus`)
  - saves its own URL when the upload lands
  - warns before the tab closes mid-upload
  - never touches the page's busy / Save / Continue state
- **`describeUploadError`** maps storage codes to plain messages. For `storage/unknown` it keeps the
  server's status and reason ("server said 412: …"), so the next report is diagnosable. The full
  error also goes to the console.
- **The 60s `maxUploadRetryTime` (D86) is not the cause.** Checked in the SDK: it limits only the
  retry window and never aborts an in-flight chunk. `storage/unknown` means the server answered
  something other than 401/402/403.
- **Suspected cause: `storage.rules` was never deployed** to either project (no script or log), and
  Storage may not be set up on `littlelamb-sb-staging`. Added `deploy:storage:staging|prod`. David
  should check Console → Storage and deploy the rules.
