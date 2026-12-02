// One upload helper for every photo/video spot (sitter + family setup, sitter + family My
// Profile). It must never block the page's own buttons: uploads report progress, preview
// instantly, save themselves when they land, and warn before the tab is closed mid-upload.
import { describe, it, expect, vi } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useBackgroundUpload } from './useBackgroundUpload'

function deferred<T>() {
  let resolve: (v: T) => void = () => {}
  let reject: (e: unknown) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const file = () => new File([new Uint8Array(4)], 'me.jpg', { type: 'image/jpeg' })

describe('useBackgroundUpload', () => {
  it('previews, reports progress, then saves the URL when the upload lands', async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
    const d = deferred<string>()
    const upload = vi.fn((_f: File, onProgress: (p: number) => void) => {
      onProgress(30)
      return d.promise
    })
    const onDone = vi.fn(async () => {})
    const { result } = renderHook(() => useBackgroundUpload(upload, onDone))

    act(() => void result.current.start(file()))
    expect(result.current.preview).toBe('blob:x')
    await waitFor(() => expect(result.current.pct).toBe(30))
    expect(result.current.uploading).toBe(true)

    await act(async () => d.resolve('https://cdn/x.jpg'))
    expect(onDone).toHaveBeenCalledWith('https://cdn/x.jpg')
    expect(result.current.uploading).toBe(false)
    expect(result.current.preview).toBeNull()
    expect(result.current.error).toBeNull()
  })

  it('reports a readable error instead of storage/unknown', async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
    const upload = vi.fn(async () => {
      throw Object.assign(new Error('Firebase Storage: unknown (storage/unknown)'), {
        code: 'storage/unknown',
        status: 412,
        customData: { serverResponse: 'Permission denied for Firestore access' },
      })
    })
    const { result } = renderHook(() => useBackgroundUpload(upload, vi.fn()))
    await act(async () => result.current.start(file()))
    expect(result.current.error).toMatch(/412/)
    expect(result.current.error).toMatch(/Permission denied for Firestore access/)
    expect(result.current.uploading).toBe(false)
  })

  it('warns before closing the tab only while uploading', async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
    const d = deferred<string>()
    const { result } = renderHook(() => useBackgroundUpload(() => d.promise, vi.fn()))
    act(() => void result.current.start(file()))

    const during = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(during)
    expect(during.defaultPrevented).toBe(true)

    await act(async () => d.resolve('u'))
    const after = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
  })
})
