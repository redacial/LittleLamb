import { useRef, useState } from 'react'
import { useUsersByRole, useAdminActions } from '../../hooks/useAdmin'
import { useNannyDirectory, type DirectoryNanny } from '../../hooks/useNannies'
import { useMediaQuery, LG_QUERY } from '../../hooks/useMediaQuery'
import { NannyListCard } from '../../components/NannyListCard'
import { NannyProfilePane } from '../shared/NannyProfilePage'
import { PageHeader, PageBody } from '../../components/layout/AppLayout'
import { Card, Button, Avatar, StatusPill, LoadErrorNotice, TruncatedNotice, Modal } from '../../components/ui'
import { VerifiedBadgesModal } from '../../components/admin/VerifiedBadgesModal'
import { PersonReviewsModal } from '../../components/admin/PersonReviewsModal'
import { cn } from '../../lib/cn'
import type { Role, UserDoc } from '../../types'

type Tab = 'active' | 'pending' | 'inactive' | 'rejected'

/**
 * Admin management of sitters or families. Tabs by status; the live levers are Credentials,
 * Reviews, and Reject/Reinstate (remove/restore — the Terms-enforcement path). Little Lamb does
 * not approve or interview sitters (D77), so there is no application-stage / interview tracker;
 * the Approve control remains only as a fallback for any legacy account still marked pending.
 * Theme note: this is a dense work surface — paper rows on the paper shell, sand tab strip, no
 * tilt or grain. Only the tab
 * strip and status pills carry colour; motion is limited to button hover/focus.
 */
export function AdminPeoplePage({ role }: { role: Extract<Role, 'nanny' | 'family'> }) {
  const { users, loading, error, truncated, loadMore, loadingMore } = useUsersByRole(role)
  const { approve, reject, reinstate } = useAdminActions()
  const [tab, setTab] = useState<Tab>('pending')

  const filtered = users.filter((u) => {
    if (tab === 'active') return u.approved && u.status === 'approved'
    if (tab === 'pending') return !u.approved && u.status === 'pending'
    if (tab === 'rejected') return u.status === 'rejected'
    return u.status === 'inactive'
  })

  return (
    <>
      <PageHeader title={role === 'nanny' ? 'Nannies' : 'Families'} subtitle="Manage accounts, credentials and reviews." />
      <PageBody>
        <div
          role="tablist"
          className="mb-5 flex gap-1 rounded-full border-1.5 border-ll-sand bg-ll-sand p-1"
        >
          {(['pending', 'active', 'inactive', 'rejected'] as Tab[]).map((t) => {
            const selected = tab === t
            return (
              <button
                key={t}
                role="tab"
                aria-selected={selected}
                onClick={() => setTab(t)}
                className={cn(
                  'flex-1 rounded-full px-3 py-1.5 text-sm font-bold capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ll-sage focus-visible:ring-offset-2 focus-visible:ring-offset-ll-sand',
                  selected
                    ? 'bg-ll-note-sage text-ll-sage-deep shadow-soft'
                    : 'text-ll-ink hover:text-ll-ink',
                )}
              >
                {t}
              </button>
            )
          })}
        </div>

        {/* A failed read must never render as "Nobody in this list" — an empty approvals
            queue reads as "no applicants" while real people sit unreviewed. */}
        {error && <LoadErrorNotice what={role === 'nanny' ? 'the nanny list' : 'the family list'} />}

        {/* Rendered per-tab, not only when the whole list is long: the tabs filter
            client-side, so a partial read can hide pending applicants under a tab that
            looks empty. */}
        {truncated && !error && (
          <div className="mb-4">
            <TruncatedNotice
              shown={users.length}
              what={role === 'nanny' ? 'nannies' : 'families'}
              onLoadMore={loadMore}
              loadingMore={loadingMore}
            />
          </div>
        )}

        {loading ? (
          <p className="text-ll-ink">Loading…</p>
        ) : error ? null : filtered.length === 0 ? (
          <Card surface="paper">
            <p className="text-sm text-ll-ink">
              Nobody in this list{truncated ? ' yet — load more to keep looking.' : '.'}
            </p>
          </Card>
        ) : role === 'nanny' ? (
          <SitterDirectory
            users={filtered}
            onApprove={(u) => approve(u.uid, u.fullName, role)}
            onReject={(u) => reject(u.uid, u.fullName, role)}
            onReinstate={(u) => reinstate(u.uid)}
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((u) => (
              <PersonRow
                key={u.uid}
                user={u}
                role={role}
                onApprove={() => approve(u.uid, u.fullName, role)}
                onReject={() => reject(u.uid, u.fullName, role)}
                onReinstate={() => reinstate(u.uid)}
              />
            ))}
          </div>
        )}
      </PageBody>
    </>
  )
}

/**
 * What the applicant actually wrote on /apply.
 *
 * Until this existed, Lucy approved families seeing a name, an email and nothing else — so
 * "we personally review every family" was not backed by any data on screen. The answers were
 * being collected and thrown away (they went to sessionStorage, which nothing read).
 *
 * Every field is optional by design: accounts created before this shipped have none of them,
 * and a RETURNING Google user keeps their existing doc, so absence is normal and must render
 * as nothing rather than as "undefined".
 */
function ApplicationSummary({ user: u, role }: { user: UserDoc; role: 'nanny' | 'family' }) {
  const rows =
    role === 'family'
      ? [
          { label: 'Children', value: u.children },
          { label: 'Notes', value: u.notes },
        ]
      : [
          { label: 'Experience', value: u.yearsExperience },
          { label: 'About', value: u.personalStatement },
        ]
  const filled = rows.filter((r) => r.value?.trim())
  if (!filled.length) return null

  return (
    <dl className="mt-2 space-y-1">
      {filled.map((r) => (
        <div key={r.label} className="flex gap-2 text-sm">
          <dt className="shrink-0 font-mono text-mono-sm uppercase tracking-wide text-ll-ink">
            {r.label}
          </dt>
          {/* Free text the applicant typed — wrap it rather than truncating. An allergy note
              cut off mid-sentence is worse than a taller row. */}
          <dd className="min-w-0 whitespace-pre-wrap break-words text-ll-ink">{r.value}</dd>
        </div>
      ))}
    </dl>
  )
}

interface PersonActionProps {
  user: UserDoc
  role: 'nanny' | 'family'
  // Promise-returning by contract, not `() => void`: `run` below awaits these to catch a
  // failed write, and a void-typed callback would silently discard the rejection — which
  // is precisely the bug this row is being fixed for.
  onApprove: () => Promise<unknown>
  onReject: () => Promise<unknown>
  onReinstate: () => Promise<unknown>
}

function PersonRow(props: PersonActionProps) {
  const { user: u, role } = props
  return (
    <Card surface="paper" inset={false} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
      <div className="flex items-center gap-3">
        <Avatar name={u.fullName} size="md" />
        <div className="min-w-0">
          <p className="font-semibold text-ll-ink">{u.fullName}</p>
          <p className="text-sm text-ll-ink">{u.email}</p>
          {u.phone && <p className="text-sm text-ll-ink">{u.phone}</p>}
          <ApplicationSummary user={u} role={role} />
        </div>
      </div>
      <PersonActions {...props} />
    </Card>
  )
}

/**
 * The admin levers for one person — status, Credentials (sitters), Reviews, Approve / Remove /
 * Reinstate — plus their dialogs and the row-scoped error. Shared by the family row list and the
 * sitter profile pane so both act identically.
 */
function PersonActions({ user: u, role, onApprove, onReject, onReinstate }: PersonActionProps) {
  const [badgesOpen, setBadgesOpen] = useState(false)
  const [reviewsOpen, setReviewsOpen] = useState(false)
  const [confirmReject, setConfirmReject] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /**
   * Approve / reject / reinstate / advance were fire-and-forget — the promise was created
   * and dropped. A permission-denied or an offline write produced nothing on screen, and
   * because these rows are driven by a Firestore snapshot that never changed, the row
   * simply stayed put. Lucy reads a row that didn't move as "the list hasn't refreshed",
   * not as "that write failed".
   *
   * The rejection case is the expensive one: she confirms, sees no error, and moves on
   * believing the applicant is declined — while the account is still pending and still
   * approvable. That is how an unvetted family gets in the door.
   *
   * The error is scoped to the ROW, not the page: the message has to say which person is
   * still sitting in the wrong state, and a page-level banner over a long list wouldn't.
   */
  async function run(action: () => Promise<unknown>, verb: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch {
      setError(`We couldn’t ${verb} ${u.fullName}. Nothing was changed — please try again.`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill status={u.status} tone={u.status === 'approved' ? 'confirmed' : u.status === 'rejected' ? 'cancelled' : 'pending'} />
        {/* Records the credentials a sitter reports holding (TrustLine/CPR/First Aid) onto the
            profile. Little Lamb does not verify them (D77); the chip shows as self-reported. */}
        {role === 'nanny' && (
          <Button size="sm" variant="ghost" onClick={() => setBadgesOpen(true)}>
            Credentials
          </Button>
        )}
        {/* Offered for BOTH roles: reviews run in both directions (a nanny reviews the
            family too), and until now nothing in the app read the collection back at all. */}
        <Button size="sm" variant="ghost" onClick={() => setReviewsOpen(true)}>
          Reviews
        </Button>
        {/* Approve is a fallback only: no new account is ever pending (sitters and families
            self-activate, D77), but a legacy pending account still needs a way in. */}
        {!u.approved && u.status === 'pending' && (
          <Button size="sm" disabled={busy} onClick={() => run(onApprove, 'approve')}>
            Approve
          </Button>
        )}
        {/* Remove/deactivate — the Terms-enforcement lever — on any active OR pending member.
            Asks first (unlike the one-click actions): removal turns off their account. */}
        {u.approved && u.status === 'approved' && (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => setConfirmReject(true)}
          >
            Remove
          </Button>
        )}
        {!u.approved && u.status === 'pending' && (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => setConfirmReject(true)}
          >
            Reject
          </Button>
        )}
        {/* The way back out of a misclick. Without this the rejected tab was a dead end —
            the row landed here and no control on the page could move it again. */}
        {u.status === 'rejected' && (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(onReinstate, 'reinstate')}>
            Reinstate
          </Button>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="w-full rounded-ll-input border-1.5 border-red-400 bg-white px-3 py-2 text-sm font-semibold text-red-600"
        >
          {error}
        </p>
      )}
      {role === 'nanny' && (
        <VerifiedBadgesModal
          uid={u.uid}
          fullName={u.fullName}
          open={badgesOpen}
          onClose={() => setBadgesOpen(false)}
        />
      )}
      <PersonReviewsModal
        uid={u.uid}
        fullName={u.fullName}
        open={reviewsOpen}
        onClose={() => setReviewsOpen(false)}
      />
      <Modal
        open={confirmReject}
        onClose={() => setConfirmReject(false)}
        title={`Remove ${u.fullName}?`}
      >
        <p className="text-sm text-ll-ink">
          <span className="font-semibold text-ll-ink">{u.fullName}</span> ({u.email}) will be
          removed and moved to the rejected tab. Their account is turned off and they can’t use
          the platform.
        </p>
        {/* Naming the email gap is the point. Lucy would otherwise reasonably assume the
            platform breaks the news for her. */}
        <p className="mt-3 text-sm text-ll-ink">
          They <span className="font-semibold text-ll-ink">won’t be notified</span> — platform
          email isn’t live yet, so nothing is sent automatically. If they should know, contact
          them yourself.
        </p>
        <p className="mt-3 text-sm text-ll-ink">
          You can undo this from the rejected tab.
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmReject(false)}>
            Keep them
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setConfirmReject(false)
              void run(onReject, 'reject')
            }}
          >
            Remove
          </Button>
        </div>
      </Modal>
    </>
  )
}

/**
 * Sitters, shown the way families see them (David, 2026-11-30): the family directory's own cards
 * on the left and the family-facing profile pane on the right, with the admin levers in a bar on
 * top of the pane. The tabs above still filter by account status (from users/{uid}); the profile
 * comes from nannies/{uid}. A sitter with no profile doc yet still gets a card and the levers.
 * Desktop is side-by-side; below lg the selected pane stacks above the list.
 */
function SitterDirectory({
  users,
  onApprove,
  onReject,
  onReinstate,
}: {
  users: UserDoc[]
  onApprove: (u: UserDoc) => Promise<unknown>
  onReject: (u: UserDoc) => Promise<unknown>
  onReinstate: (u: UserDoc) => Promise<unknown>
}) {
  const { nannies, error: directoryError } = useNannyDirectory()
  const isDesktop = useMediaQuery(LG_QUERY)
  const paneRef = useRef<HTMLElement>(null)
  const [chosenId, setChosenId] = useState<string | null>(null)

  const profiles = new Map(nannies.map((n) => [n.uid, n]))
  // Always show someone: the chosen sitter if still in this tab, otherwise the first.
  const selected = users.find((u) => u.uid === chosenId) ?? users[0]
  const selectedProfile = selected ? profiles.get(selected.uid) : undefined

  function choose(uid: string) {
    setChosenId(uid)
    if (!isDesktop) paneRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  return (
    <>
      {directoryError && <LoadErrorNotice what="sitter profiles" />}
      <div className="flex flex-col gap-4 lg:grid lg:h-[calc(100vh-13rem)] lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-6">
        <div className="min-w-0 lg:h-full lg:overflow-y-auto lg:pr-2">
          <ul className="space-y-4">
            {users.map((u) => {
              const profile = profiles.get(u.uid)
              return (
                <li key={u.uid}>
                  {profile ? (
                    <NannyListCard
                      nanny={withName(profile, u)}
                      profileBase="/admin"
                      selected={u.uid === selected?.uid}
                      onSelect={choose}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => choose(u.uid)}
                      aria-current={u.uid === selected?.uid ? 'true' : undefined}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-ll-card border-1.5 border-dashed bg-ll-paper p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ll-sage',
                        u.uid === selected?.uid ? 'border-ll-sage' : 'border-ll-sand',
                      )}
                    >
                      <Avatar name={u.fullName} size="md" />
                      <span className="min-w-0">
                        <span className="block font-semibold text-ll-ink">{u.fullName}</span>
                        <span className="block text-sm text-ll-ink">Profile not set up yet</span>
                      </span>
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>

        {selected && (
          <section
            ref={paneRef}
            aria-label="Sitter profile"
            className="order-first flex min-w-0 scroll-mt-4 flex-col gap-3 lg:order-none lg:h-full"
          >
            <Card surface="paper" inset={false} className="space-y-2 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <p className="font-mono text-mono-sm uppercase tracking-wide text-ll-ink">Admin</p>
                <p className="text-sm text-ll-ink">
                  <span className="font-semibold">{selected.fullName}</span> · {selected.email}
                  {selected.phone ? ` · ${selected.phone}` : ''}
                </p>
                <ApplicationSummary user={selected} role="nanny" />
              </div>
              <PersonActions
                key={selected.uid}
                user={selected}
                role="nanny"
                onApprove={() => onApprove(selected)}
                onReject={() => onReject(selected)}
                onReinstate={() => onReinstate(selected)}
              />
            </Card>
            <div className="min-h-0 flex-1">
              {selectedProfile ? (
                <NannyProfilePane nanny={withName(selectedProfile, selected)} canBook={false} />
              ) : (
                <Card surface="paper">
                  <p className="text-sm text-ll-ink">
                    {selected.fullName} hasn’t set up a profile yet, so families can’t see them in
                    the directory.
                  </p>
                </Card>
              )}
            </div>
          </section>
        )}
      </div>
    </>
  )
}

/** Older profile docs may lack fullName; the account's name is the fallback. */
function withName(profile: DirectoryNanny, u: UserDoc): DirectoryNanny {
  return profile.fullName ? profile : { ...profile, fullName: u.fullName }
}
