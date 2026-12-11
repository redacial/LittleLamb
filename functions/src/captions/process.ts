// Orchestration for intro-video captioning, with Google Cloud dependencies injected so it unit-
// tests without the emulator (functions/README.md convention). The trigger in
// ./onIntroVideoFinalized.ts wires the real Video Intelligence client, Storage and Firestore.
// DECISIONS D82.
import { buildCues, wordsFromAnnotation } from './cues'

export interface CaptionDeps {
  /** Run SPEECH_TRANSCRIPTION on a gs:// video and resolve its annotation result. */
  annotate: (gcsUri: string) => Promise<unknown>
  /** The object's live generation, or null if it was deleted. */
  currentGeneration: (bucket: string, path: string) => Promise<string | null>
  /** nannies/{uid}.introVideoCaptions.videoPath right now (null if absent). */
  currentCaptionsPath: (uid: string) => Promise<string | null>
  /** Merge `introVideoCaptions` onto nannies/{uid}. */
  write: (uid: string, captions: Record<string, unknown>) => Promise<void>
}

export interface UploadedObject {
  bucket: string
  path: string
  generation: string
}

/** uid for `intro-videos/{uid}/intro.{ext}` (the path src/lib/storage.ts writes), else null. */
export function introVideoOwner(path: string): string | null {
  const m = /^intro-videos\/([^/]+)\/intro\.[a-z0-9]+$/i.exec(path)
  return m ? m[1] : null
}

export async function processIntroVideo(obj: UploadedObject, deps: CaptionDeps): Promise<void> {
  const uid = introVideoOwner(obj.path)
  if (!uid) return

  await deps.write(uid, { status: 'pending', videoPath: obj.path, cues: [] })

  let result: Record<string, unknown>
  try {
    const annotation = await deps.annotate(`gs://${obj.bucket}/${obj.path}`)
    const cues = buildCues(wordsFromAnnotation(annotation))
    result = cues.length
      ? { status: 'ready', source: 'auto', videoPath: obj.path, cues }
      : { status: 'no_speech', videoPath: obj.path, cues: [] }
  } catch (err) {
    // Most likely the Video Intelligence API is not enabled yet (docs/captions-runbook.md).
    // Never throw: a retry storm would bill us for nothing. The nanny gets the "type a
    // transcript" path in the UI instead.
    console.error('intro-video captioning failed', { path: obj.path, err: String(err) })
    result = { status: 'failed', videoPath: obj.path, cues: [] }
  }

  // The nanny may have uploaded a new video while this one was transcribing; a stale result
  // must not overwrite the newer upload's captions.
  const live = await deps.currentGeneration(obj.bucket, obj.path)
  if (live !== obj.generation) return
  // A re-upload with a different extension lands at a different path, so the generation check
  // alone can't see it; that upload's own trigger already re-pointed videoPath at itself.
  if ((await deps.currentCaptionsPath(uid)) !== obj.path) return

  await deps.write(uid, result)
}
