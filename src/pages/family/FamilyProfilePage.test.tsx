import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FamilyProfilePage } from './FamilyProfilePage'

// ---------------------------------------------------------------------------
// Same silent-failure class as the nanny profile. onPhoto had no try/catch, so
// a rejected upload (oversized file, storage rules) left the avatar unchanged
// with no message; onSave was try/finally with no catch, so a failed write
// showed neither "Saved" nor an error.
//
// The page already declared an `error` state that only the rate validator ever
// set. These tests wire it to the async paths.
// ---------------------------------------------------------------------------

// vi.hoisted so the spies exist before the hoisted vi.mock factories run.
// `profile` is hoisted as ONE stable object and returned by reference on every call. The real
// useFamilyProfile backs `profile` with useState (set by onSnapshot), so its identity is stable
// across renders. A factory that returned a fresh `{ children: [] }` each call instead made
// FamilyProfilePage's `useEffect(…, [family])` re-run every render (setChildren(new []) →
// re-render → new family → …), an infinite render loop that hung the whole `vitest run`.
const { save, uploadProfilePhoto, familyProfile, setSmsOptIn, authProfile } = vi.hoisted(() => ({
  save: vi.fn(async () => {}),
  uploadProfilePhoto: vi.fn(async () => 'https://cdn/photo.jpg'),
  familyProfile: { photoURL: null, children: [] },
  setSmsOptIn: vi.fn(async () => {}),
  // The live users/{uid} doc (AuthContext). Mutable so a test can simulate a saved opt-in.
  authProfile: { fullName: 'The Ortegas', email: 'o@example.com' } as {
    fullName: string
    email: string
    smsOptIn?: boolean
  },
}))

vi.mock('../../lib/storage', () => ({ uploadProfilePhoto }))

vi.mock('../../hooks/useProfile', () => ({
  useFamilyProfile: () => ({
    profile: familyProfile,
    loading: false,
    save,
  }),
  setSmsOptIn,
}))

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'f1' }, profile: authProfile }),
}))

const photoFile = new File(['x'], 'family.jpg', { type: 'image/jpeg' })

function photoInput() {
  const label = screen.getByText(/change photo/i).closest('label')!
  return label.querySelector('input[type="file"]') as HTMLInputElement
}

beforeEach(() => {
  save.mockClear().mockResolvedValue(undefined)
  uploadProfilePhoto.mockClear().mockResolvedValue('https://cdn/photo.jpg')
  setSmsOptIn.mockClear().mockResolvedValue(undefined)
  delete authProfile.smsOptIn
})

describe('FamilyProfilePage — a failed upload must say so', () => {
  it('shows an error when the photo upload rejects', async () => {
    uploadProfilePhoto.mockRejectedValueOnce(new Error('Image must be under 5MB.'))
    render(<FamilyProfilePage />)

    await userEvent.upload(photoInput(), photoFile)

    expect(await screen.findByRole('alert')).toHaveTextContent(/under 5MB/i)
  })

  it('shows an error when the upload succeeds but persisting the url fails', async () => {
    save.mockRejectedValueOnce(new Error('permission-denied'))
    render(<FamilyProfilePage />)

    await userEvent.upload(photoInput(), photoFile)

    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})

describe('FamilyProfilePage — a failed save must not read as a no-op', () => {
  it('shows an error instead of silence when the save rejects', async () => {
    save.mockRejectedValueOnce(new Error('permission-denied'))
    render(<FamilyProfilePage />)

    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn’t|could not|try again/i)
  })

  it('does NOT claim "Saved" when the save rejected', async () => {
    save.mockRejectedValueOnce(new Error('permission-denied'))
    render(<FamilyProfilePage />)

    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await screen.findByRole('alert')

    expect(screen.queryByText(/^Saved$/)).not.toBeInTheDocument()
  })

  it('shows "Saved" and no error on the happy path', async () => {
    render(<FamilyProfilePage />)

    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))

    expect(await screen.findByText(/^Saved$/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('clears a previous error once a later save succeeds', async () => {
    save.mockRejectedValueOnce(new Error('offline'))
    render(<FamilyProfilePage />)

    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await screen.findByRole('alert')

    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})

// TCPA: booking texts need explicit opt-in. The box must start UNCHECKED, mirror what is saved,
// and saving must write the consent record (users/{uid}) only when the choice changed — re-saving
// an unchanged "yes" must not re-stamp when consent was given.
describe('FamilyProfilePage — SMS opt-in', () => {
  const box = () => screen.getByRole('checkbox', { name: /text me booking confirmations/i })

  it('renders unchecked by default, with the rates/STOP disclosure', () => {
    render(<FamilyProfilePage />)
    expect(box()).not.toBeChecked()
    expect(screen.getByText(/msg & data rates may apply\. reply stop to opt out\./i)).toBeInTheDocument()
  })

  it('reflects a saved opt-in', () => {
    authProfile.smsOptIn = true
    render(<FamilyProfilePage />)
    expect(box()).toBeChecked()
  })

  it('saves the toggled value to the consent record', async () => {
    render(<FamilyProfilePage />)
    await userEvent.click(box())
    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(setSmsOptIn).toHaveBeenCalledWith('f1', true))
  })

  it('saves an opt-OUT when a saved yes is unticked', async () => {
    authProfile.smsOptIn = true
    render(<FamilyProfilePage />)
    await userEvent.click(box())
    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(setSmsOptIn).toHaveBeenCalledWith('f1', false))
  })

  it('does not rewrite the consent record when the choice did not change', async () => {
    authProfile.smsOptIn = true
    render(<FamilyProfilePage />)
    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await screen.findByText(/^Saved$/)
    expect(setSmsOptIn).not.toHaveBeenCalled()
  })
})

// David (2026-12-02): My Profile still blocked "Save changes" while a photo uploaded.
describe('FamilyProfilePage — the photo upload never blocks Save changes', () => {
  it('keeps Save changes usable and shows progress while the photo uploads', async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:p'), revokeObjectURL: vi.fn() })
    let finish: (url: string) => void = () => {}
    uploadProfilePhoto.mockImplementationOnce(
      ((_uid: string, _file: File, onProgress?: (pct: number) => void) =>
        new Promise<string>((resolve) => {
          onProgress?.(25)
          finish = resolve
        })) as never,
    )
    render(<FamilyProfilePage />)
    await userEvent.upload(photoInput(), photoFile)

    expect(await screen.findByText(/uploading… 25%/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled()

    finish('https://cdn/new.jpg')
    await waitFor(() => expect(save).toHaveBeenCalledWith({ photoURL: 'https://cdn/new.jpg' }))
  })
})
