# 2026-11-30 — Live admin login unblocked + Google-style time picker

## Done
- **Admin login (top priority).** The live backend `littlelamb-sb-staging` had no admin, and
  `scripts/make-admin.mjs` pointed at the unused `littlelamb-sb`. Fixed in `dcd661c` (D82):
  - defaults to the live project, with an allowlisted `--project`
  - warns (never deletes) when the account also has a member profile
  - gitignores service-account keys
  - refusal paths verified: no args, bad project, emulator env
- **Time picker** (resumed last session's red tests), `45cb3dd` (D83):
  - added `src/lib/timePicker.ts` and `src/components/ui/TimeSelect.tsx`
  - swapped them into the family booking modal, admin Create Booking, and AvailabilityEditor
  - calendar tests rewritten red first: labels, combobox, end follows start
- Checks: 527 tests, typecheck, lint, build all green.

## Current state
- Branch `landing-page-prelaunch`, pushed.
- Live site is still on the pre-Phase-5 bundle. Hosting deploy pending (David runs it).
- No admin exists on the live site until David runs the steps below.

## David's steps
1. **Create admin:**
   - Firebase console → `littlelamb-sb-staging` → Authentication → Users → Add user.
   - Project settings → Service accounts → Generate new private key. Save it outside the repo.
   - Run `GOOGLE_APPLICATION_CREDENTIALS=/path/key.json node scripts/make-admin.mjs <email> "David"`.
   - Delete the key, then log in at littlelambnannies.com/login. You should land on `/admin`.
2. **Deploy** (hosting only):
   `npm run build:app:staging && firestore-tests/node_modules/.bin/firebase deploy --only hosting:app --project littlelamb-sb-staging`
3. Click through every admin tab. If a tab errors with "requires an index", run `npm run deploy:indexes:staging`.

## Next
- Visual pass of Phase 5 + TimeSelect in a browser. In the booking modal the list scrolls inside the modal; check it at mobile width.
- BK-3 to BK-6 and ONB-1 still need design input from David.

## Update
- David ran the hosting deploy. Verified littlelambnannies.com serves `index-H_JwliDq.js`, which references the `TimeSelect` chunk. Phase 5, D80, D81 and D83 are live.
- Live admin provisioned: `hello@littlelambnannies.com` (uid MVGrK5NZ…) via make-admin.mjs on `littlelamb-sb-staging`. The account had no family/sitter profile, so no warning. It's a shared admin login (open item #8: separate logins vs shared) — David's choice for now.
- Admin removed the service key from disk; David deleted it in Google Cloud.
- **D84:** the admin Nannies page is now the family-style directory (cards + profile pane) with
  the admin levers on top. Written test-first: 4 new tests red, then green. 532 tests green. Needs
  a hosting deploy and a look in the browser at the logged-in admin.
- D84 deployed (hosting). Verified littlelambnannies.com serves `index-Clb9_kA8.js`.
- Stale-build fix: David saw the OLD Nannies rows after deploy. index.html had Firebase's default max-age=3600. Added Cache-Control no-cache for non-asset paths + 1-year immutable for /assets/** (app target), and a one-shot vite:preloadError reload in main.tsx so open tabs survive a deploy. Needs a hosting deploy to take effect.

## Later: booking confirmations (D85), photo upload fix (D86), AUTH-1 logged
- **D85**:
  - newsletter-style, per-audience booking emails (family vs sitter copy), plain-text part
  - Google / Outlook / Apple-other add-to-calendar; Apple-other is `littlelambnannies.com/cal?t=` →
    `bookingCalendar` function via a hosting rewrite
  - the sitter who claims a job-board post is now emailed too
  - Twilio texts are built opt-in only and switched OFF (needs Twilio + A2P 10DLC, then `config/sms.enabled`)
  - the SMS opt-in UI and rules were done by a subagent; I reviewed them and the rules force
    `smsOptInAt` to server time
  - email screenshots checked at 390px and 640px; the calendar buttons were tightened so they
    don't wrap on phones
- **D86**: David saw the sitter-setup photo upload "taking forever" live. Fixes:
  - photos shrink to ≤1200px JPEG before upload
  - resumable upload with "Uploading… N%" and an instant preview
  - 60s retry cap
- **AUTH-1** in Backlog: confirm password, email format, email verification. Not built.
- Test flakiness seen mid-session was machine contention (three suites + agent at once). A clean
  run: 554 client tests in 14s. Functions: 161. Rules: 80.

## Deploy order (David): rules → functions → hosting
The hosting `/cal` rewrite points at the `bookingCalendar` function, so hosting can only deploy
after that function exists. A full functions deploy also needs the Twilio secrets, so name the
functions:
1. `npm run deploy:rules:staging`
2. `firestore-tests/node_modules/.bin/firebase deploy --only functions:onMailCreated,functions:bookingCalendar --project littlelamb-sb-staging`
3. `npm run build:app:staging && firestore-tests/node_modules/.bin/firebase deploy --only hosting:app --project littlelamb-sb-staging`
Then make a real booking between two test accounts and check both inboxes and all three calendar buttons.
- **D87:** uploads no longer block Continue/Skip in sitter setup; the video gets progress + a background upload; the tab warns before closing mid-upload.

## 2026-12-01/02 deploys (verified live)
- Rules deployed (smsOptIn + calendar_links + sms_outbox).
- Functions: `onMailCreated` updated, `bookingCalendar` created. Two blockers were fixed on the way:
  - The CLI validates every registered secret, and the Twilio `defineSecret`s lived in `config.ts`.
    They moved to `sms/onSmsQueued.ts`, which is not exported.
  - Hosting rejected the `(?!` regex (RE2). Replaced with an alternation pattern.
- Hosting is live on `index-BZMLafxV.js`. Pages are `no-cache`, `/assets/**` is immutable for 1yr,
  and the upload fixes (D86/D87) are in the live bundle.
- `littlelambnannies.com/cal?t=<bad token>` → the function's own 404 "This calendar link isn't
  valid." with `private, no-store`, so the rewrite → function path works.
- Next: David tests photo/video upload on his phone, then makes a real test booking to check both
  inboxes and all three calendar buttons. After that come the R-KR3 timed test bookings (10, ≤3 min).

## 2026-12-02: uploads, round 3 (D88)
- David found My Profile still blocked "Save changes" during uploads, and hit `storage/unknown` on
  his laptop over wifi.
- One shared `useBackgroundUpload` hook now drives all four upload spots, with test-first coverage.
  570 tests pass.
- Upload errors now include the server status and reason.
- The SDK source rules out my 60s retry cap as the cause.
- Prime suspect: storage rules never deployed and/or Storage not set up on staging. Auto mode
  blocked a live probe with a throwaway account.
- Added `npm run deploy:storage:staging`.
- 12-02: storage rules deployed for the first time (`deploy:storage:staging`). Hosting live on `index-CNqeNAl5.js` with D88.
