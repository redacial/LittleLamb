# 2026-11-28 — Deploy: "It takes a village" motto + directory/booking work

## Done
- Cleared orphaned Nov-20 demo processes (Firestore emulator on 8080, Vite on 5180) that broke `npm run demo` (login "network error" = Auth emulator never started).
- Deployed `firestore:rules` + `hosting:app` to `littlelamb-sb-staging` (serves littlelambnannies.com) from `landing-page-prelaunch` @ 27ce37f. CI green on that commit.
- Rules went out because D78 (`termsAcceptedAtOk()`) had only shipped hosting before; rules + app deployed together, per the Phase 3 precedent.
- Verified: apex HTTP 200, live bundle `index-LIGW7kGV.js` contains "Find yours".

## Live now
Hero motto "It takes a village. Find yours." + third-note tape, master-detail nanny directory, book-by-nanny hard availability constraint, softened nanny setup gates, ToS checkbox (rules-enforced).

## Not deployed
Functions (no changes since last deploy). `main` is still far behind this branch; no merge done.

## Next
Phase 5 reskin (admin/dashboard/billing still cream), bio scratch-paper line alignment check, www DNS TXT swap.

---

## Later the same session: Phase 5, signup cleanup, www, main

- **www:** already fixed. The DNS TXT record was swapped to `hosting-site=littlelamb-sb-staging-app`,
  `https://www` has a valid certificate and 301s to the apex. Nothing to do.
- **Signup is account-only (D80, `0febec3`)**, test-first. `/apply` + `/signup` ask only for name,
  email, password, referral source, and Terms, plus phone for sitters only. The wizard owns the
  rest. The `/apply` side panel moved from the old floating blob to taped sticky notes.
- **Phase 5 re-skin done.** Foundation `c193eb9`: Card `surface` prop (cream default | paper |
  butter | sage-note | blush) and a paper Modal; `dd4c59e` makes notes keep their own
  padding/shadow. Four parallel batches were cherry-picked: family/shared/calendars `96ba1f8`,
  sitter `aeda3e1`-equivalent, admin `54b351e`-equivalent, and info/auth/onboarding `c14e1ca`.
  Only HomePage's FloatLoop lamb is left of the old primitives (intentional; it's the signed-off homepage).
- Copy fixed as stale against D77:
  - Admin People subtitle.
  - Settings email/badge help text; badge type labels are now "Trait"/"Credential", values unchanged (D79).
  - FamilyHoldingPage's approved state no longer says "Lucy and David reviewed your application".
- Checks: 498 tests, typecheck, lint, build all green; CI green on PR #14.
- Gotcha: Agent `isolation: worktree` created worktrees on a STALE base (7335668, origin/main-ish).
  All agents reset to the branch tip themselves. Next time, tell agents the base commit up front.

## Open after this
- **Hosting deploy of Phase 5 + D80 not done.** Auto mode blocked it. David runs
  `npm run build:app:staging && firestore-tests/node_modules/.bin/firebase deploy --only hosting:app --project littlelamb-sb-staging`.
  No rules/functions changes, so hosting only.
- PR #14 merged into main (`b356cf8`).
- `/family/pending` FamilyHoldingPage still has a "we're reviewing your application" pending state
  (tests pin it). Only legacy pending accounts reach it. Product call: delete the route or rewrite it.
- The booking modal shows a "Santa Barbara sitter" chip with a shield+check icon. It may read as
  "verified" under D77; David's call.
- Nobody has looked at Phase 5 in a browser yet. A visual pass is needed (esp. info pages at mobile width).

## Later still
- Deleted `/family/pending` (`96721ef`), test-first. A not-approved family now routes to
  `/family/declined`. The seed's `pending-family@` lands there now; that's expected.
- D81: all descriptive text is `ll-ink` (212 swaps); placeholders stay grey.
- Live site was still on the pre-Phase-5 bundle (`index-LIGW7kGV.js`) when David looked at "For sitters".
  That's why it looked old. The hosting deploy is still pending (auto mode blocked it).
