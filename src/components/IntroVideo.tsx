import { useEffect, useMemo, useRef, useState } from 'react'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { cuesToVtt, transcriptFromCues, type IntroVideoCaptions } from '../lib/captions'

interface IntroVideoProps {
  src: string
  /** First name, for the labelled unmute control ("Tap to hear Maya"). */
  name: string
  /** nannies/{uid}.introVideoCaptions — timed captions + transcript (DECISIONS D82). */
  captions?: IntroVideoCaptions | null
  className?: string
}

/**
 * A nanny's intro video, framed so a family hears her voice while they read — WITHOUT violating
 * WCAG 1.4.2 (Audio Control). The video autoplays MUTED and looping the moment the profile opens
 * (her face moving, a warm first impression), which browsers permit and which never forces audio
 * on a screen-reader user. Sound is opt-in: one tap on the clearly labelled control starts it from
 * the beginning — a user-initiated action, so it is not "autoplay" under 1.4.2 at all.
 *
 * The native controls stay on throughout, so pause/stop and volume-to-zero are always reachable
 * (1.4.2's mechanism requirement) independent of system volume.
 *
 * Accessibility additions (2026-12-11):
 * - Users who ask their OS to reduce motion get no autoplay and no loop (WCAG 2.3.3 / 2.2.2).
 * - Captions (WCAG 1.2.2): a captions <track>, on by default, built from the cues a Cloud Function
 *   generated, served from a same-origin blob: URL so no Storage CORS is needed.
 * - Transcript (WCAG 1.2.3 alternative): the same words as text under the video, or the nanny's
 *   own typed transcript when auto-captioning could not run.
 */
export function IntroVideo({ src, name, captions, className }: IntroVideoProps) {
  const ref = useRef<HTMLVideoElement>(null)
  const [muted, setMuted] = useState(true)
  // Live subscription (framer's useReducedMotion caches the first value for the whole session).
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const firstName = name.trim().split(/\s+/)[0] || name

  const cues = useMemo(
    () => (captions?.status === 'ready' ? (captions.cues ?? []) : []),
    [captions?.status, captions?.cues],
  )
  const vtt = useMemo(() => (cues.length ? cuesToVtt(cues) : null), [cues])
  const trackURL = useMemo(
    () => (vtt ? URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' })) : null),
    [vtt],
  )
  useEffect(() => () => {
    if (trackURL) URL.revokeObjectURL(trackURL)
  }, [trackURL])

  const transcript = cues.length ? transcriptFromCues(cues) : (captions?.manualTranscript ?? '').trim()

  function unmute() {
    const v = ref.current
    if (!v) return
    v.muted = false
    v.currentTime = 0 // hear the intro from its start, not mid-sentence
    setMuted(false)
    void v.play().catch(() => {
      /* If the browser blocks playback, the visible native controls still let her press play. */
    })
  }

  const statusLine = muted
    ? reduceMotion
      ? 'Paused. Tap above to hear her.'
      : 'Playing on mute — tap above to hear her'
    : `You’re hearing ${firstName}`

  return (
    <div className={className}>
      <div className="relative overflow-hidden rounded-ll-input bg-ll-ink/5">
        <video
          ref={ref}
          src={src}
          autoPlay={!reduceMotion}
          muted
          loop={!reduceMotion}
          playsInline
          controls
          preload="metadata"
          className="w-full"
          aria-label={`${firstName}'s intro video`}
        >
          {trackURL && <track kind="captions" srcLang="en" label="English" src={trackURL} default />}
        </video>
        {muted && (
          <button
            type="button"
            onClick={unmute}
            className="absolute bottom-14 left-1/2 inline-flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-full bg-ll-brand-terra-ink px-4 py-2 font-semibold text-white shadow-soft transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-ll-brand-terra-ink"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
              <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 2.1v2.1c3 .9 5 3.5 5 6.9s-2 6-5 6.9v2.1c4.1-.9 7-4.5 7-9s-2.9-8.1-7-9z" />
            </svg>
            Tap to hear {firstName}
          </button>
        )}
      </div>
      {/* Keeps the "voice while you read" intent honest about what just happened on open. */}
      <p className="mt-1.5 text-center text-sm text-ll-ink">{statusLine}</p>

      {captions?.status === 'pending' && (
        <p className="mt-1 text-center text-sm text-ll-ink">Captions are on the way. Check back in a minute.</p>
      )}

      {transcript && (
        <details className="mt-3 rounded-ll-input border-1.5 border-ll-sand bg-ll-paper px-4 py-2">
          <summary className="cursor-pointer py-1 text-sm font-semibold text-ll-ink">
            Read the transcript
          </summary>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ll-ink">{transcript}</p>
        </details>
      )}
    </div>
  )
}
