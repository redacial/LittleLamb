import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ApplicationPage } from './ApplicationPage'

// WHAT THIS PINS (2026-11-28, David): /apply is ACCOUNT CREATION ONLY. Everything the setup
// wizard asks — children, notes, and phone for families; experience and a personal statement
// for sitters — must not also be asked here. Asking twice is redundant, and the wizard's
// version (structured children with birthdays, the experience band, the bio) is the one that
// actually drives the product, so the /apply copy was the stale duplicate.
//
// Sitters keep Phone: their wizard never asks for one, so it isn't a duplicate.

const createAccount = vi.fn()
const signInWithGoogle = vi.fn()

vi.mock('../../lib/auth', () => ({
  createAccount: (...args: unknown[]) => createAccount(...args),
  signInWithGoogle: (...args: unknown[]) => signInWithGoogle(...args),
}))

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: null, profile: null }),
}))

beforeEach(() => {
  createAccount.mockReset()
  createAccount.mockResolvedValue(undefined)
  signInWithGoogle.mockReset()
  signInWithGoogle.mockResolvedValue(undefined)
  sessionStorage.clear()
})

function renderPage() {
  return render(
    <MemoryRouter>
      <ApplicationPage />
    </MemoryRouter>,
  )
}

/** Fills the account fields every role has, and ticks the required Terms acknowledgment —
 *  signup cannot proceed without it (D77). */
async function fillSharedFields(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/full name/i), 'Dana Whitfield')
  await user.type(screen.getByLabelText(/^email/i), 'dana@example.com')
  await user.type(screen.getByLabelText(/password/i), 'lambs1234')
  await user.click(screen.getByRole('checkbox', { name: /responsible for choosing/i }))
}

/** The single argument object handed to createAccount by the most recent submit. */
function submittedPayload(): Record<string, unknown> {
  expect(createAccount).toHaveBeenCalled()
  return createAccount.mock.calls[createAccount.mock.calls.length - 1][0] as Record<string, unknown>
}

async function chooseNanny(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('radio', { name: /i'm a nanny/i }))
}

describe('ApplicationPage — the family form asks nothing the family wizard asks', () => {
  it('has no children, notes, or phone fields', () => {
    renderPage()
    expect(screen.queryByLabelText(/number of children/i)).toBeNull()
    expect(screen.queryByLabelText(/special needs or notes/i)).toBeNull()
    expect(screen.queryByLabelText(/phone/i)).toBeNull()
  })

  it('creates the account with no application answers attached', async () => {
    const user = userEvent.setup()
    renderPage()
    await fillSharedFields(user)
    await user.click(screen.getByRole('button', { name: /create account/i }))

    await waitFor(() => expect(createAccount).toHaveBeenCalled())
    const payload = submittedPayload()
    expect(payload.role).toBe('family')
    expect(payload.children).toBeUndefined()
    expect(payload.notes).toBeUndefined()
    expect(payload.yearsExperience).toBeUndefined()
    expect(payload.personalStatement).toBeUndefined()
  })
})

describe('ApplicationPage — the sitter form asks nothing the sitter wizard asks', () => {
  it('has no experience or personal-statement fields', async () => {
    const user = userEvent.setup()
    renderPage()
    await chooseNanny(user)
    expect(screen.queryByLabelText(/years of childcare experience/i)).toBeNull()
    expect(screen.queryByLabelText(/personal statement/i)).toBeNull()
  })

  it('still collects phone, which the sitter wizard never asks for', async () => {
    const user = userEvent.setup()
    renderPage()
    await chooseNanny(user)
    await fillSharedFields(user)
    await user.type(screen.getByLabelText(/phone/i), '805-555-0142')
    await user.click(screen.getByRole('button', { name: /create sitter account/i }))

    await waitFor(() => expect(createAccount).toHaveBeenCalled())
    const payload = submittedPayload()
    expect(payload.role).toBe('nanny')
    expect(payload.phone).toBe('805-555-0142')
    expect(payload.yearsExperience).toBeUndefined()
    expect(payload.personalStatement).toBeUndefined()
  })
})

// The affirmative Terms acknowledgment (D77 / business plan). Little Lamb is a job-LISTING
// service, so a family must actively accept that THEY choose, vet, and hire sitters before an
// account can be created — a passive "by signing up you agree" line is not an acknowledgment.
// Neither signup path may fire while the box is unticked.
describe('ApplicationPage — Terms must be actively accepted', () => {
  it('blocks email/password signup until the Terms box is ticked', async () => {
    const user = userEvent.setup()
    renderPage()

    // Everything valid EXCEPT the acknowledgment.
    await user.type(screen.getByLabelText(/full name/i), 'Dana Whitfield')
    await user.type(screen.getByLabelText(/^email/i), 'dana@example.com')
    await user.type(screen.getByLabelText(/password/i), 'lambs1234')

    await user.click(screen.getByRole('button', { name: /create account/i }))

    // No account is created, and the reason is surfaced.
    expect(createAccount).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/terms/i)
  })

  it('blocks Google signup until the Terms box is ticked', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: /continue with google/i }))

    expect(signInWithGoogle).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/terms/i)
  })
})
