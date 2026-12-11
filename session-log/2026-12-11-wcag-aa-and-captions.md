# 2026-12-11 — WCAG 2.1 AA pass + intro-video captions

## Context
David asked for an audit against California (Unruh Act) and federal (ADA Title III)
accessibility expectations, then for every fix on a branch, including captions. Both laws are
enforced against **WCAG 2.1 AA** in practice. Plan: `docs/plans/2026-12-11-a11y-wcag-fixes.md`.
Branch: `a11y/wcag-21-aa-fixes`.

## Audit method
- axe-core (WCAG 2.0/2.1/2.2 A+AA + best-practice) against the 8 public routes at 1280px and 375px
  on a local Vite server.
- Code review of the authed app (no emulator data available in this sandbox).
- Computed contrast for every flagged pair with the WCAG formula.

## What changed (and why)
| Area | Fix | WCAG |
|---|---|---|
| Intro video | Auto captions via Video Intelligence API, `<track>` on by default, transcript, nanny caption editor, typed-transcript fallback (D82) | 1.2.2, 1.2.3 |
| Intro video | No autoplay/loop under prefers-reduced-motion; unmute button 2.67 → 5.11:1 | 2.3.3, 1.4.3 |
| Focus | All `ring/outline-ll-sage` focus overrides (~2.3:1) → `ll-sage-mid`; file-upload labels get focus-within rings (the real input is sr-only) | 2.4.7, 1.4.11 |
| Fields | Borders 1.83 → 3.57:1, placeholder 2.64 → 6.29:1, solid focus ring; YesNo border 1.24 → 3.57:1 | 1.4.11, 1.4.3 |
| Toasts | Errors persist + `role="alert"`; others pause on hover/focus; 44px dismiss | 2.2.1, 4.1.3 |
| Radios | RoleToggle + YesNo: one tab stop, Arrow/Home/End (audit K-3, open since Aug) | 2.1.1, 4.1.2 |
| Titles | Distinct `document.title` per route | 2.4.2 |
| Auth pages | `<main>`, `<header>`, `<footer>`, skip link; decorative notes `inert` | 1.3.1, 2.4.1, 4.1.2 |
| Contrast | New `ll-terra-ink` for small terra text; sticker labels darkened; wizard upload button 3.11 → 5.27:1 | 1.4.3 |
| Links | Inline body links always underlined | 1.4.1 |
| Landmarks | /apply nested aside → div; sidebar nav labelled | 1.3.1 |

## Decisions
- D82 (captions architecture: cues on the nanny doc, blob-URL track, no Storage CORS).
- D83 (token rules; supersedes D81's placeholder exception).

## Testing (test-first, per CLAUDE.md)
Each behavioral change had its test written and watched fail first. Two notes worth keeping:
- The first "error toast persists" test passed for the WRONG reason (prop not wired, and
  `act()` held React updates for the whole wait so the exit never started). Rewritten so it
  failed honestly, then fixed.
- framer-motion's `useReducedMotion` caches the first value for the session; switched IntroVideo
  to the live `useMediaQuery` hook.

Results: client 538/538, functions 117/117 (22 new caption tests), typecheck + lint clean, app +
landing + functions build. **axe: 0 violations on all 16 scans** (was 24 nodes across 6 rules).
Rules tests for the caption caps are written but could not run here (emulator jar download
blocked); CI's rules job covers them.

## Current state
Nothing deployed. Captions need the Video Intelligence API enabled + function deploy (A11Y-1).

## Next steps
Backlog §"Accessibility follow-ups" A11Y-1 … A11Y-6.
