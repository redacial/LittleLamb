import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../components/ui/Toast'
import { FamilyCalendarPage } from './FamilyCalendarPage'

// These suites freeze the clock with vi.setSystemTime (so the 25h/same-day routing is
// deterministic). Vitest does NOT restore it automatically, and a frozen Date leaks into
// whatever test FILE runs next in the same worker — which hung the full `vitest run` (a later
// component that loops relative to "now" spins forever against a stale clock). Restore real
// timers when this file is done so the mocked clock never escapes it.
afterAll(() => {
  vi.useRealTimers()
})

// Recurring bookings were unreachable dead code: `recurring: true` appeared NOWHERE in src/,
// because neither createBooking call site ever passed the flag and no UI could set it. The
// hourly 48h auto-cancel job, the recurring_booking_auto_cancelled template and a composite
// index all existed to serve a value that could never be written.
//
// These specs pin the family-facing control that finally sets it, and — more importantly —
// the two ways it must REFUSE to. A recurring booking is a standing weekly claim on a nanny,
// so it must never be created off a slot the nanny never opened, or off a request the nanny
// has not yet accepted.

// Typed with the one argument the page actually passes, so `calls[0][0]` is a real object
// rather than `never` — the assertions below inspect the created booking's fields.
const createBooking = vi.fn((_input: Record<string, unknown>) => Promise.resolve('new-booking-id'))

// Dates RELATIVE to the machine clock, not hardcoded — a fixed '2026-09-07' silently drifts under
// 25h (then <0h) as that day approaches and passes, which would flip the routing the confirm tests
// assert. MONDAY is the Monday ~2 weeks out (always comfortably ≥25h and inside the nanny's Monday
// hours → confirmed); TUESDAY is the day after (a Tuesday she never opened → job board).
function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function nextMondayAtLeast(daysOut: number): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + daysOut)
  // Advance to the next Monday (getDay() === 1).
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1)
  return d
}
const MONDAY_DATE = nextMondayAtLeast(10)
const MONDAY = iso(MONDAY_DATE)
const TUESDAY = iso(new Date(MONDAY_DATE.getTime() + 86_400_000))

const nanny = {
  uid: 'n1',
  fullName: 'Priya',
  availability: [{ day: 1, start: '15:00', end: '20:00' }],
}

vi.mock('../../hooks/useBookings', () => ({
  useMyBookings: () => ({ bookings: [], loading: false }),
  createBooking: (input: Record<string, unknown>) => createBooking(input),
}))

vi.mock('../../hooks/useNannies', () => ({
  useNannyDirectory: () => ({ nannies: [nanny], loading: false }),
}))

vi.mock('../../hooks/useProfile', () => ({
  useFamilyProfile: () => ({
    profile: { homeAddress: '5 Cliff Dr, Santa Barbara, CA' },
    loading: false,
  }),
}))

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    profile: { fullName: 'The Ortegas' },
    user: { uid: 'f1' },
  }),
}))

/**
 * Open the booking modal on a given day. The page now defaults to the WEEK view, so this helper
 * first switches to the Month view (whose day-number buttons these existing specs navigate by),
 * then steps the month header to the target month and clicks the day. The week-view drag path has
 * its own specs below.
 */
async function openBookingModal(
  user: ReturnType<typeof userEvent.setup>,
  isoDate: string,
  // By-nanny mode is entered via ?nanny= in the URL (arriving from a sitter profile). Default is
  // the normal calendar (no param) → the soft "any time / any sitter" flow.
  initialEntries: string[] = ['/family/calendar'],
) {
  render(
    <MemoryRouter initialEntries={initialEntries}>
      <ToastProvider>
        <FamilyCalendarPage />
      </ToastProvider>
    </MemoryRouter>,
  )

  // Switch to the month grid so the day-number navigation below applies.
  await user.click(screen.getByRole('button', { name: /^month$/i }))

  const target = new Date(`${isoDate}T00:00:00`)
  // Step the month header forward from "today" until we land on the target month.
  for (let i = 0; i < 60; i++) {
    const header = screen.getByText(/^[A-Z][a-z]+ \d{4}$/)
    const shown = new Date(`${header.textContent} 1`)
    if (
      shown.getFullYear() === target.getFullYear() &&
      shown.getMonth() === target.getMonth()
    ) {
      break
    }
    await user.click(
      screen.getByRole('button', {
        name: shown < target ? /next month/i : /previous month/i,
      }),
    )
  }

  const dayNumber = String(target.getDate())
  const dayCells = screen
    .getAllByRole('button')
    .filter((b) => b.textContent?.trim().startsWith(dayNumber))
  await user.click(dayCells[0])
}

/** The recurring checkbox, by its visible label. */
function recurringBox() {
  return screen.getByRole('checkbox', { name: /make this recurring/i })
}

describe('FamilyCalendarPage — "Make this recurring"', () => {
  beforeEach(() => {
    createBooking.mockClear()
    vi.setSystemTime(new Date('2026-08-16T09:00:00'))
  })

  it('creates the booking with recurring:true when the slot is inside the nanny’s weekly hours', async () => {
    // THE regression this whole feature exists for: before the checkbox, no code path in
    // src/ could ever produce recurring:true, so every downstream recurring feature was dead.
    const user = userEvent.setup()
    await openBookingModal(user, MONDAY)

    await user.selectOptions(screen.getByLabelText('Nanny'), 'n1')
    await user.click(recurringBox())
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    expect(createBooking).toHaveBeenCalledTimes(1)
    expect(createBooking.mock.calls[0][0]).toMatchObject({
      nannyId: 'n1',
      date: MONDAY,
      status: 'confirmed',
      recurring: true,
    })
  })

  it('does NOT set recurring when the day falls outside the nanny’s weekly availability', async () => {
    // Tuesday: the nanny opened Monday only. Silently creating a weekly Tuesday claim would
    // commit her to hours she never agreed to.
    const user = userEvent.setup()
    await openBookingModal(user, TUESDAY)

    await user.selectOptions(screen.getByLabelText('Nanny'), 'n1')
    await user.click(recurringBox())

    // The family is told, in place, what will happen instead — not silently ignored.
    expect(screen.getByText(/outside that nanny.s weekly hours/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    expect(createBooking.mock.calls[0][0]).toMatchObject({
      date: TUESDAY,
      recurring: false,
    })
    // And it must not have quietly auto-confirmed either — out-of-hours goes to the job board.
    expect(createBooking.mock.calls[0][0]).toMatchObject({ status: 'open' })
  })

  it('does NOT set recurring when no nanny was chosen', async () => {
    // An unmatched booking has nobody to recur WITH.
    const user = userEvent.setup()
    await openBookingModal(user, MONDAY)

    await user.click(recurringBox())
    expect(screen.getByText(/pick a specific nanny/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /confirm booking/i }))
    expect(createBooking.mock.calls[0][0]).toMatchObject({ recurring: false })
  })

  it('leaves recurring false when the box is never ticked', async () => {
    const user = userEvent.setup()
    await openBookingModal(user, MONDAY)

    await user.selectOptions(screen.getByLabelText('Nanny'), 'n1')
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    expect(createBooking.mock.calls[0][0]).toMatchObject({ recurring: false })
  })
})

// The most-used action in the product failed silently. confirm() was try/finally with NO catch
// and no error state anywhere in the component: on rejection the resets never ran, the spinner
// just stopped, and the modal sat there with the notes still in it — indistinguishable from
// "nothing happened". So the parent clicks Confirm again.
//
// This became reachable the moment the past-date guard landed: createBooking now genuinely
// throws, and firestore.rules can deny the write too.
describe('FamilyCalendarPage — a booking that fails says so', () => {
  it('shows an error instead of closing the modal when the booking is rejected', async () => {
    createBooking.mockRejectedValueOnce(new Error('Cannot book 2020-01-01: that date is in the past.'))
    const user = userEvent.setup()
    await openBookingModal(user, MONDAY)
    await user.selectOptions(screen.getByLabelText('Nanny'), 'n1')
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('keeps the modal open so the family does not lose what they typed', async () => {
    createBooking.mockRejectedValueOnce(new Error('nope'))
    const user = userEvent.setup()
    await openBookingModal(user, MONDAY)
    await user.selectOptions(screen.getByLabelText('Nanny'), 'n1')
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    await screen.findByRole('alert')
    // Still on the booking form, not silently dismissed.
    expect(screen.getByRole('button', { name: /confirm booking/i })).toBeInTheDocument()
  })

  it('lets them try again — the button is not left spinning', async () => {
    createBooking.mockRejectedValueOnce(new Error('nope'))
    const user = userEvent.setup()
    await openBookingModal(user, MONDAY)
    await user.selectOptions(screen.getByLabelText('Nanny'), 'n1')
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    await screen.findByRole('alert')
    expect(screen.getByRole('button', { name: /confirm booking/i })).not.toBeDisabled()
  })

  it('clears a previous error when the next attempt succeeds', async () => {
    createBooking.mockRejectedValueOnce(new Error('nope'))
    const user = userEvent.setup()
    await openBookingModal(user, MONDAY)
    await user.selectOptions(screen.getByLabelText('Nanny'), 'n1')
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))
    await screen.findByRole('alert')

    await user.click(screen.getByRole('button', { name: /confirm booking/i }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})

// F3: confirming a booking used to close the modal and go silent. Now that pending/accept-decline
// is gone, the two real outcomes are: auto-confirmed with the chosen nanny, or posted to the job
// board. The toast must name which one happened.
describe('FamilyCalendarPage — the confirmation toast (F3)', () => {
  beforeEach(() => {
    createBooking.mockClear()
  })

  it('says "all set" when the booking auto-confirms inside the nanny’s hours', async () => {
    const user = userEvent.setup()
    await openBookingModal(user, MONDAY) // inside Priya's Monday hours, ≥25h out → confirmed
    await user.selectOptions(screen.getByLabelText('Nanny'), 'n1')
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    // Names the nanny and the confirmed outcome, and it's announced via the status region.
    const toast = await screen.findByText(/booked with priya .* all set/i)
    expect(toast.closest('[role="status"]')).toBeTruthy()
  })

  it('says it was POSTED to the board when the slot is outside the nanny’s hours', async () => {
    const user = userEvent.setup()
    await openBookingModal(user, TUESDAY) // Priya opened Monday only → out-of-hours → open/board
    await user.selectOptions(screen.getByLabelText('Nanny'), 'n1')
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    // Out-of-hours must NOT read as confirmed — it goes to the job board, not to Priya directly.
    expect(await screen.findByText(/posted to our nannies/i)).toBeInTheDocument()
    expect(screen.queryByText(/all set/i)).toBeNull()
  })
})

// Book-by-nanny mode: arriving from a sitter's profile (/family/calendar?nanny=n1) locks the
// calendar to that sitter and makes her availability a HARD constraint. Picking a time OUTSIDE her
// hours is BLOCKED ("sitter unavailable — look for another sitter"), not downgraded to a board
// request the way the normal (soft) flow does. This is the booking logic the task adds, so it is
// pinned test-first.
describe('FamilyCalendarPage — book-by-nanny mode (hard availability constraint)', () => {
  const BY_NANNY = ['/family/calendar?nanny=n1']

  beforeEach(() => {
    createBooking.mockClear()
    vi.setSystemTime(new Date('2026-08-16T09:00:00'))
  })

  it('BLOCKS a time outside the sitter’s hours — no booking is created', async () => {
    const user = userEvent.setup()
    // Priya opened Monday only; TUESDAY is outside her hours.
    await openBookingModal(user, TUESDAY, BY_NANNY)
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    expect(createBooking).not.toHaveBeenCalled()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/isn.t available|other sitters/i)
  })

  it('ALLOWS a time inside the sitter’s hours — books confirmed with her', async () => {
    const user = userEvent.setup()
    await openBookingModal(user, MONDAY, BY_NANNY) // inside Priya's Mon 15:00–20:00, ≥25h out
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    await waitFor(() => expect(createBooking).toHaveBeenCalled())
    const input = createBooking.mock.calls[0][0]
    expect(input.nannyId).toBe('n1')
    expect(input.status).toBe('confirmed')
  })

  it('locks the sitter — the “no preference / any sitter” option is gone', async () => {
    const user = userEvent.setup()
    await openBookingModal(user, MONDAY, BY_NANNY)
    expect(screen.queryByRole('option', { name: /no preference|any sitter/i })).not.toBeInTheDocument()
  })
})

// Regression: the NORMAL (soft) flow must be untouched by the by-nanny block above — out-of-hours
// with no ?nanny= still creates the booking and routes it to the board (mirror of the toast test).
describe('FamilyCalendarPage — soft mode is unchanged (no ?nanny=)', () => {
  beforeEach(() => {
    createBooking.mockClear()
    vi.setSystemTime(new Date('2026-08-16T09:00:00'))
  })

  it('still books an out-of-hours slot (routes to the board), not blocked', async () => {
    const user = userEvent.setup()
    await openBookingModal(user, TUESDAY) // no ?nanny= → soft flow
    await user.selectOptions(screen.getByLabelText('Nanny'), 'n1')
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    await waitFor(() => expect(createBooking).toHaveBeenCalled())
  })
})

// BK-1/BK-2: the calendar now defaults to a Google-Calendar-style WEEK view, and a drag down a
// day column opens the booking modal pre-filled with the dragged times. The business logic
// (createBooking + routing) is unchanged; these specs pin the new presentation wiring.
describe('FamilyCalendarPage — week view (BK-1/BK-2)', () => {
  beforeEach(() => {
    createBooking.mockClear()
    vi.setSystemTime(new Date('2026-08-16T09:00:00'))
  })

  function renderPage() {
    render(
      <MemoryRouter>
        <ToastProvider>
          <FamilyCalendarPage />
        </ToastProvider>
      </MemoryRouter>,
    )
  }

  it('defaults to the week view (the week grid, not the month grid)', () => {
    renderPage()
    // The week grid's legend carries a "Tip: drag down a day…" the month grid never renders.
    expect(screen.getByText(/tip: drag down a day/i)).toBeInTheDocument()
  })

  it('a drag on a day column opens the booking modal pre-filled with the dragged times', async () => {
    renderPage()

    // Find a future day column and drag 15:00→17:00 within it. Pick any slot cell whose date is
    // comfortably in the future (the shown week always contains today..+6; use the last column).
    const slots = Array.from(document.querySelectorAll('[data-slot-date]')) as HTMLElement[]
    const futureDate = slots[slots.length - 1].getAttribute('data-slot-date')!
    const start = document.querySelector(`[data-slot-date="${futureDate}"][data-slot-min="900"]`)!
    const end = document.querySelector(`[data-slot-date="${futureDate}"][data-slot-min="1020"]`)!

    fireEvent.pointerDown(start)
    fireEvent.pointerEnter(end)
    fireEvent.pointerUp(end)

    // Modal opens with the dragged times in the Start/End inputs.
    const startInput = (await screen.findByLabelText('Start')) as HTMLInputElement
    const endInput = screen.getByLabelText('End') as HTMLInputElement
    expect(startInput.value).toBe('3:00pm')
    expect(endInput.value).toBe('5:00pm')
  })

  it('the time fields are Google-style 15-minute pickers, not native time inputs', async () => {
    const user = userEvent.setup()
    renderPage()
    const btn = document.querySelector('[data-new-booking]') as HTMLElement
    await user.click(btn)
    const startInput = await screen.findByRole('combobox', { name: 'Start' })
    expect(startInput).toHaveAttribute('type', 'text')
    await user.click(startInput)
    expect(screen.getByRole('option', { name: '12:15am' })).toBeInTheDocument()
  })

  it('moving the start moves the end so the booking keeps its length', async () => {
    const user = userEvent.setup()
    renderPage()
    const btn = document.querySelector('[data-new-booking]') as HTMLElement
    await user.click(btn)
    const startInput = await screen.findByRole('combobox', { name: 'Start' })
    const endInput = screen.getByRole('combobox', { name: 'End' })
    const before = (endInput as HTMLInputElement).value
    await user.clear(startInput)
    await user.type(startInput, '1pm{Enter}')
    expect(startInput).toHaveValue('1:00pm')
    // default window is 3:00pm–8:00pm (5 hrs) → end follows to 6:00pm
    expect(before).toBe('8:00pm')
    expect(endInput).toHaveValue('6:00pm')
  })

  it('toggling to Month shows the month grid', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: /^month$/i }))
    // Month header "August 2026" pattern appears only in the month view.
    expect(screen.getByText(/^[A-Z][a-z]+ \d{4}$/)).toBeInTheDocument()
    expect(screen.queryByText(/tip: drag down a day/i)).toBeNull()
  })
})
