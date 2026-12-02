import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NannyOwnProfilePage } from './NannyProfilePage'

// ---------------------------------------------------------------------------
// Silent-failure class on the nanny's own profile.
//
// onPhoto/onVideo had NO try/catch at all: uploadProfilePhoto rejecting (file too
// large, storage rules refusal, offline) threw into the void. The avatar never
// changed and the page said nothing, so the nanny re-picked the same oversized
// file over and over. The WIZARD versions of these exact functions already
// handled this correctly — only the post-onboarding editor did not.
//
// onSave was try/finally with no catch: a failed write showed neither "Saved"
// nor an error, i.e. a click that produced literally no feedback of any kind.
//
// The page already DECLARED an `error` state — it was only ever set by the rate
// validator, never by any async path. These tests wire it.
// ---------------------------------------------------------------------------

// vi.hoisted so the spies exist before the hoisted vi.mock factories run.
// `nannyProfile` is hoisted as ONE stable object and returned by reference every call. The real
// useNannyProfile backs `profile` with useState (set by onSnapshot), so its identity is stable
// across renders; a fresh object each call made NannyProfilePage's useEffect(…, [nanny]) re-run
// forever (setAvailability(new []) → re-render → new nanny → …), hanging the full `vitest run`.
const { save, uploadProfilePhoto, uploadIntroVideo, nannyProfile, setSmsOptIn, authProfile } = vi.hoisted(() => ({
  setSmsOptIn: vi.fn(async () => {}),
  // The live users/{uid} doc (AuthContext). Sitters' phone lives HERE (set at signup).
  authProfile: { fullName: 'Priya Raman', email: 'p@example.com', phone: '805-555-0199' } as {
    fullName: string
    email: string
    phone: string
    smsOptIn?: boolean
  },
  save: vi.fn(async () => {}),
  uploadProfilePhoto: vi.fn(async () => 'https://cdn/photo.jpg'),
  uploadIntroVideo: vi.fn(async () => 'https://cdn/video.mp4'),
  nannyProfile: { photoURL: null, bio: 'A bio long enough to count.', selfBadges: [], availability: [], verifiedBadges: [] },
}))

vi.mock('../../lib/storage', () => ({ uploadProfilePhoto, uploadIntroVideo }))

vi.mock('../../hooks/useProfile', () => ({
  useNannyProfile: () => ({
    profile: nannyProfile,
    loading: false,
    save,
  }),
  setSmsOptIn,
}))

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'n1' }, profile: authProfile }),
}))

const photoFile = new File(['x'], 'me.jpg', { type: 'image/jpeg' })
const videoFile = new File(['x'], 'intro.mp4', { type: 'video/mp4' })

function fileInputFor(labelText: RegExp) {
  const label = screen.getByText(labelText).closest('label')!
  return label.querySelector('input[type="file"]') as HTMLInputElement
}

beforeEach(() => {
  save.mockClear().mockResolvedValue(undefined)
  uploadProfilePhoto.mockClear().mockResolvedValue('https://cdn/photo.jpg')
  uploadIntroVideo.mockClear().mockResolvedValue('https://cdn/video.mp4')
  setSmsOptIn.mockClear().mockResolvedValue(undefined)
  delete authProfile.smsOptIn
})

describe('NannyProfilePage — a failed upload must say so', () => {
  it('shows an error when the PHOTO upload rejects', async () => {
    uploadProfilePhoto.mockRejectedValueOnce(new Error('Image must be under 5MB.'))
    render(<NannyOwnProfilePage />)

    await userEvent.upload(fileInputFor(/change photo/i), photoFile)

    // The message the storage layer produced is the useful one — "under 5MB" tells her
    // what to do next, where a generic "upload failed" does not.
    expect(await screen.findByRole('alert')).toHaveTextContent(/under 5MB/i)
  })

  it('shows an error when the VIDEO upload rejects', async () => {
    uploadIntroVideo.mockRejectedValueOnce(new Error('Video must be under 1 minute.'))
    render(<NannyOwnProfilePage />)

    // Match the upload control specifically ("Add/Replace intro video"): the completeness
    // indicator also renders a plain "Intro video" item, so a bare /intro video/ is ambiguous.
    await userEvent.upload(fileInputFor(/(add|replace) intro video/i), videoFile)

    expect(await screen.findByRole('alert')).toHaveTextContent(/under 1 minute/i)
  })

  it('shows an error when the upload succeeds but PERSISTING the url fails', async () => {
    // Worse than a failed upload: the avatar visibly updates from the local url while
    // the profile families actually see keeps the old photo.
    save.mockRejectedValueOnce(new Error('permission-denied'))
    render(<NannyOwnProfilePage />)

    await userEvent.upload(fileInputFor(/change photo/i), photoFile)

    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})

describe('NannyProfilePage — a failed save must not read as a no-op', () => {
  it('shows an error instead of silence when the save rejects', async () => {
    save.mockRejectedValueOnce(new Error('permission-denied'))
    render(<NannyOwnProfilePage />)

    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn’t|could not|try again/i)
  })

  it('does NOT claim "Saved" when the save rejected', async () => {
    // The specific lie being prevented: try/finally with no catch left the page in a
    // state where neither signal appeared, and the nanny assumed the newer one won.
    save.mockRejectedValueOnce(new Error('permission-denied'))
    render(<NannyOwnProfilePage />)

    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await screen.findByRole('alert')

    expect(screen.queryByText(/^Saved$/)).not.toBeInTheDocument()
  })

  it('shows "Saved" and no error on the happy path', async () => {
    render(<NannyOwnProfilePage />)

    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))

    expect(await screen.findByText(/^Saved$/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('clears a previous error once a later save succeeds', async () => {
    save.mockRejectedValueOnce(new Error('offline'))
    render(<NannyOwnProfilePage />)

    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await screen.findByRole('alert')

    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})

// TCPA: a sitter's booking texts need explicit opt-in. Sitters give their phone at signup and
// had nowhere to see it afterwards, so the profile gets a small Contact section: the number the
// texts would go to, and the consent checkbox.
describe('NannyProfilePage — SMS opt-in', () => {
  const box = () => screen.getByRole('checkbox', { name: /text me booking confirmations/i })

  it('shows the phone texts would go to, and the box unchecked by default', () => {
    render(<NannyOwnProfilePage />)
    expect(screen.getByText('805-555-0199')).toBeInTheDocument()
    expect(box()).not.toBeChecked()
    expect(screen.getByText(/msg & data rates may apply\. reply stop to opt out\./i)).toBeInTheDocument()
  })

  it('reflects a saved opt-in', () => {
    authProfile.smsOptIn = true
    render(<NannyOwnProfilePage />)
    expect(box()).toBeChecked()
  })

  it('saves the toggled value to the consent record', async () => {
    render(<NannyOwnProfilePage />)
    await userEvent.click(box())
    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(setSmsOptIn).toHaveBeenCalledWith('n1', true))
  })

  it('does not rewrite the consent record when the choice did not change', async () => {
    authProfile.smsOptIn = true
    render(<NannyOwnProfilePage />)
    await userEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await screen.findByText(/^Saved$/)
    expect(setSmsOptIn).not.toHaveBeenCalled()
  })
})

// David (2026-12-02): My Profile still blocked "Save changes" while a photo/video uploaded.
describe('NannyProfilePage — uploads never block Save changes', () => {
  function hold(mock: typeof uploadProfilePhoto) {
    let finish: (url: string) => void = () => {}
    mock.mockImplementationOnce(
      ((_uid: string, _file: File, onProgress?: (pct: number) => void) =>
        new Promise<string>((resolve) => {
          onProgress?.(25)
          finish = resolve
        })) as never,
    )
    return (url: string) => finish(url)
  }

  it('keeps Save changes usable and shows progress while the PHOTO uploads', async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:p'), revokeObjectURL: vi.fn() })
    const finish = hold(uploadProfilePhoto)
    render(<NannyOwnProfilePage />)
    await userEvent.upload(fileInputFor(/change photo/i), photoFile)

    expect(await screen.findByText(/uploading… 25%/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled()

    finish('https://cdn/new.jpg')
    await waitFor(() => expect(save).toHaveBeenCalledWith({ photoURL: 'https://cdn/new.jpg' }))
  })

  it('keeps Save changes usable and shows progress while the VIDEO uploads', async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:v'), revokeObjectURL: vi.fn() })
    const finish = hold(uploadIntroVideo)
    render(<NannyOwnProfilePage />)
    await userEvent.upload(fileInputFor(/(add|replace) intro video/i), videoFile)

    expect(await screen.findByText(/uploading… 25%/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled()

    finish('https://cdn/new.mp4')
    await waitFor(() => expect(save).toHaveBeenCalledWith({ introVideoURL: 'https://cdn/new.mp4' }))
  })
})
