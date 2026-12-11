// Pure caption-cue building (no Firebase / Google client import, so it unit-tests directly).
// Turns the Video Intelligence API's word-level timings into readable caption cues. Limits follow
// common captioning practice (DCMP / broadcast style guides): about two 42-character lines per
// cue, at most 6 s on screen, split at sentence ends and at real pauses. DECISIONS D82.

export interface TimedWord {
  word: string
  start: number
  end: number
}

/** Mirrors src/lib/captions.ts CaptionCue — the shape stored on nannies/{uid}.introVideoCaptions. */
export interface CaptionCue {
  start: number
  end: number
  text: string
}

export const MAX_CUE_CHARS = 84
export const MAX_CUE_SECONDS = 6
export const PAUSE_SPLIT_SECONDS = 0.7
/** Matches the Firestore rule cap on introVideoCaptions.cues. */
export const MAX_CUES = 300

const round3 = (n: number) => Math.round(n * 1000) / 1000

/** google.protobuf.Duration ({seconds, nanos}; seconds may arrive as a string/Long) → seconds. */
export function durationToSeconds(d: unknown): number {
  if (!d || typeof d !== 'object') return 0
  const { seconds, nanos } = d as { seconds?: unknown; nanos?: unknown }
  const s = Number(seconds ?? 0)
  const n = Number(nanos ?? 0)
  return (Number.isFinite(s) ? s : 0) + (Number.isFinite(n) ? n : 0) / 1e9
}

/** Flatten an annotation result into timed words, taking the best alternative per segment. */
export function wordsFromAnnotation(annotation: unknown): TimedWord[] {
  const transcriptions = (annotation as { speechTranscriptions?: unknown[] })?.speechTranscriptions ?? []
  const out: TimedWord[] = []
  for (const t of transcriptions) {
    const alts = ((t as { alternatives?: unknown[] })?.alternatives ?? []) as Array<{
      confidence?: number
      words?: Array<{ word?: string; startTime?: unknown; endTime?: unknown }>
    }>
    if (!alts.length) continue
    const best = alts.reduce((a, b) => ((b.confidence ?? 0) > (a.confidence ?? 0) ? b : a))
    for (const wd of best.words ?? []) {
      const word = (wd.word ?? '').trim()
      if (!word) continue
      out.push({ word, start: durationToSeconds(wd.startTime), end: durationToSeconds(wd.endTime) })
    }
  }
  return out.sort((a, b) => a.start - b.start)
}

/** Group timed words into caption cues. */
export function buildCues(words: TimedWord[]): CaptionCue[] {
  const cues: CaptionCue[] = []
  let cur: TimedWord[] = []

  const flush = () => {
    if (!cur.length) return
    cues.push({
      start: round3(cur[0].start),
      end: round3(cur[cur.length - 1].end),
      text: cur.map((x) => x.word).join(' '),
    })
    cur = []
  }

  for (const word of words) {
    if (cur.length) {
      const last = cur[cur.length - 1]
      const text = cur.map((x) => x.word).join(' ')
      const wouldBeChars = text.length + 1 + word.word.length
      const wouldBeSeconds = word.end - cur[0].start
      if (
        /[.?!]["”’)]?$/.test(last.word) ||
        word.start - last.end > PAUSE_SPLIT_SECONDS ||
        wouldBeChars > MAX_CUE_CHARS ||
        wouldBeSeconds > MAX_CUE_SECONDS
      ) {
        flush()
      }
    }
    cur.push(word)
  }
  flush()
  return cues.slice(0, MAX_CUES)
}
