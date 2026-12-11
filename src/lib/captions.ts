// Intro-video captions — client half (WCAG 1.2.2 Captions, 1.2.3 media alternative; DECISIONS D82).
//
// A Cloud Function (functions/src/captions) transcribes each uploaded intro video and stores
// timed cues on the nanny doc as `introVideoCaptions`. The browser turns those cues into WebVTT
// and serves it from a same-origin blob: URL, so <track> works without any Storage CORS setup.
// Nannies can correct cue text (auto speech recognition gets names wrong), so every cue is
// sanitized here before it reaches the VTT file or the screen.

/** One timed caption. Seconds from the start of the video. */
export interface CaptionCue {
  start: number
  end: number
  text: string
}

export type CaptionStatus = 'pending' | 'ready' | 'failed' | 'no_speech'

/** nannies/{uid}.introVideoCaptions */
export interface IntroVideoCaptions {
  status: CaptionStatus
  /** Timed cues (status 'ready'). */
  cues?: CaptionCue[]
  /** 'auto' = machine transcription; 'edited' = the nanny corrected it. */
  source?: 'auto' | 'edited'
  /**
   * Plain-text transcript the nanny typed herself when auto-captioning failed or found no
   * speech. Shown as the text alternative under the video (WCAG 1.2.1 / 1.2.3 fallback).
   */
  manualTranscript?: string
  /** Storage path of the video these captions describe (guards against a stale result). */
  videoPath?: string
}

/** Firestore guard mirror: firestore.rules caps the list at the same size. */
export const MAX_CUES = 300
const MAX_CUE_CHARS = 200
export const MAX_TRANSCRIPT_CHARS = 2000

function pad(n: number, width = 2) {
  return String(n).padStart(width, '0')
}

/** Seconds → "HH:MM:SS.mmm". Negative / non-finite input clamps to zero. */
export function formatVttTime(seconds: number): string {
  const ms = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : 0
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  const s = Math.floor((ms % 60_000) / 1000)
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(ms % 1000, 3)}`
}

/**
 * Make cue text safe for a WebVTT payload: one line (a blank line would end the cue and let the
 * rest forge a new one), no "-->" (would read as a timing line), no angle brackets (VTT tags /
 * markup), bounded length.
 */
export function sanitizeCueText(text: string): string {
  return text
    .replace(/-->/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CUE_CHARS)
}

/** Build a WebVTT document. Empty and zero-length cues are dropped. */
export function cuesToVtt(cues: CaptionCue[]): string {
  const blocks: string[] = []
  for (const c of cues) {
    const text = sanitizeCueText(c.text)
    if (!text || !(c.end > c.start)) continue
    blocks.push(`${blocks.length + 1}\n${formatVttTime(c.start)} --> ${formatVttTime(c.end)}\n${text}\n`)
  }
  return `WEBVTT\n\n${blocks.join('\n')}`
}

/** Cue text joined into a readable transcript. */
export function transcriptFromCues(cues: CaptionCue[]): string {
  return cues
    .map((c) => sanitizeCueText(c.text))
    .filter(Boolean)
    .join(' ')
}

/** Shape check before a client write (the caption editor). */
export function validateCues(value: unknown): value is CaptionCue[] {
  if (!Array.isArray(value) || value.length > MAX_CUES) return false
  return value.every(
    (c) =>
      c &&
      typeof c === 'object' &&
      typeof c.start === 'number' &&
      typeof c.end === 'number' &&
      Number.isFinite(c.start) &&
      Number.isFinite(c.end) &&
      c.end >= c.start &&
      typeof c.text === 'string',
  )
}
