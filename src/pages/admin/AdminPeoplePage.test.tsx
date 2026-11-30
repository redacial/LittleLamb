import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { ReactElement } from 'react'
import { AdminPeoplePage } from './AdminPeoplePage'
import { SELF_BADGES, VERIFIED_BADGES } from '../../lib/badges'
import type { Review, UserDoc } from '../../types'
import type { DirectoryNanny } from '../../hooks/useNannies'

const nannyBadges = { current: [] as string[] }

// These tests exist for ONE bug class: a failed or partial read rendering as an empty one.
// Until D61 this page destructured only { users, loading } from its hook, so a
// permission error or outage rendered "Nobody in this list" — an admin would reasonably
// read that as "no applicants" while real people sat unreviewed. That is the D50 failure,
// and it was live on this page for several sessions precisely because nothing tested it.

const hookResult = {
  users: [] as UserDoc[],
  items: [] as UserDoc[],
  loading: false,
  error: null as Error | null,
  truncated: false,
  hasMore: false,
  loadingMore: false,
  loadMore: vi.fn(),
}

const saveVerifiedBadges = vi.fn(async () => {})

// Shared across renders so the approve/reject/reinstate suites can assert on the exact
// call. The previous inline `vi.fn()`s were unreachable from the tests, which is part of
// why nothing ever pinned the destructive Reject click.
const adminActions = {
  approve: vi.fn(async () => {}),
  reject: vi.fn(async () => {}),
  reinstate: vi.fn(async () => {}),
}

const reviewsResult = {
  items: [] as Review[],
  error: null as Error | null,
  truncated: false,
  hasMore: false,
  loading: false,
  loadingMore: false,
  loadMore: vi.fn(),
}

vi.mock('../../hooks/useReviews', () => ({
  useReviews: () => reviewsResult,
  useSubmitReview: () => vi.fn(),
}))

// The admin sitter view reuses the family directory (cards + profile pane), which reads the
// nannies collection. Configurable per test; empty by default.
const directory = { current: [] as DirectoryNanny[] }
vi.mock('../../hooks/useNannies', () => ({
  useNannyDirectory: () => ({ nannies: directory.current, loading: false, error: null, truncated: false }),
}))

vi.mock('../../hooks/useAdmin', () => ({
  useUsersByRole: () => hookResult,
  useAdminActions: () => adminActions,
  useNannyVerifiedBadges: () => ({
    verifiedBadges: nannyBadges.current,
    loading: false,
    save: saveVerifiedBadges,
  }),
  useBadgeCatalog: () => ({
    badges: [...SELF_BADGES, ...VERIFIED_BADGES],
    self: SELF_BADGES,
    verified: VERIFIED_BADGES,
    loading: false,
    save: vi.fn(),
  }),
}))

function reset(over: Partial<typeof hookResult> = {}) {
  Object.assign(hookResult, {
    users: [],
    items: [],
    loading: false,
    error: null,
    truncated: false,
    hasMore: false,
    loadingMore: false,
    ...over,
  })
}

beforeEach(() => {
  reset()
  directory.current = []
  nannyBadges.current = []
  saveVerifiedBadges.mockClear()
  for (const fn of Object.values(adminActions)) fn.mockClear()
  Object.assign(reviewsResult, {
    items: [],
    error: null,
    truncated: false,
    hasMore: false,
    loading: false,
    loadingMore: false,
  })
})

function review(over: Partial<Review> = {}): Review {
  return {
    id: 'rev_1',
    bookingId: 'bk_20260410',
    authorId: 'fam_1',
    authorRole: 'family',
    subjectId: 'nanny-1',
    rating: 5,
    comment: 'Maria was wonderful with the twins.',
    createdAt: null,
    ...over,
  } as Review
}

// Cards in the sitter directory are router links, so every render needs a router.
function renderPage(ui: ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

/** The page opens on the 'pending' tab; approved people live under 'active'. */
async function openActiveTab() {
  await userEvent.click(screen.getByRole('tab', { name: /^active$/i }))
}

function approvedNanny(over: Partial<UserDoc> = {}): UserDoc {
  return {
    uid: 'nanny-1',
    fullName: 'Maria Reyes',
    email: 'maria@example.com',
    role: 'nanny',
    approved: true,
    status: 'approved',
    ...over,
  } as UserDoc
}

describe('AdminPeoplePage — partial and failed reads', () => {
  it('shows a load error instead of "Nobody in this list" when the read fails', () => {
    reset({ error: new Error('permission-denied') })

    renderPage(<AdminPeoplePage role="nanny" />)

    expect(screen.queryByText(/Nobody in this list/i)).not.toBeInTheDocument()
    // LoadErrorNotice's copy makes the distinction explicit, which is the whole point:
    // "This is a loading problem, not an empty list."
    expect(screen.getByText(/loading problem, not an empty list/i)).toBeInTheDocument()
  })

  it('still says the list is empty when the read SUCCEEDS and returns nothing', () => {
    // The counterpart to the test above: this page must distinguish "we failed" from
    // "there genuinely is nobody", or the fix would just hide the empty state.
    renderPage(<AdminPeoplePage role="nanny" />)

    expect(screen.getByText(/Nobody in this list/i)).toBeInTheDocument()
  })

  it('warns that the list is partial, and offers to load more', () => {
    reset({ truncated: true, hasMore: true })

    renderPage(<AdminPeoplePage role="family" />)

    expect(screen.getByRole('button', { name: /load more/i })).toBeInTheDocument()
  })

  it('does not offer to load more while the read is failing', () => {
    // A "load more" button next to a load error invites clicking through a broken read.
    reset({ error: new Error('permission-denied'), truncated: true })

    renderPage(<AdminPeoplePage role="family" />)

    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument()
  })
})


// Recording the credentials a sitter reports holding (TrustLine/CPR/First Aid) onto the profile.
// Writes `verifiedBadges` (the periwinkle credential chips) — the only admin surface that sets
// them. Little Lamb does NOT verify them (D77); the profile shows them as self-reported. This
// suite pins the whole round trip.
describe('AdminPeoplePage — recording a sitter credential', () => {
  it('opens a credential editor for an active sitter', async () => {
    reset({ users: [approvedNanny()], items: [approvedNanny()] })

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()
    await userEvent.click(screen.getByRole('button', { name: /credentials/i }))

    // The dialog must offer every credential badge as a toggle.
    const dialog = await screen.findByRole('dialog')
    for (const b of VERIFIED_BADGES) {
      expect(within(dialog).getByRole('checkbox', { name: new RegExp(b.label, 'i') })).toBeInTheDocument()
    }
  })

  it('does NOT offer self-reported badges — those belong to the nanny, not the admin', async () => {
    reset({ users: [approvedNanny()], items: [approvedNanny()] })

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()
    await userEvent.click(screen.getByRole('button', { name: /credentials/i }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByRole('checkbox', { name: /Pet-Friendly/i })).not.toBeInTheDocument()
  })

  it('reflects the badges the nanny already has as checked', async () => {
    nannyBadges.current = ['cpr']
    reset({ users: [approvedNanny()], items: [approvedNanny()] })

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()
    await userEvent.click(screen.getByRole('button', { name: /credentials/i }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('checkbox', { name: /CPR/i })).toBeChecked()
    expect(within(dialog).getByRole('checkbox', { name: /First Aid/i })).not.toBeChecked()
  })

  it('saves the toggled badge IDS (not labels) for the right nanny', async () => {
    // Ids are what lives on the nanny doc and what badgeLabel() resolves against, so
    // writing labels here would orphan the data the moment a label is edited in Settings.
    nannyBadges.current = ['cpr']
    reset({ users: [approvedNanny()], items: [approvedNanny()] })

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()
    await userEvent.click(screen.getByRole('button', { name: /credentials/i }))

    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /First Aid/i }))
    await userEvent.click(within(dialog).getByRole('button', { name: /save/i }))

    expect(saveVerifiedBadges).toHaveBeenCalledWith(['cpr', 'first_aid'])
  })

  it('removes a badge when it is unchecked', async () => {
    nannyBadges.current = ['cpr', 'first_aid']
    reset({ users: [approvedNanny()], items: [approvedNanny()] })

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()
    await userEvent.click(screen.getByRole('button', { name: /credentials/i }))

    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /CPR/i }))
    await userEvent.click(within(dialog).getByRole('button', { name: /save/i }))

    expect(saveVerifiedBadges).toHaveBeenCalledWith(['first_aid'])
  })

  it('offers no badge editor for families — verified badges are a nanny concept', async () => {
    const fam = approvedNanny({ uid: 'fam-1', role: 'family', fullName: 'The Chens' })
    reset({ users: [fam], items: [fam] })

    renderPage(<AdminPeoplePage role="family" />)
    await openActiveTab()

    expect(screen.queryByRole('button', { name: /credentials/i })).not.toBeInTheDocument()
  })
})


// Reviews were a WRITE-ONLY collection. useSubmitReview wrote to `reviews` from three
// surfaces and NOTHING in the codebase ever read it back — so families and nannies were
// asked to write feedback that no human being could open, while CLAUDE.md says reviews
// exist precisely to give Lucy and David ground-level insight into match quality.
// This suite pins the admin reader end of that round trip.
describe('AdminPeoplePage — reading the reviews left about someone', () => {
  it('opens a reviews panel for a person', async () => {
    reset({ users: [approvedNanny()], items: [approvedNanny()] })
    reviewsResult.items = [review()]

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()
    await userEvent.click(screen.getByRole('button', { name: /reviews/i }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('shows the rating, the comment, and which booking it refers to', async () => {
    reset({ users: [approvedNanny()], items: [approvedNanny()] })
    reviewsResult.items = [review()]

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()
    await userEvent.click(screen.getByRole('button', { name: /reviews/i }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Maria was wonderful with the twins/i)).toBeInTheDocument()
    expect(within(dialog).getByText(/5\s*\/\s*5/)).toBeInTheDocument()
    // The booking is what makes a review actionable — "which visit was this?"
    expect(within(dialog).getByText(/bk_20260410/)).toBeInTheDocument()
  })

  it('says who wrote it, by role — a family reviewing a nanny is not the same signal', async () => {
    reset({ users: [approvedNanny()], items: [approvedNanny()] })
    reviewsResult.items = [review({ authorRole: 'family' })]

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()
    await userEvent.click(screen.getByRole('button', { name: /reviews/i }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/from the family/i)).toBeInTheDocument()
  })

  it('renders a review with no comment — a bare rating is still signal', async () => {
    reset({ users: [approvedNanny()], items: [approvedNanny()] })
    reviewsResult.items = [review({ comment: '' })]

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()
    await userEvent.click(screen.getByRole('button', { name: /reviews/i }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/2\s*\/\s*5|5\s*\/\s*5/)).toBeInTheDocument()
    expect(within(dialog).getByText(/no comment/i)).toBeInTheDocument()
  })

  it('shows a load error, NOT "no reviews yet", when the read fails', async () => {
    // The D50 failure again: a permission error renders identically to "nobody has left
    // feedback", and an admin would draw exactly the wrong conclusion about match quality.
    reset({ users: [approvedNanny()], items: [approvedNanny()] })
    reviewsResult.error = new Error('permission-denied')

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()
    await userEvent.click(screen.getByRole('button', { name: /reviews/i }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText(/no reviews yet/i)).not.toBeInTheDocument()
    expect(within(dialog).getByText(/loading problem, not an empty list/i)).toBeInTheDocument()
  })

  it('still says there are none when the read SUCCEEDS and returns nothing', async () => {
    reset({ users: [approvedNanny()], items: [approvedNanny()] })

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()
    await userEvent.click(screen.getByRole('button', { name: /reviews/i }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/no reviews yet/i)).toBeInTheDocument()
  })

  it('offers the reviews panel for families too — reviews run both ways', async () => {
    const fam = approvedNanny({ uid: 'fam-1', role: 'family', fullName: 'The Chens' })
    reset({ users: [fam], items: [fam] })

    renderPage(<AdminPeoplePage role="family" />)
    await openActiveTab()

    expect(screen.getByRole('button', { name: /reviews/i })).toBeInTheDocument()
  })
})


// Rejection is the one irreversible click on this page. Approve and Reject were adjacent
// `size="sm"` buttons with no confirmation anywhere in the app, and both disappeared the
// instant Reject was clicked — the row moved to the `rejected` tab where nothing could undo
// it. One misclick permanently killed a real family's account, and because platform email
// is not live (Resend DNS), the wrongly-rejected family would never be told: they'd sit on
// the holding page refreshing forever. These tests pin BOTH halves of the fix — the guard
// in front of the destructive click, and the way back out of it.
describe('AdminPeoplePage — confirming a rejection', () => {
  function pendingFamily(over: Partial<UserDoc> = {}): UserDoc {
    return {
      uid: 'fam-9',
      fullName: 'The Alvarez Family',
      email: 'alvarez@example.com',
      role: 'family',
      approved: false,
      status: 'pending',
      ...over,
    } as UserDoc
  }

  it('does NOT reject on the first click — it asks first', async () => {
    const fam = pendingFamily()
    reset({ users: [fam], items: [fam] })

    renderPage(<AdminPeoplePage role="family" />)
    await userEvent.click(screen.getByRole('button', { name: /^reject$/i }))

    // The whole point: the write must not have happened yet.
    expect(adminActions.reject).not.toHaveBeenCalled()
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('names the person in the dialog — a confirm that omits WHO is useless against a misclick', async () => {
    const fam = pendingFamily()
    reset({ users: [fam], items: [fam] })

    renderPage(<AdminPeoplePage role="family" />)
    await userEvent.click(screen.getByRole('button', { name: /^reject$/i }))

    const dialog = await screen.findByRole('dialog')
    // Named at least once (heading and body both carry it) — the requirement is that the
    // admin cannot possibly confirm without seeing WHOSE application they are killing.
    expect(within(dialog).getAllByText(/The Alvarez Family/).length).toBeGreaterThan(0)
  })

  it('warns that the applicant will NOT be told, because platform email is not live', async () => {
    const fam = pendingFamily()
    reset({ users: [fam], items: [fam] })

    renderPage(<AdminPeoplePage role="family" />)
    await userEvent.click(screen.getByRole('button', { name: /^reject$/i }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/won’t be notified|will not be notified/i)).toBeInTheDocument()
  })

  it('rejects nobody when the dialog is dismissed', async () => {
    const fam = pendingFamily()
    reset({ users: [fam], items: [fam] })

    renderPage(<AdminPeoplePage role="family" />)
    await userEvent.click(screen.getByRole('button', { name: /^reject$/i }))

    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /keep them|never mind|cancel/i }))

    expect(adminActions.reject).not.toHaveBeenCalled()
  })

  it('rejects the right person once confirmed', async () => {
    const fam = pendingFamily()
    reset({ users: [fam], items: [fam] })

    renderPage(<AdminPeoplePage role="family" />)
    await userEvent.click(screen.getByRole('button', { name: /^reject$/i }))

    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /^remove$/i }))

    expect(adminActions.reject).toHaveBeenCalledWith('fam-9', 'The Alvarez Family', 'family')
  })

  it('leaves Approve unguarded — only the destructive click earns friction', async () => {
    // Deliberate asymmetry. Approving by mistake is recoverable in seconds; rejecting is not.
    const fam = pendingFamily()
    reset({ users: [fam], items: [fam] })

    renderPage(<AdminPeoplePage role="family" />)
    await userEvent.click(screen.getByRole('button', { name: /^approve$/i }))

    expect(adminActions.approve).toHaveBeenCalledWith('fam-9', 'The Alvarez Family', 'family')
  })
})


describe('AdminPeoplePage — undoing a rejection', () => {
  function rejectedFamily(over: Partial<UserDoc> = {}): UserDoc {
    return {
      uid: 'fam-9',
      fullName: 'The Alvarez Family',
      email: 'alvarez@example.com',
      role: 'family',
      approved: false,
      status: 'rejected',
      ...over,
    } as UserDoc
  }

  async function openRejectedTab() {
    await userEvent.click(screen.getByRole('tab', { name: /^rejected$/i }))
  }

  it('offers a way back for someone on the rejected tab', async () => {
    const fam = rejectedFamily()
    reset({ users: [fam], items: [fam] })

    renderPage(<AdminPeoplePage role="family" />)
    await openRejectedTab()

    expect(screen.getByRole('button', { name: /reinstate/i })).toBeInTheDocument()
  })

  it('reinstates a removed member (restores them to active)', async () => {
    // Reinstate undoes a removal. Under the listing-service model there is no "pending" review
    // state to return to, so reinstate restores the member to approved+active directly (the
    // payload itself lives in useAdmin.reinstate; here we assert the control calls it).
    const fam = rejectedFamily()
    reset({ users: [fam], items: [fam] })

    renderPage(<AdminPeoplePage role="family" />)
    await openRejectedTab()
    await userEvent.click(screen.getByRole('button', { name: /reinstate/i }))

    expect(adminActions.reinstate).toHaveBeenCalledWith('fam-9')
  })

  it('does not offer Reinstate to people who were never rejected', async () => {
    const active = approvedNanny()
    reset({ users: [active], items: [active] })

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()

    expect(screen.queryByRole('button', { name: /reinstate/i })).not.toBeInTheDocument()
  })
})

// Removal is the Terms-enforcement lever (D77): Little Lamb does not approve or interview, but it
// CAN take down an active member who breaks the Terms. The row offers Remove on an active member,
// behind a confirm dialog, and it calls reject() (status → rejected).
describe('AdminPeoplePage — removing an active member', () => {
  it('offers Remove on an active member and removes them once confirmed', async () => {
    const active = approvedNanny()
    reset({ users: [active], items: [active] })

    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()

    await userEvent.click(screen.getByRole('button', { name: /^remove$/i }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /^remove$/i }))

    expect(adminActions.reject).toHaveBeenCalledWith('nanny-1', 'Maria Reyes', 'nanny')
  })
})

// The application answers now persist (ba8976c), but the row still showed only a name, an
// email and a stage — not even the phone, which was always stored. Lucy was approving families
// with none of the content she is meant to be reviewing, which is what "we personally review
// every family" is supposed to mean.
//
// Everything here is OPTIONAL: pre-existing accounts have none of it, and a RETURNING Google
// user keeps their old doc, so the row must degrade rather than render "undefined".
describe('AdminPeoplePage — the application is visible to the person approving it', () => {
  function applicant(over: Partial<UserDoc> = {}): UserDoc {
    return {
      uid: 'fam-1',
      fullName: 'The Ortegas',
      email: 'ortega@example.com',
      role: 'family',
      approved: false,
      status: 'pending',
      ...over,
    } as UserDoc
  }

  function showFamily(u: UserDoc) {
    reset({ users: [u], items: [u] })
    renderPage(<AdminPeoplePage role="family" />)
  }

  it('shows a family\u2019s children and notes', () => {
    // Neighbourhood was removed from the application (2026-09) \u2014 the home address covers it.
    showFamily(
      applicant({
        phone: '805-555-0142',
        children: 'Olive (4), Theo (7)',
        notes: 'Theo has a mild peanut allergy',
      } as Partial<UserDoc>),
    )
    expect(screen.getByText(/Olive \(4\), Theo \(7\)/)).toBeInTheDocument()
    expect(screen.getByText(/peanut allergy/)).toBeInTheDocument()
  })

  it('shows the phone number, which was persisted all along but never rendered', () => {
    showFamily(applicant({ phone: '805-555-0142' }))
    expect(screen.getByText(/805-555-0142/)).toBeInTheDocument()
  })

  it('shows a nanny\u2019s experience and personal statement', () => {
    const n = applicant({
      uid: 'nanny-9',
      role: 'nanny',
      fullName: 'Priya Raman',
      yearsExperience: '5+',
      personalStatement: 'I have cared for infants since 2019.',
    } as Partial<UserDoc>)
    reset({ users: [n], items: [n] })
    renderPage(<AdminPeoplePage role="nanny" />)
    expect(screen.getByText(/5\+/)).toBeInTheDocument()
    expect(screen.getByText(/infants since 2019/)).toBeInTheDocument()
  })

  // The degradation case. A returning Google user has none of these fields.
  it('renders cleanly when the applicant has no application fields at all', () => {
    showFamily(applicant())
    expect(screen.getByText('The Ortegas')).toBeInTheDocument()
    expect(screen.queryByText(/undefined|null/i)).not.toBeInTheDocument()
  })
})


// ---------------------------------------------------------------------------
// Silent-failure class. approve / reject / reinstate were fire-and-forget: the
// promise was created and dropped, so a permission-denied or an offline write
// produced NOTHING on screen. The row does not move (it is driven by the
// snapshot, which never changed), and Lucy reads a row that stayed put as "the
// list just hasn't refreshed" rather than "that write failed".
//
// The rejection case is the expensive one: Lucy confirms a rejection, sees no
// error, and moves on believing the applicant is declined. The account is still
// pending and approvable — which is how an unvetted family gets in the door.
// ---------------------------------------------------------------------------
describe('AdminPeoplePage — a failed admin action must never pass for success', () => {
  function pendingNanny(over: Partial<UserDoc> = {}): UserDoc {
    return {
      uid: 'nanny-7',
      fullName: 'Dana Whitfield',
      email: 'dana@example.com',
      role: 'nanny',
      approved: false,
      status: 'pending',
      stage: 'under_review',
      ...over,
    } as UserDoc
  }

  it('shows an error when a REJECTION fails, rather than letting it look done', async () => {
    adminActions.reject.mockRejectedValueOnce(new Error('permission-denied'))
    const n = pendingNanny()
    reset({ users: [n], items: [n] })

    renderPage(<AdminPeoplePage role="nanny" />)
    await userEvent.click(screen.getByRole('button', { name: /^reject$/i }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /^remove$/i }))

    const alert = await screen.findByRole('alert')
    // Naming the person matters: the page lists many rows and the error has to say
    // which one is still sitting unrejected.
    expect(alert).toHaveTextContent(/Dana Whitfield/)
    expect(alert).toHaveTextContent(/reject/i)
  })

  it('shows an error when an APPROVAL fails', async () => {
    adminActions.approve.mockRejectedValueOnce(new Error('permission-denied'))
    const n = pendingNanny()
    reset({ users: [n], items: [n] })

    renderPage(<AdminPeoplePage role="nanny" />)
    await userEvent.click(screen.getByRole('button', { name: /^approve$/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/Dana Whitfield/)
  })

  it('shows an error when a REINSTATE fails', async () => {
    adminActions.reinstate.mockRejectedValueOnce(new Error('offline'))
    const n = pendingNanny({ status: 'rejected' })
    reset({ users: [n], items: [n] })

    renderPage(<AdminPeoplePage role="nanny" />)
    await userEvent.click(screen.getByRole('tab', { name: /^rejected$/i }))
    await userEvent.click(screen.getByRole('button', { name: /reinstate/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/Dana Whitfield/)
  })


  it('says nothing when the action SUCCEEDS — no error on the happy path', async () => {
    // Guards the fix against the lazy version that renders the notice unconditionally.
    const n = pendingNanny()
    reset({ users: [n], items: [n] })

    renderPage(<AdminPeoplePage role="nanny" />)
    await userEvent.click(screen.getByRole('button', { name: /^approve$/i }))

    await waitFor(() => expect(adminActions.approve).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('disables the row’s buttons while a write is in flight', async () => {
    let release: () => void = () => {}
    adminActions.approve.mockImplementationOnce(
      () => new Promise<void>((res) => { release = () => res() }),
    )
    const n = pendingNanny()
    reset({ users: [n], items: [n] })

    renderPage(<AdminPeoplePage role="nanny" />)
    const approve = screen.getByRole('button', { name: /^approve$/i })
    await userEvent.click(approve)

    await waitFor(() => expect(approve).toBeDisabled())
    release()
    await waitFor(() => expect(approve).not.toBeDisabled())
  })
})

function sitterProfile(over: Partial<DirectoryNanny> = {}): DirectoryNanny {
  return {
    uid: 'nanny-1',
    fullName: 'Maria Reyes',
    photoURL: null,
    bio: 'I love outdoor play and messy art projects.',
    yearsExperience: '',
    personalStatement: '',
    selfBadges: [],
    verifiedBadges: [],
    availability: [],
    ...over,
  } as DirectoryNanny
}

// David (2026-11-30): the admin's view of a sitter should be the same one families get —
// directory cards on the left, the full profile on the right — with the admin levers on top.
describe('AdminPeoplePage — sitters look the way families see them', () => {
  const ana = () =>
    approvedNanny({ uid: 'nanny-2', fullName: 'Ana Lopez', email: 'ana@example.com' })

  it('shows the selected sitter’s full family-facing profile', async () => {
    reset({ users: [approvedNanny()], items: [approvedNanny()] })
    directory.current = [sitterProfile()]
    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()

    const pane = screen.getByRole('region', { name: /sitter profile/i })
    expect(within(pane).getByRole('heading', { name: 'Maria Reyes' })).toBeInTheDocument()
    expect(within(pane).getByText(/outdoor play and messy art/i)).toBeInTheDocument()
    // the admin levers sit on the profile, not on a separate row
    expect(within(pane).getByRole('button', { name: /credentials/i })).toBeInTheDocument()
  })

  it('lists sitters as the same directory cards families browse', async () => {
    reset({ users: [approvedNanny(), ana()], items: [approvedNanny(), ana()] })
    directory.current = [sitterProfile(), sitterProfile({ uid: 'nanny-2', fullName: 'Ana Lopez', bio: 'Bilingual, loves reading.' })]
    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()

    expect(screen.getByRole('link', { name: /Maria Reyes/ })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('link', { name: /Ana Lopez/ })).not.toHaveAttribute('aria-current')
  })

  it('clicking another sitter opens their profile, with the levers acting on them', async () => {
    reset({ users: [approvedNanny(), ana()], items: [approvedNanny(), ana()] })
    directory.current = [sitterProfile(), sitterProfile({ uid: 'nanny-2', fullName: 'Ana Lopez', bio: 'Bilingual, loves reading.' })]
    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()

    await userEvent.click(screen.getByRole('link', { name: /Ana Lopez/ }))
    const pane = screen.getByRole('region', { name: /sitter profile/i })
    expect(within(pane).getByText(/Bilingual, loves reading/)).toBeInTheDocument()
    await userEvent.click(within(pane).getByRole('button', { name: /^remove$/i }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /^remove$/i }))
    expect(adminActions.reject).toHaveBeenCalledWith('nanny-2', 'Ana Lopez', 'nanny')
  })

  it('still lists and manages a sitter who has not set up a profile yet', async () => {
    reset({ users: [approvedNanny()], items: [approvedNanny()] })
    directory.current = []
    renderPage(<AdminPeoplePage role="nanny" />)
    await openActiveTab()

    const pane = screen.getByRole('region', { name: /sitter profile/i })
    expect(within(pane).getByText(/hasn.t set up (a|their) profile/i)).toBeInTheDocument()
    expect(within(pane).getByRole('button', { name: /credentials/i })).toBeInTheDocument()
  })

  it('families keep the plain row list', async () => {
    const fam = { ...approvedNanny(), uid: 'fam-1', role: 'family', fullName: 'The Kims' } as UserDoc
    reset({ users: [fam], items: [fam] })
    renderPage(<AdminPeoplePage role="family" />)
    await openActiveTab()
    expect(screen.queryByRole('region', { name: /sitter profile/i })).toBeNull()
    expect(screen.getByText('The Kims')).toBeInTheDocument()
  })
})
