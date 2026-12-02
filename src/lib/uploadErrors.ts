// Turn a Firebase Storage upload error into something a person can act on — and keep the server's
// own status + reason in it, so a report like "storage/unknown" is diagnosable (2026-12-02).

interface StorageLikeError {
  code?: string
  status?: number
  message?: string
  customData?: { serverResponse?: string | null }
  serverResponse?: string | null
}

/** Pull the server's human message out of its JSON error body, if there is one. */
function serverReason(raw: string | null | undefined): string {
  if (!raw) return ''
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } }
    if (parsed?.error?.message) return parsed.error.message
  } catch {
    /* not JSON — use as-is */
  }
  return raw.trim().slice(0, 200)
}

export function describeUploadError(err: unknown): string {
  const e = (err ?? {}) as StorageLikeError
  const code = typeof e.code === 'string' ? e.code : ''
  if (!code.startsWith('storage/')) {
    return e.message?.trim() || 'The upload didn’t go through. Please try again.'
  }
  switch (code) {
    case 'storage/unauthorized':
      return 'You don’t have permission to upload this file. Try signing out and back in.'
    case 'storage/unauthenticated':
      return 'Your session expired. Please sign in again, then retry the upload.'
    case 'storage/retry-limit-exceeded':
      return 'The upload timed out — check your connection and try again.'
    case 'storage/canceled':
      return 'The upload was cancelled.'
    case 'storage/quota-exceeded':
      return 'Uploads are temporarily unavailable. Please try again later.'
    default: {
      const reason = serverReason(e.customData?.serverResponse ?? e.serverResponse)
      const status = typeof e.status === 'number' && e.status > 0 ? ` (server said ${e.status}${reason ? `: ${reason}` : ''})` : reason ? ` (${reason})` : ''
      return `The upload didn’t go through${status}. Please try again, and tell Little Lamb if it keeps happening.`
    }
  }
}
