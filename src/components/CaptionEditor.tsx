import { useEffect, useId, useState } from 'react'
import { Button } from './ui'
import {
  MAX_TRANSCRIPT_CHARS,
  sanitizeCueText,
  type CaptionCue,
  type IntroVideoCaptions,
} from '../lib/captions'

/** 62 → "1:02" — how a nanny would say where in her video a line falls. */
function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * The nanny's view of her own intro-video captions (WCAG 1.2.2; DECISIONS D82). UI only: the page
 * passes the live captions and an onSave that writes them.
 * - pending  → "we're making captions" (nothing to edit yet)
 * - ready    → one labelled field per cue; timings stay fixed, text is hers to correct
 * - failed / no_speech → a textarea for a typed transcript, the text alternative families get
 */
export function CaptionEditor({
  captions,
  onSave,
}: {
  captions: IntroVideoCaptions
  onSave: (next: IntroVideoCaptions) => Promise<void>
}) {
  const [cues, setCues] = useState<CaptionCue[]>(captions.cues ?? [])
  const [transcript, setTranscript] = useState(captions.manualTranscript ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const transcriptId = useId()

  // A new upload (or the function finishing) replaces what she sees.
  useEffect(() => {
    setCues(captions.cues ?? [])
    setTranscript(captions.manualTranscript ?? '')
  }, [captions.cues, captions.manualTranscript, captions.videoPath])

  async function save(next: IntroVideoCaptions) {
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      await onSave(next)
      setSaved(true)
    } catch {
      setError('We couldn’t save that. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (captions.status === 'pending') {
    return (
      <p role="status" className="mt-3 text-sm text-ll-ink">
        We’re making captions for your video so deaf and hard-of-hearing families can follow along.
        This usually takes about a minute.
      </p>
    )
  }

  const feedback = (
    <>
      {error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="mt-2 text-sm text-ll-sage-deep">
          Saved.
        </p>
      )}
    </>
  )

  if (captions.status === 'ready') {
    return (
      <div className="mt-4">
        <p className="text-sm font-semibold text-ll-ink">Captions</p>
        <p className="mt-1 text-sm text-ll-ink">
          These were made automatically. Fix anything it misheard, like your name.
        </p>
        <ol className="mt-3 space-y-2">
          {cues.map((cue, i) => {
            const id = `cue-${i}`
            return (
              <li key={`${cue.start}-${i}`} className="flex items-center gap-3">
                <span aria-hidden="true" className="w-10 shrink-0 font-mono text-mono-sm text-ll-ink">
                  {clock(cue.start)}
                </span>
                <label htmlFor={id} className="sr-only">
                  Caption at {clock(cue.start)}
                </label>
                <input
                  id={id}
                  value={cue.text}
                  maxLength={200}
                  onChange={(e) =>
                    setCues((list) => list.map((c, j) => (j === i ? { ...c, text: e.target.value } : c)))
                  }
                  className="w-full rounded-ll-input border-1.5 border-ll-warm-gray/75 bg-white px-3 py-2 text-sm text-ll-ink focus:border-ll-sage-deep focus:outline-none focus:ring-2 focus:ring-ll-sage-mid"
                />
              </li>
            )
          })}
        </ol>
        <Button
          className="mt-3"
          variant="secondary"
          disabled={busy}
          onClick={() =>
            save({
              status: 'ready',
              source: 'edited',
              videoPath: captions.videoPath,
              cues: cues.map((c) => ({ start: c.start, end: c.end, text: sanitizeCueText(c.text) })),
            })
          }
        >
          Save captions
        </Button>
        {feedback}
      </div>
    )
  }

  // failed | no_speech
  return (
    <div className="mt-4">
      <label htmlFor={transcriptId} className="text-sm font-semibold text-ll-ink">
        What you say in your video
      </label>
      <p className="mt-1 text-sm text-ll-ink">
        {captions.status === 'no_speech'
          ? 'We couldn’t hear any words in your video.'
          : 'We couldn’t make captions automatically this time.'}{' '}
        Type what you say so deaf and hard-of-hearing families can read it.
      </p>
      <textarea
        id={transcriptId}
        value={transcript}
        maxLength={MAX_TRANSCRIPT_CHARS}
        rows={5}
        onChange={(e) => setTranscript(e.target.value)}
        className="mt-2 w-full rounded-ll-input border-1.5 border-ll-warm-gray/75 bg-white px-3 py-2 text-sm text-ll-ink focus:border-ll-sage-deep focus:outline-none focus:ring-2 focus:ring-ll-sage-mid"
      />
      <Button
        className="mt-3"
        variant="secondary"
        disabled={busy || !transcript.trim()}
        onClick={() =>
          save({
            status: captions.status,
            videoPath: captions.videoPath,
            cues: [],
            manualTranscript: transcript.replace(/[<>]/g, '').trim().slice(0, MAX_TRANSCRIPT_CHARS),
          })
        }
      >
        Save transcript
      </Button>
      {feedback}
    </div>
  )
}
