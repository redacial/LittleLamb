// Central routing policy. One function decides the "home" route for any account state so the
// guard, the post-login redirect, and the holding page all agree. Mirrors the flow docs:
// pending -> holding; approved but wizard incomplete -> wizard; approved + done -> dashboard.
import type { UserDoc } from '../types'

export function homeRouteFor(profile: UserDoc | null): string {
  if (!profile) return '/login'

  if (profile.role === 'admin') return '/admin'

  // A decision that has already been made must never read as "still under review". `approved`
  // alone cannot tell those apart — a rejected account is also `approved: false` — so branch on
  // status FIRST. Getting this wrong strands the user on a page promising an email that, for a
  // declined applicant, is never coming.
  if (profile.status === 'rejected' || profile.status === 'inactive') {
    return profile.role === 'nanny' ? '/nanny/declined' : '/family/declined'
  }

  // Not approved. Families self-activate (D77) and the rules reject creating an unapproved
  // account, so a not-approved family is legacy/anomalous: there is no family holding page any
  // more (deleted 2026-11-28); they get "Account closed", whose contact path + admin reinstate
  // is the way back. Nannies still have their holding page.
  if (!profile.approved) {
    return profile.role === 'nanny' ? '/nanny/pending' : '/family/declined'
  }

  // Approved but onboarding wizard not finished -> wizard (blocks dashboard).
  if (!profile.wizardComplete) {
    return profile.role === 'nanny' ? '/nanny/setup' : '/family/setup'
  }

  return profile.role === 'nanny' ? '/nanny' : '/family'
}
