// Shared domain types for Little Lamb Nannies.
// Single source of truth for the shapes stored in Firestore and passed through the UI.

import type { Timestamp } from 'firebase/firestore'

export type Role = 'family' | 'nanny' | 'admin'

/** Nanny application review stages (drives the holding-page progress bar). */
export type NannyStage =
  | 'application_received'
  | 'under_review'
  | 'interview_scheduled'
  | 'decision_made'

export type ApplicationStatus = 'pending' | 'approved' | 'rejected' | 'inactive'

/** Base account document at users/{uid}. Holds the trust-critical role + approval flags. */
export interface UserDoc {
  uid: string
  role: Role
  email: string
  fullName: string
  phone: string
  approved: boolean
  status: ApplicationStatus
  wizardComplete: boolean
  /** Only meaningful for nannies. */
  stage?: NannyStage
  /** Referral attribution. */
  referredBy?: string | null
  referralSource?: ReferralSource | null
  referralCode: string
  /**
   * The original application answers, captured at signup (CLAUDE.md §2.1 / §2.2) and kept
   * verbatim so an admin can actually review the applicant before approving — the admin-only
   * "original application fields" layer in the Admin flow doc §5/§6.
   *
   * These are a permanent snapshot of what the applicant submitted. The setup wizard writes
   * its own richer, editable data to families/{uid} and nannies/{uid}; it never rewrites
   * these. All are OPTIONAL — accounts created before this existed have none of them, and
   * every reader must tolerate their absence.
   */
  /** Family applicants only — free text, e.g. "Two kids, ages 3 and 6". */
  children?: string
  /** Family applicants only — special needs or anything else they wanted us to know. */
  notes?: string
  /** Nanny applicants only — free text, not a number (people write "5+", "about 3"). */
  yearsExperience?: string
  /** Nanny applicants only. */
  personalStatement?: string
  /**
   * When the account holder affirmatively accepted the Terms of Service at signup (D77 /
   * business plan). Little Lamb is a job-LISTING service, so families acknowledge THEY are
   * responsible for choosing, vetting, and hiring sitters. The presence of this timestamp IS
   * the acceptance; its value records WHEN. Optional — accounts created before this field
   * existed have none, so every reader must tolerate its absence.
   */
  termsAcceptedAt?: Timestamp | null
  /**
   * Consent to booking-confirmation text messages (TCPA). Booking texts go ONLY to a user whose
   * smsOptIn is exactly true; absent means not opted in. Written by the user themselves via
   * setSmsOptIn (src/hooks/useProfile.ts). The number texted lives elsewhere: families/{uid}.phone
   * for families, users/{uid}.phone for sitters.
   */
  smsOptIn?: boolean
  /** When consent was given (server time). null after opting out. */
  smsOptInAt?: Timestamp | null
  createdAt: Timestamp | null
  updatedAt: Timestamp | null
}

export type ReferralSource = 'google' | 'instagram' | 'friend' | 'other' | 'referral_link'

export interface Child {
  name: string
  /** "YYYY-MM-DD". Age is computed live from this (see ageFromBirthday) — never stored. */
  birthday: string
  /** Optional "additional info" — the only kid field beyond name + birthday. */
  interests?: string
}

/** families/{uid} — public-facing + profile data. */
export interface FamilyProfile {
  uid: string
  photoURL?: string | null
  // neighborhood removed 2026-09: the home address already covers it.
  children: Child[]
  /** Pets as a Y/N with optional detail (was a free-text `pets` string). */
  hasPets?: boolean
  petsNote?: string
  allergies?: string
  houseRules?: string
  homeAddress: string
  primaryEmail: string
  phone: string
  /** Co-parent / spouse — optional secondary contact. */
  coParentName?: string
  coParentEmail?: string
  /** Emergency contact — for guardians, adoptive parents, or anyone the primary can't reach for. */
  emergencyContactName?: string
  emergencyContactPhone?: string
  /** Application snapshot (admin-only fields live alongside in the same doc, gated by rules). */
  specialNotes?: string
  hasPaymentMethod: boolean
  /** Hourly rate this family is willing to pay. Optional — pre-existing families have none. */
  rateRange?: RateRange
  /** Half-typed budget, preserved across an abandoned wizard. See RateDraft. Null clears it. */
  rateDraft?: RateDraft | null
  /**
   * How far through the setup wizard this family got, 0-based. Optional: accounts created
   * before this existed have none, and must resume at 0 rather than breaking.
   */
  wizardStep?: number
}

/**
 * An hourly pay range, in INTEGER CENTS (following the config/billing precedent —
 * avoids float comparison in Firestore rules and rounding drift in the UI).
 * Bounds are inclusive and min <= max.
 *
 * Families declare what they'll PAY; nannies declare what they ACCEPT. An overlap
 * between the two is what makes a match — see src/lib/rates.ts. Little Lamb never
 * processes wages: this is a matching signal only, always shown with a disclaimer.
 */
export interface RateRange {
  minCents: number
  maxCents: number
}

/**
 * A rate range EXACTLY as the user typed it, before it is a usable RateRange.
 *
 * `rateRange` is integer cents and firestore.rules `rateRangeOk()` requires BOTH bounds
 * present, in-band and ordered — so a half-filled pair ("20" typed, max still blank)
 * cannot legally be stored there, and used to be dropped on the floor instead. This holds
 * the raw strings so the wizard can hand the partial entry back on the next visit rather
 * than making the user retype it. It is scratch state for the form, never a matching
 * signal: `rangesOverlap` and every reader continue to use `rateRange` only.
 */
export interface RateDraft {
  min: string
  max: string
}

export type BadgeType = 'verified' | 'self'

export interface Badge {
  id: string
  label: string
  type: BadgeType
}

/** Recurring weekly availability. day 0 = Sunday. */
export interface AvailabilityBlock {
  day: number
  start: string // "15:00"
  end: string // "20:00"
}

/** nannies/{uid} — public profile + availability. */
export interface NannyProfile {
  uid: string
  /** Denormalized display name so the directory reads only this (public) doc, not users/{uid}. */
  fullName?: string
  photoURL?: string | null
  bio: string
  /**
   * A short, warm one-liner shown over the photo on the directory card and at the top of the
   * profile (e.g. "Tide-pool expert and snack diplomat"). This is the "personality at a glance"
   * signal — kept to a single line so it reads as a caption, not a second bio. Optional: pre-
   * existing nannies have none, and every reader tolerates its absence. See FUN_FACT_MAX.
   */
  funFact?: string
  introVideoURL?: string | null
  /**
   * Free-text years of experience (legacy). Kept for backward compatibility: pre-2026-11 nannies
   * have this. New signups set `experienceBand` instead (a selected range). Readers should prefer
   * experienceBand and fall back to this. See src/lib/nannyProfileOptions.ts.
   */
  yearsExperience: string
  /**
   * Selected experience band id (e.g. '3_5'), from EXPERIENCE_BANDS. The Care.com-style
   * replacement for the typed yearsExperience — single-select, no free text. Optional so
   * existing profiles (which only have yearsExperience) stay valid.
   */
  experienceBand?: string
  personalStatement: string
  /**
   * "About me" selections (2026-11 onboarding), each a list of option ids from the catalogs in
   * src/lib/nannyProfileOptions.ts. All optional — a profile built before this, or a nanny who
   * skipped them, simply has none. These power the chip rows families read on the profile.
   */
  specialties?: string[]
  activities?: string[]
  approaches?: string[]
  languages?: string[]
  /** Fun-fact prompt id chosen (FUN_FACT_PROMPTS), paired with the optional funFact answer text. */
  funFactPrompt?: string
  /** Quick-pick interest ids (INTERESTS) shown alongside the fun fact. Optional. */
  interests?: string[]
  selfBadges: string[]
  verifiedBadges: string[]
  availability: AvailabilityBlock[]
  /** Hourly rate this nanny accepts. Optional — pre-existing nannies have none. */
  rateRange?: RateRange
  /** Half-typed rate, preserved across an abandoned wizard. See RateDraft. Null clears it. */
  rateDraft?: RateDraft | null
  /**
   * How far through the setup wizard this nanny got, 0-based. Optional: accounts created
   * before this existed have none, and must resume at 0 rather than breaking.
   */
  wizardStep?: number
}

export type BookingStatus =
  | 'confirmed'
  | 'pending'
  | 'cancelled'
  | 'open'
  | 'unmatched'
  | 'same_day_review'

/** bookings/{id}. */
export interface Booking {
  id: string
  familyId: string
  familyName: string
  nannyId: string | null
  nannyName: string | null
  date: string // ISO date "2026-06-14"
  startTime: string // "15:00"
  endTime: string // "20:00"
  address: string
  notes?: string
  status: BookingStatus
  recurring: boolean
  recurrenceId?: string | null
  /**
   * The rate range agreed at booking time, SNAPSHOTTED so a later profile edit can't
   * retroactively rewrite what was agreed. When the two sides overlapped this is the
   * overlap window and `rateAgreed` is true; when they didn't it's the nanny's range
   * and `rateAgreed` is false (the booking goes to the job board as `open`).
   * Absent on bookings made before rate ranges existed, and on admin-created bookings.
   */
  rateMinCents?: number
  rateMaxCents?: number
  rateAgreed?: boolean
  createdAt: Timestamp | null
  /** When the booking was cancelled (any actor). Absent until cancelled. */
  cancelledAt?: Timestamp | null
  /**
   * A family cancel inside the free-cancel window (< FREE_CANCEL_HOURS). `lateCancelFeeCents` is
   * the full pay then due to the nanny (session hours × the nanny's floor) — RECORDED and shown,
   * never charged by the platform. `lateCancelWaived` is set by admin for extenuating
   * circumstances (sick child, emergency), settled off-platform.
   */
  lateCancel?: boolean
  lateCancelFeeCents?: number
  lateCancelWaived?: boolean
}

/** A single priced row on an invoice. Mirrors `InvoiceLineItem` in functions/src/billing/types.ts. */
export interface InvoiceLineItem {
  label: string
  quantity: number
  /** CENTS. Price of one unit. */
  unitCents: number
  /** CENTS. quantity × unitCents. */
  amountCents: number
}

/**
 * An invoice as the server actually stores it in `invoices/{invoiceId}`.
 *
 * 💵 ALL MONEY ON THIS TYPE IS IN **CENTS**. A $27.00 invoice is `totalCents: 2700`.
 * Convert exactly once, at render, via `invoiceDollars()` in hooks/useInvoices.ts —
 * never store, sum, or pass around a dollars-valued invoice figure. Binding a cents field
 * straight into a dollar formatter is a silent 100× overstatement on a page where money is
 * reconciled, which is the specific bug this shape exists to make impossible.
 *
 * The server is the ONLY writer (`functions/src/billing/quarterlyCharge.ts` → `writeInvoice`,
 * which spreads an `InvoiceData` and adds `status`, `pdfPath`, `dryRun`, `createdAt`). These
 * field names are therefore not ours to choose — they must keep matching that writer. This
 * interface was previously a hand-written guess that matched it on zero money fields; it was
 * reconciled to the real shape (D-invoice-reconcile) when the first client reader was built.
 */
export interface Invoice {
  /** The document id. Also stored in the doc body by the server. */
  invoiceId: string
  familyId: string
  familyName: string
  /** YYYY-MM-DD — start of the billing cycle this invoice covers. */
  periodStart: string
  /** YYYY-MM-DD — end of the billing cycle (the day the job ran). */
  periodEnd: string
  lineItems: InvoiceLineItem[]
  /** CENTS. The invoice total. Divide by 100 only at render. */
  totalCents: number
  /**
   * Whether the Stripe charge succeeded. NOTE: independent of `dryRun` — a dry-run invoice
   * still records a status, so status ALONE never tells you whether money actually moved.
   */
  status: 'paid' | 'pending' | 'failed'
  /**
   * Cloud Storage path (`invoices/{familyId}/{invoiceId}.pdf`), not a URL. Downloading it
   * requires a signed URL or an authorized Storage SDK read. Null when the render failed.
   */
  pdfPath?: string | null
  /**
   * True when the billing job ran with Stripe DISABLED. The invoice was computed and
   * recorded but **no money was ever charged**. Any UI showing invoices must mark these
   * unmistakably — an admin reconciling revenue must never count one as a real payment.
   */
  dryRun: boolean
  createdAt: Timestamp | null
}

export interface Review {
  id: string
  bookingId: string
  authorId: string
  authorRole: Role
  subjectId: string
  rating: number
  comment: string
  createdAt: Timestamp | null
}

export interface Referral {
  code: string
  ownerId: string
  ownerName: string
  ownerRole: Role
  signups: number
}
