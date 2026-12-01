import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, afterAll, beforeEach, describe, it } from 'vitest'
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, serverTimestamp, Timestamp } from 'firebase/firestore'

// Focused coverage of the rules ADDED/CHANGED this session: mail, families billing
// immutability, invoices, billing_alerts. (The pre-existing rules were audited in Phase 5.)

let testEnv: RulesTestEnvironment

const ADMIN = 'admin1'
const FAM = 'fam1'
const OTHER = 'fam2'
const NANNY = 'nanny1'

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'littlelamb-rules-test',
    firestore: {
      rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  })
})

afterAll(async () => {
  await testEnv.cleanup()
})

beforeEach(async () => {
  await testEnv.clearFirestore()
  // Seed the users docs the rules read for role/approval decisions.
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'users', ADMIN), { uid: ADMIN, role: 'admin', approved: true, status: 'approved' })
    await setDoc(doc(db, 'users', FAM), { uid: FAM, role: 'family', approved: true, status: 'approved' })
    await setDoc(doc(db, 'users', OTHER), { uid: OTHER, role: 'family', approved: true, status: 'approved' })
    await setDoc(doc(db, 'users', NANNY), { uid: NANNY, role: 'nanny', approved: true, status: 'approved' })
    await setDoc(doc(db, 'families', FAM), { uid: FAM, hasPaymentMethod: false })
  })
})

/**
 * Dates relative to the machine clock. Hardcoded literals rot: a fixture written as
 * '2026-09-01' silently becomes a PAST date once that day arrives, and would then be rejected
 * by the very rule below — a test that passes today and fails next year for the wrong reason.
 */
function isoOffsetDays(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function as(uid: string | null) {
  return uid ? testEnv.authenticatedContext(uid).firestore() : testEnv.unauthenticatedContext().firestore()
}

describe('mail collection', () => {
  it('a signed-in user may create a pending mail doc with a known event type', async () => {
    await assertSucceeds(
      setDoc(doc(as(FAM), 'mail', 'm1'), {
        event: { type: 'booking_auto_confirmed' },
        status: 'pending',
        createdAt: serverTimestamp(),
        createdBy: FAM, // now required — see the createdBy suite below
      }),
    )
  })

  it('rejects an unknown event type', async () => {
    await assertFails(
      setDoc(doc(as(FAM), 'mail', 'm2'), {
        event: { type: 'totally_made_up' },
        status: 'pending',
        createdAt: serverTimestamp(),
        createdBy: FAM, // valid, so this can only fail on the event type
      }),
    )
  })

  it('rejects a non-pending status on create', async () => {
    await assertFails(
      setDoc(doc(as(FAM), 'mail', 'm3'), {
        event: { type: 'application_approved' },
        status: 'sent',
        createdAt: serverTimestamp(),
        createdBy: FAM, // valid, so this can only fail on the status
      }),
    )
  })

  it('an unauthenticated user cannot create mail', async () => {
    await assertFails(
      // No uid exists to stamp, which is itself part of why this is rejected.
      setDoc(doc(as(null), 'mail', 'm4'), {
        event: { type: 'application_approved' },
        status: 'pending',
        createdAt: serverTimestamp(),
        createdBy: FAM,
      }),
    )
  })

  it('a non-admin cannot read mail', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'mail', 'seed'), { event: { type: 'application_approved' }, status: 'pending' })
    })
    await assertFails(getDoc(doc(as(FAM), 'mail', 'seed')))
    await assertSucceeds(getDoc(doc(as(ADMIN), 'mail', 'seed')))
  })
})

describe('families billing immutability', () => {
  it('a family cannot set hasPaymentMethod=true itself', async () => {
    await assertFails(
      setDoc(doc(as(FAM), 'families', FAM), { uid: FAM, hasPaymentMethod: true }, { merge: true }),
    )
  })

  it('a family cannot set stripeCustomerId itself', async () => {
    await assertFails(
      setDoc(doc(as(FAM), 'families', FAM), { uid: FAM, stripeCustomerId: 'cus_x' }, { merge: true }),
    )
  })

  it('a family CAN update non-billing profile fields', async () => {
    await assertSucceeds(
      setDoc(doc(as(FAM), 'families', FAM), { uid: FAM, homeAddress: '12 Ocean Rd' }, { merge: true }),
    )
  })
})

describe('invoices + billing_alerts are admin-only writes', () => {
  it('a family cannot create an invoice', async () => {
    await assertFails(setDoc(doc(as(FAM), 'invoices', 'i1'), { familyId: FAM, status: 'paid' }))
  })

  it('a family cannot read another family invoice, admin can', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'invoices', 'i2'), { familyId: OTHER, status: 'paid' })
    })
    await assertFails(getDoc(doc(as(FAM), 'invoices', 'i2')))
    await assertSucceeds(getDoc(doc(as(ADMIN), 'invoices', 'i2')))
  })

  it('a family cannot read or write billing_alerts; admin can read', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'billing_alerts', 'a1'), { familyId: FAM, reason: 'payment_failed' })
    })
    await assertFails(getDoc(doc(as(FAM), 'billing_alerts', 'a1')))
    await assertFails(setDoc(doc(as(FAM), 'billing_alerts', 'a2'), { familyId: FAM }))
    await assertSucceeds(getDoc(doc(as(ADMIN), 'billing_alerts', 'a1')))
  })
})

// ---- pay rate ranges -------------------------------------------------------
// First coverage of the nannies collection, added with the pay-rate feature.
describe('rate ranges', () => {
  it('a nanny can set a well-formed rate range on their own profile', async () => {
    await assertSucceeds(
      setDoc(doc(as(NANNY), 'nannies', NANNY), {
        uid: NANNY,
        bio: 'hi',
        rateRange: { minCents: 2000, maxCents: 3000 },
      }),
    )
  })

  it('rejects an inverted range (min > max)', async () => {
    await assertFails(
      setDoc(doc(as(NANNY), 'nannies', NANNY), {
        uid: NANNY,
        rateRange: { minCents: 5000, maxCents: 2000 },
      }),
    )
  })

  it('rejects a rate above the $500/hr cap', async () => {
    await assertFails(
      setDoc(doc(as(NANNY), 'nannies', NANNY), {
        uid: NANNY,
        rateRange: { minCents: 2000, maxCents: 50001 },
      }),
    )
  })

  it('rejects a negative rate', async () => {
    await assertFails(
      setDoc(doc(as(NANNY), 'nannies', NANNY), {
        uid: NANNY,
        rateRange: { minCents: -100, maxCents: 2000 },
      }),
    )
  })

  it('rejects non-integer / non-map / extra-key rate shapes', async () => {
    await assertFails(
      setDoc(doc(as(NANNY), 'nannies', NANNY), { uid: NANNY, rateRange: { minCents: 20.5, maxCents: 3000 } }),
    )
    await assertFails(setDoc(doc(as(NANNY), 'nannies', NANNY), { uid: NANNY, rateRange: 2000 }))
    await assertFails(
      setDoc(doc(as(NANNY), 'nannies', NANNY), {
        uid: NANNY,
        rateRange: { minCents: 2000, maxCents: 3000, currency: 'usd' },
      }),
    )
  })

  it('a family can set its own budget range with the same validation', async () => {
    await assertSucceeds(
      setDoc(doc(as(FAM), 'families', FAM), { uid: FAM, rateRange: { minCents: 1500, maxCents: 2500 } }, { merge: true }),
    )
    await assertFails(
      setDoc(doc(as(FAM), 'families', FAM), { uid: FAM, rateRange: { minCents: 9000, maxCents: 100 } }, { merge: true }),
    )
  })

  it('a family may snapshot a valid rate onto a booking it creates', async () => {
    await assertSucceeds(
      setDoc(doc(as(FAM), 'bookings', 'bk1'), {
        familyId: FAM,
        date: isoOffsetDays(7),
        rateMinCents: 2000,
        rateMaxCents: 2500,
        rateAgreed: true,
      }),
    )
    await assertFails(
      setDoc(doc(as(FAM), 'bookings', 'bk2'), {
        familyId: FAM,
        date: isoOffsetDays(7),
        rateMinCents: 3000,
        rateMaxCents: 1000, // inverted
      }),
    )
  })

  it('neither party may rewrite the agreed rate after the fact; admin may', async () => {
    // Seed an OPEN job-board post (with a snapshotted asking rate). A nanny CLAIMS it — the only
    // legitimate nanny write now that pending/accept-decline is gone.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'bookings', 'bk3'), {
        familyId: FAM,
        nannyId: null,
        status: 'open',
        rateMinCents: 2000,
        rateMaxCents: 2500,
        rateAgreed: true,
      })
    })
    // Claiming is fine — as long as the rate snapshot is untouched.
    await assertSucceeds(
      setDoc(
        doc(as(NANNY), 'bookings', 'bk3'),
        { status: 'confirmed', nannyId: NANNY, nannyName: 'Nanny', rateMinCents: 2000, rateMaxCents: 2500, rateAgreed: true },
        { merge: true },
      ),
    )
    // Now that it's confirmed and hers, the nanny can no longer write it at all (not open) — and in
    // particular cannot raise the rate.
    await assertFails(
      setDoc(doc(as(NANNY), 'bookings', 'bk3'), { rateMaxCents: 9000 }, { merge: true }),
    )
    // The family may still update its own booking, but not to rewrite the agreed rate.
    await assertFails(
      setDoc(doc(as(FAM), 'bookings', 'bk3'), { rateMinCents: 100 }, { merge: true }),
    )
    // Admin override still works (genuine corrections).
    await assertSucceeds(
      setDoc(doc(as(ADMIN), 'bookings', 'bk3'), { rateMaxCents: 9000 }, { merge: true }),
    )
  })
})

// The 2026-11 Care.com-style onboarding adds selection arrays to the nanny profile
// (specialties, activities, approaches, languages, interests) and two selected-id strings
// (experienceBand, funFactPrompt). The catalogs are small, so the rules cap each array's SIZE
// to block a client writing an absurd number of elements, and cap the selected-id strings.
describe('nannies — about-me selection caps', () => {
  it('accepts normal about-me selections', async () => {
    await assertSucceeds(
      setDoc(doc(as(NANNY), 'nannies', NANNY), {
        uid: NANNY,
        bio: 'hi',
        experienceBand: '3_5',
        specialties: ['newborns', 'toddlers'],
        activities: ['beach', 'reading'],
        approaches: ['nurturing'],
        languages: ['english', 'spanish'],
        funFactPrompt: 'superpower',
        interests: ['baking', 'crafts'],
      }),
    )
  })

  it('rejects an oversized selection array', async () => {
    const huge = Array.from({ length: 60 }, (_, i) => `x${i}`)
    await assertFails(
      setDoc(doc(as(NANNY), 'nannies', NANNY), { uid: NANNY, specialties: huge }),
    )
  })

  it('rejects an over-long experienceBand / funFactPrompt id', async () => {
    await assertFails(
      setDoc(doc(as(NANNY), 'nannies', NANNY), { uid: NANNY, experienceBand: 'z'.repeat(50) }),
    )
    await assertFails(
      setDoc(doc(as(NANNY), 'nannies', NANNY), { uid: NANNY, funFactPrompt: 'z'.repeat(50) }),
    )
  })

  it('still allows a profile with none of these fields (back-compat)', async () => {
    await assertSucceeds(
      setDoc(doc(as(NANNY), 'nannies', NANNY), { uid: NANNY, bio: 'hi' }),
    )
  })
})

// ---- mail createdBy (per-user send quota depends on it) ---------------------
// The quota in onMailCreated meters by createdBy, so if that field could be omitted or
// forged the cap would be trivially evadable.
describe('mail createdBy attribution', () => {
  const validEvent = { type: 'booking_auto_confirmed' }

  it('accepts a mail doc stamped with the caller own uid', async () => {
    await assertSucceeds(
      setDoc(doc(as(FAM), 'mail', 'q1'), {
        event: validEvent,
        status: 'pending',
        createdAt: serverTimestamp(),
        createdBy: FAM,
      }),
    )
  })

  it('rejects a mail doc with NO createdBy — unattributable sends cannot be metered', async () => {
    await assertFails(
      setDoc(doc(as(FAM), 'mail', 'q2'), {
        event: validEvent,
        status: 'pending',
        createdAt: serverTimestamp(),
      }),
    )
  })

  it('rejects createdBy forged onto another user — the key evasion path', async () => {
    await assertFails(
      setDoc(doc(as(FAM), 'mail', 'q3'), {
        event: validEvent,
        status: 'pending',
        createdAt: serverTimestamp(),
        createdBy: OTHER,
      }),
    )
  })

  it('nobody can read or write mail_quota counters — a client could reset its own', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'mail_quota', FAM), { day: '2026-08-11', count: 5 })
    })
    await assertFails(getDoc(doc(as(FAM), 'mail_quota', FAM)))
    await assertFails(setDoc(doc(as(FAM), 'mail_quota', FAM), { day: '2026-08-11', count: 0 }))
    // Not even admin — this is server-only state, not an admin surface.
    await assertFails(getDoc(doc(as(ADMIN), 'mail_quota', FAM)))
  })
})

// The rules layer is the only one a buggy or malicious client cannot bypass. The client
// calendar refuses to open a past day and createBooking throws, but neither binds a direct
// SDK write. A past-dated booking is not merely untidy: inside the nanny's hours it resolved
// to 'confirmed' and emailed both parties a confirmation for childcare that never happened.
describe('bookings — a past date cannot be written', () => {
  it('rejects a booking dated yesterday', async () => {
    await assertFails(
      setDoc(doc(as(FAM), 'bookings', 'past1'), {
        familyId: FAM,
        date: isoOffsetDays(-1),
        startTime: '15:00',
        endTime: '19:00',
      }),
    )
  })

  it('rejects a booking dated well in the past', async () => {
    await assertFails(
      setDoc(doc(as(FAM), 'bookings', 'past2'), {
        familyId: FAM,
        date: '2020-01-01',
        startTime: '15:00',
        endTime: '19:00',
      }),
    )
  })

  it('allows today — same-day booking is supported, just routed to the job board', async () => {
    await assertSucceeds(
      setDoc(doc(as(FAM), 'bookings', 'today1'), {
        familyId: FAM,
        date: isoOffsetDays(0),
        startTime: '15:00',
        endTime: '19:00',
      }),
    )
  })

  it('allows a future booking', async () => {
    await assertSucceeds(
      setDoc(doc(as(FAM), 'bookings', 'future1'), {
        familyId: FAM,
        date: isoOffsetDays(7),
        startTime: '15:00',
        endTime: '19:00',
      }),
    )
  })

  it('rejects a booking with no date at all, rather than defaulting it open', async () => {
    await assertFails(
      setDoc(doc(as(FAM), 'bookings', 'nodate'), { familyId: FAM, startTime: '15:00' }),
    )
  })
})

// A nanny can NEVER cancel a booking in-app (partner meeting 2026-09) — her only cancel path is to
// email/text Little Lamb, and admin actions it. The rules are the layer a buggy or hand-crafted
// client can't bypass, so the ban lives here, not only in the (removed) UI. A nanny's ONLY
// legitimate write to a booking that isn't hers is claiming an open job-board post.
describe('bookings — a nanny cannot cancel, only claim', () => {
  async function seedBooking(fields: Record<string, unknown>) {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'bookings', 'bk'), {
        familyId: FAM,
        date: isoOffsetDays(7),
        startTime: '15:00',
        endTime: '19:00',
        ...fields,
      })
    })
  }

  it('forbids the assigned nanny from cancelling her own confirmed booking', async () => {
    await seedBooking({ status: 'confirmed', nannyId: NANNY, nannyName: 'Nanny' })
    await assertFails(updateDoc(doc(as(NANNY), 'bookings', 'bk'), { status: 'cancelled' }))
  })

  it('lets a nanny CLAIM an open post (status → confirmed, taking it)', async () => {
    await seedBooking({ status: 'open', nannyId: null, nannyName: null })
    await assertSucceeds(
      updateDoc(doc(as(NANNY), 'bookings', 'bk'), {
        status: 'confirmed',
        nannyId: NANNY,
        nannyName: 'Nanny',
      }),
    )
  })

  it('still lets the family cancel its own booking', async () => {
    await seedBooking({ status: 'confirmed', nannyId: NANNY, nannyName: 'Nanny' })
    await assertSucceeds(updateDoc(doc(as(FAM), 'bookings', 'bk'), { status: 'cancelled' }))
  })

  it('still lets an admin cancel any booking', async () => {
    await seedBooking({ status: 'confirmed', nannyId: NANNY, nannyName: 'Nanny' })
    await assertSucceeds(updateDoc(doc(as(ADMIN), 'bookings', 'bk'), { status: 'cancelled' }))
  })
})

// ---- users: the application answers captured at signup -----------------------
// The /apply form is PUBLIC and unauthenticated up to the moment the account is created,
// so its free-text answers are untrusted. The client caps them (LIMITS in src/lib/auth.ts);
// these tests pin that the server refuses oversized values independently, so a client that
// skips sanitization cannot write unbounded text into the trust-critical users doc.
describe('users — application fields', () => {
  const NEW = 'applicant1'

  /**
   * A minimal valid self-created user doc, plus whatever the case is testing. The approval
   * fields follow the listing-service rule (initialApproval in src/lib/auth.ts; D77): BOTH roles
   * self-create approved+active. A case may still override any field via extra.
   */
  function pendingUser(extra: Record<string, unknown>) {
    return {
      uid: NEW,
      role: 'family',
      email: 'a@example.com',
      fullName: 'Dana Whitfield',
      phone: '805-555-0142',
      approved: true,
      status: 'approved',
      wizardComplete: false,
      ...extra,
    }
  }

  it('accepts a family application with children and notes', async () => {
    await assertSucceeds(
      setDoc(doc(as(NEW), 'users', NEW), pendingUser({
        children: 'Two kids, ages 3 and 6',
        notes: 'Peanut allergy.',
      })),
    )
  })

  it('accepts a nanny application with experience and a personal statement', async () => {
    await assertSucceeds(
      setDoc(doc(as(NEW), 'users', NEW), pendingUser({
        role: 'nanny',
        yearsExperience: '5',
        personalStatement: 'I have cared for toddlers for five years.',
      })),
    )
  })

  it('still accepts an account with no application fields at all', async () => {
    // Google signups and every pre-existing account have none of these. Absence must stay legal.
    await assertSucceeds(setDoc(doc(as(NEW), 'users', NEW), pendingUser({})))
  })

  it('rejects over-long children text', async () => {
    await assertFails(
      setDoc(doc(as(NEW), 'users', NEW), pendingUser({ children: 'C'.repeat(501) })),
    )
  })

  it('rejects over-long notes', async () => {
    await assertFails(
      setDoc(doc(as(NEW), 'users', NEW), pendingUser({ notes: 'X'.repeat(1001) })),
    )
  })

  it('rejects an over-long personal statement', async () => {
    await assertFails(
      setDoc(doc(as(NEW), 'users', NEW), pendingUser({
        role: 'nanny',
        personalStatement: 'S'.repeat(1001),
      })),
    )
  })

  it('rejects over-long yearsExperience', async () => {
    await assertFails(
      setDoc(doc(as(NEW), 'users', NEW), pendingUser({
        role: 'nanny',
        yearsExperience: '9'.repeat(61),
      })),
    )
  })

  it('rejects a self-update that grows an application field past the cap', async () => {
    // The update rule guards these too — otherwise the cap is bypassed by writing a valid
    // doc first and immediately editing it.
    await assertFails(
      setDoc(doc(as(FAM), 'users', FAM), {
        uid: FAM,
        role: 'family',
        approved: true,
        status: 'approved',
        notes: 'X'.repeat(1001),
      }),
    )
  })

  // Terms-of-service acceptance (D77 / business plan): the client stamps termsAcceptedAt at
  // signup. The server accepts a real timestamp and REJECTS anything else, so a forged client
  // can't backdate acceptance with an arbitrary string or number in the legal record.
  it('accepts a signup carrying a timestamp termsAcceptedAt', async () => {
    await assertSucceeds(
      setDoc(doc(as(NEW), 'users', NEW), pendingUser({ termsAcceptedAt: serverTimestamp() })),
    )
  })

  it('rejects a termsAcceptedAt that is not a timestamp', async () => {
    await assertFails(
      setDoc(doc(as(NEW), 'users', NEW), pendingUser({ termsAcceptedAt: 'yesterday, probably' })),
    )
  })
})

// Listing-service model (D77, reverses the 2026-11-16 invariant): Little Lamb is a job-LISTING
// service, not an agency — it does not approve, interview, or vet sitters. So BOTH families and
// sitters (role 'nanny') self-activate at signup as approved=true/status=approved, exactly alike.
// Admin keeps remove/deactivate (allow update: if isAdmin()) as the Terms-enforcement lever. The
// only create guards that remain are: no self-created admin, no mixed approved/status states, and
// wizardComplete must start false.
describe('users — self-activation at create (both roles)', () => {
  const NEW = 'applicant2'

  it('lets a FAMILY self-create as approved + active', async () => {
    await assertSucceeds(
      setDoc(doc(as(NEW), 'users', NEW), {
        uid: NEW,
        role: 'family',
        email: 'f@example.com',
        fullName: 'Dana Whitfield',
        phone: '805-555-0142',
        approved: true,
        status: 'approved',
        wizardComplete: false,
      }),
    )
  })

  it('lets a SITTER (role nanny) self-create as approved + active (no admin approval gate)', async () => {
    await assertSucceeds(
      setDoc(doc(as(NEW), 'users', NEW), {
        uid: NEW,
        role: 'nanny',
        email: 'n@example.com',
        fullName: 'Pat Sitter',
        phone: '805-555-0199',
        approved: true,
        status: 'approved',
        wizardComplete: false,
      }),
    )
  })

  it('REJECTS a sitter self-creating approved=false but status=approved (no mixed state)', async () => {
    await assertFails(
      setDoc(doc(as(NEW), 'users', NEW), {
        uid: NEW,
        role: 'nanny',
        email: 'n@example.com',
        fullName: 'Pat Sitter',
        phone: '805-555-0199',
        approved: false,
        status: 'approved',
        wizardComplete: false,
      }),
    )
  })

  it('REJECTS a sitter self-creating approved=true but status=pending (no mixed state)', async () => {
    await assertFails(
      setDoc(doc(as(NEW), 'users', NEW), {
        uid: NEW,
        role: 'nanny',
        email: 'n@example.com',
        fullName: 'Pat Sitter',
        phone: '805-555-0199',
        approved: true,
        status: 'pending',
        wizardComplete: false,
      }),
    )
  })

  it('REJECTS a family self-creating approved=true but status still pending (must be consistent)', async () => {
    await assertFails(
      setDoc(doc(as(NEW), 'users', NEW), {
        uid: NEW,
        role: 'family',
        email: 'f@example.com',
        fullName: 'Dana Whitfield',
        phone: '805-555-0142',
        approved: true,
        status: 'pending',
        wizardComplete: false,
      }),
    )
  })
})

// The families doc has its own field caps (mirroring the client). These fields changed with the
// profile redesign (2026-09): neighborhood removed; petsNote + emergency contact added.
describe('families — profile field caps', () => {
  it('accepts petsNote + emergency contact within their caps', async () => {
    await assertSucceeds(
      setDoc(
        doc(as(FAM), 'families', FAM),
        { uid: FAM, petsNote: 'A dog', emergencyContactName: 'Gran', emergencyContactPhone: '805-555-0000' },
        { merge: true },
      ),
    )
  })

  it('rejects an over-long petsNote', async () => {
    await assertFails(
      setDoc(doc(as(FAM), 'families', FAM), { uid: FAM, petsNote: 'P'.repeat(201) }, { merge: true }),
    )
  })

  it('rejects an over-long emergency contact name', async () => {
    await assertFails(
      setDoc(doc(as(FAM), 'families', FAM), { uid: FAM, emergencyContactName: 'N'.repeat(81) }, { merge: true }),
    )
  })
})

// SMS consent (TCPA): a booking text only goes to someone whose users doc says smsOptIn === true.
// The flag and its timestamp are the legal consent record, so a client may flip them on its OWN
// doc only, only to well-typed values, and the opt-in time must be the server's clock.
describe('users — SMS opt-in (consent record)', () => {
  it('a user may turn smsOptIn ON for themselves, stamped with the server time', async () => {
    await assertSucceeds(
      updateDoc(doc(as(FAM), 'users', FAM), { smsOptIn: true, smsOptInAt: serverTimestamp() }),
    )
  })

  it('a user may turn smsOptIn OFF for themselves, clearing the timestamp', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'users', NANNY), { smsOptIn: true, smsOptInAt: Timestamp.now() })
    })
    await assertSucceeds(updateDoc(doc(as(NANNY), 'users', NANNY), { smsOptIn: false, smsOptInAt: null }))
  })

  it('cannot opt ANOTHER user in', async () => {
    await assertFails(
      updateDoc(doc(as(FAM), 'users', OTHER), { smsOptIn: true, smsOptInAt: serverTimestamp() }),
    )
  })

  it('cannot sneak a privilege field (role) in alongside the opt-in', async () => {
    await assertFails(
      updateDoc(doc(as(FAM), 'users', FAM), { smsOptIn: true, smsOptInAt: serverTimestamp(), role: 'admin' }),
    )
  })

  it('rejects a non-boolean smsOptIn', async () => {
    await assertFails(
      updateDoc(doc(as(FAM), 'users', FAM), { smsOptIn: 'yes', smsOptInAt: serverTimestamp() }),
    )
  })

  it('rejects a non-timestamp smsOptInAt', async () => {
    await assertFails(
      updateDoc(doc(as(FAM), 'users', FAM), { smsOptIn: true, smsOptInAt: '2020-01-01' }),
    )
  })

  it('rejects a back-dated consent time (opt-in must be stamped with the server clock)', async () => {
    await assertFails(
      updateDoc(doc(as(FAM), 'users', FAM), {
        smsOptIn: true,
        smsOptInAt: Timestamp.fromDate(new Date('2020-01-01T00:00:00Z')),
      }),
    )
  })

  it('rejects opting in with no consent time', async () => {
    await assertFails(updateDoc(doc(as(FAM), 'users', FAM), { smsOptIn: true, smsOptInAt: null }))
  })

  it('rejects opting OUT while leaving a consent time behind', async () => {
    await assertFails(
      updateDoc(doc(as(FAM), 'users', FAM), { smsOptIn: false, smsOptInAt: serverTimestamp() }),
    )
  })

  it('a legacy doc that fails a newer field cap can still toggle SMS (narrow branch)', async () => {
    // An account written before a cap existed must not be locked out of withdrawing consent.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'users', FAM), { fullName: 'L'.repeat(81), smsOptIn: true, smsOptInAt: Timestamp.now() })
    })
    await assertSucceeds(updateDoc(doc(as(FAM), 'users', FAM), { smsOptIn: false, smsOptInAt: null }))
  })
})

// Calendar subscription tokens are written by the server (Admin SDK) only.
describe('calendar_links — server-only', () => {
  it('a signed-in user cannot read or write a calendar link', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'calendar_links', 'tok1'), { uid: FAM })
    })
    await assertFails(getDoc(doc(as(FAM), 'calendar_links', 'tok1')))
    await assertFails(setDoc(doc(as(FAM), 'calendar_links', 'tok2'), { uid: FAM }))
    await assertFails(getDoc(doc(as(ADMIN), 'calendar_links', 'tok1')))
  })
})

// Queued texts carry phone numbers, and a client write would text arbitrary numbers on our
// Twilio account — server-only, admin included.
describe('sms_outbox — server-only', () => {
  it('no client can read or queue a text', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'sms_outbox', 's1'), { to: '+18054445456', body: 'x', status: 'pending' })
    })
    await assertFails(getDoc(doc(as(FAM), 'sms_outbox', 's1')))
    await assertFails(setDoc(doc(as(FAM), 'sms_outbox', 's2'), { to: '+15555550123', body: 'spam', status: 'pending' }))
    await assertFails(getDoc(doc(as(ADMIN), 'sms_outbox', 's1')))
    await assertFails(setDoc(doc(as(ADMIN), 'sms_outbox', 's3'), { to: '+15555550123', body: 'x', status: 'pending' }))
  })
})
