// "Firebase Storage: An unknown error occurred, please check the error payload for server
// response. (storage/unknown)" told David nothing (2026-12-02). Upload errors now say what
// happened and carry the server's own status + message so the next report is diagnosable.
import { describe, it, expect } from 'vitest'
import { describeUploadError } from './uploadErrors'

function storageErr(code: string, status?: number, serverResponse?: string) {
  return Object.assign(new Error(`Firebase Storage: x (${code})`), {
    code,
    status,
    customData: { serverResponse },
  })
}

describe('describeUploadError', () => {
  it('turns storage/unknown into a plain message with the server status and reason', () => {
    const msg = describeUploadError(
      storageErr('storage/unknown', 404, '{"error":{"code":404,"message":"Not Found."}}'),
    )
    expect(msg).toMatch(/upload didn’t go through/i)
    expect(msg).toContain('404')
    expect(msg).toContain('Not Found.')
  })

  it('explains a permission refusal', () => {
    expect(describeUploadError(storageErr('storage/unauthorized', 403))).toMatch(/permission/i)
  })

  it('explains a sign-in problem', () => {
    expect(describeUploadError(storageErr('storage/unauthenticated', 401))).toMatch(/sign in/i)
  })

  it('explains a timeout', () => {
    expect(describeUploadError(storageErr('storage/retry-limit-exceeded'))).toMatch(/timed out/i)
  })

  it('keeps our own validation messages as they are', () => {
    expect(describeUploadError(new Error('Image must be under 8 MB.'))).toBe('Image must be under 8 MB.')
  })

  it('never returns an empty string', () => {
    expect(describeUploadError(undefined)).toMatch(/try again/i)
  })
})
