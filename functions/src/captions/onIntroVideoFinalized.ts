// Storage trigger: caption every nanny intro video (WCAG 1.2.2 Captions; DECISIONS D82).
//
// Fires when an object finishes uploading. Only `intro-videos/{uid}/intro.{ext}` qualifies
// (see ./process.ts). The Video Intelligence API transcribes the video straight from its gs://
// URI (it reads video containers natively, so no ffmpeg step), and the timed cues are written to
// nannies/{uid}.introVideoCaptions for the client to render as a <track> + transcript.
//
// PREREQUISITE (David, once per project): enable videointelligence.googleapis.com. Until then
// every run records status 'failed' and the nanny is offered "type a transcript". See
// docs/captions-runbook.md.
import { onObjectFinalized } from 'firebase-functions/v2/storage'
import { FieldValue } from 'firebase-admin/firestore'
import { VideoIntelligenceServiceClient } from '@google-cloud/video-intelligence'
import { REGION } from '../config'
import { db, storage } from '../firebase'
import { processIntroVideo, introVideoOwner } from './process'

let client: VideoIntelligenceServiceClient | null = null
function videoClient() {
  // Lazy: constructing the gRPC client is slow and only this trigger needs it.
  client ??= new VideoIntelligenceServiceClient()
  return client
}

export const onIntroVideoFinalized = onObjectFinalized(
  // 1-minute clips transcribe in well under this; the headroom covers a slow API queue.
  { region: REGION, timeoutSeconds: 540, memory: '512MiB', retry: false },
  async (event) => {
    const { bucket, name, generation } = event.data
    if (!name || !introVideoOwner(name)) return

    await processIntroVideo(
      { bucket, path: name, generation: String(generation) },
      {
        annotate: async (inputUri) => {
          const [operation] = await videoClient().annotateVideo({
            inputUri,
            features: ['SPEECH_TRANSCRIPTION' as never],
            videoContext: {
              speechTranscriptionConfig: {
                languageCode: 'en-US',
                enableAutomaticPunctuation: true,
                maxAlternatives: 1,
              },
            },
          })
          const [response] = await operation.promise()
          return response.annotationResults?.[0] ?? {}
        },
        currentGeneration: async (b, path) => {
          const file = storage.bucket(b).file(path)
          const [exists] = await file.exists()
          if (!exists) return null
          const [meta] = await file.getMetadata()
          return meta.generation != null ? String(meta.generation) : null
        },
        currentCaptionsPath: async (uid) => {
          const snap = await db.doc(`nannies/${uid}`).get()
          const path = snap.get('introVideoCaptions.videoPath')
          return typeof path === 'string' ? path : null
        },
        write: async (uid, captions) => {
          // mergeFields replaces the whole introVideoCaptions map (so a stale `source: 'edited'`
          // or old cues can't survive a new upload) without touching the rest of the profile.
          await db
            .doc(`nannies/${uid}`)
            .set(
              { introVideoCaptions: { ...captions, updatedAt: FieldValue.serverTimestamp() } },
              { mergeFields: ['introVideoCaptions'] },
            )
        },
      },
    )
  },
)
