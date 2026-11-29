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
