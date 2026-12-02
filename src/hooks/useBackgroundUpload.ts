// One upload helper for every photo/video spot (D88). The upload runs in the background: the page's
// own buttons (Continue, Skip, Save changes) never wait on it. It previews the picked file
// instantly, reports 0–100 progress, saves the URL itself when the upload lands (`onDone`), and
// warns before the tab is closed while it's still running.
import { useCallback, useEffect, useRef, useState } from 'react'
import { describeUploadError } from '../lib/uploadErrors'

export type Uploader = (file: File, onProgress: (pct: number) => void) => Promise<string>

export function useBackgroundUpload(upload: Uploader, onDone: (url: string) => Promise<void> | void) {
  const [pct, setPct] = useState<number | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const uploading = pct !== null

  // Latest callbacks without restarting anything mid-upload.
  const uploadRef = useRef(upload)
  const doneRef = useRef(onDone)
  uploadRef.current = upload
  doneRef.current = onDone

  useEffect(() => {
    if (!uploading) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [uploading])

  const start = useCallback(async (file: File) => {
    setError(null)
    setPct(0)
    const local = URL.createObjectURL?.(file) ?? null
    setPreview(local)
    try {
      const url = await uploadRef.current(file, setPct)
      await doneRef.current(url)
    } catch (e) {
      console.error('upload failed', e)
      setError(describeUploadError(e))
    } finally {
      setPct(null)
      setPreview(null)
      if (local) URL.revokeObjectURL?.(local)
    }
  }, [])

  return { start, pct, preview, error, uploading }
}
