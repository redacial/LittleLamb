// Storage upload helpers. All Firebase calls live outside components (CLAUDE.md architecture).
import { ref, uploadBytes, uploadBytesResumable, getDownloadURL } from 'firebase/storage'
import { storage } from './firebase'
import { shrinkImage } from './imageResize'

const MAX_PHOTO_MB = 8
const MAX_VIDEO_MB = 60

function ext(file: File): string {
  const m = file.name.match(/\.([a-z0-9]+)$/i)
  return m ? m[1].toLowerCase() : 'bin'
}

/**
 * Upload a profile photo. It's shrunk to ~1200px JPEG in the browser first (a phone photo is often
 * 3–8 MB; the avatar needs a few hundred KB), and `onProgress` reports 0–100 while it uploads.
 * A stalled upload gives up after storage.maxUploadRetryTime (set in ./firebase) with a clear
 * message instead of spinning for the SDK's 10-minute default.
 */
export async function uploadProfilePhoto(
  uid: string,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file.')
  const small = await shrinkImage(file)
  if (small.size > MAX_PHOTO_MB * 1024 * 1024) throw new Error(`Image must be under ${MAX_PHOTO_MB} MB.`)
  const r = ref(storage, `profile-photos/${uid}/photo.${ext(small)}`)
  try {
    await new Promise<void>((resolve, reject) => {
      const task = uploadBytesResumable(r, small, { contentType: small.type })
      task.on(
        'state_changed',
        (snap) => onProgress?.(snap.totalBytes ? Math.round((snap.bytesTransferred / snap.totalBytes) * 100) : 0),
        reject,
        () => resolve(),
      )
    })
  } catch (err) {
    const code = (err as { code?: string })?.code
    if (code === 'storage/retry-limit-exceeded') {
      throw new Error('The upload timed out — check your connection and try again.')
    }
    throw err
  }
  return getDownloadURL(r)
}

export async function uploadIntroVideo(uid: string, file: File): Promise<string> {
  if (!file.type.startsWith('video/')) throw new Error('Please choose a video file.')
  if (file.size > MAX_VIDEO_MB * 1024 * 1024)
    throw new Error(`Video must be under ${MAX_VIDEO_MB} MB (about one minute).`)
  const r = ref(storage, `intro-videos/${uid}/intro.${ext(file)}`)
  await uploadBytes(r, file, { contentType: file.type })
  return getDownloadURL(r)
}
