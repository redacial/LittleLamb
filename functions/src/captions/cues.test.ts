// Intro-video captions, server half (a11y plan Task 1; DECISIONS D82).
// The Video Intelligence API returns word-level timings. Families read captions at speaking
// pace, so cues must follow normal captioning limits: short enough to read (≤ 84 chars ≈ two
// 42-char lines), never on screen longer than 6 s, and split at sentence ends and real pauses so
// a cue never straddles two thoughts. Timing comes from the API as {seconds, nanos}.
import { describe, it, expect } from 'vitest'
import { buildCues, durationToSeconds, wordsFromAnnotation, type TimedWord } from './cues'

const w = (word: string, start: number, end: number): TimedWord => ({ word, start, end })

describe('durationToSeconds', () => {
  it('reads protobuf Duration objects, including string seconds and missing parts', () => {
    expect(durationToSeconds({ seconds: 3, nanos: 500_000_000 })).toBe(3.5)
    expect(durationToSeconds({ seconds: '12', nanos: 0 })).toBe(12)
    expect(durationToSeconds({ nanos: 250_000_000 })).toBe(0.25)
    expect(durationToSeconds(null)).toBe(0)
  })
})

describe('buildCues', () => {
  it('returns no cues for no words', () => {
    expect(buildCues([])).toEqual([])
  })

  it('keeps a short sentence as one cue spanning first word start to last word end', () => {
    expect(buildCues([w('Hi,', 0.2, 0.5), w("I'm", 0.6, 0.8), w('Maya.', 0.9, 1.4)])).toEqual([
      { start: 0.2, end: 1.4, text: "Hi, I'm Maya." },
    ])
  })

  it('splits at sentence-ending punctuation', () => {
    const cues = buildCues([w('Hi.', 0, 0.4), w('I', 0.5, 0.6), w('nanny.', 0.7, 1.2)])
    expect(cues.map((c) => c.text)).toEqual(['Hi.', 'I nanny.'])
  })

  it('splits at a pause longer than 0.7 s', () => {
    const cues = buildCues([w('so', 0, 0.3), w('anyway', 0.4, 0.8), w('toddlers', 2.0, 2.5)])
    expect(cues.map((c) => c.text)).toEqual(['so anyway', 'toddlers'])
  })

  it('never lets a cue run past 84 characters', () => {
    const words = Array.from({ length: 40 }, (_, i) => w('word', i * 0.1, i * 0.1 + 0.08))
    const cues = buildCues(words)
    expect(cues.length).toBeGreaterThan(1)
    for (const c of cues) expect(c.text.length).toBeLessThanOrEqual(84)
  })

  it('never keeps a cue on screen longer than 6 seconds', () => {
    const words = Array.from({ length: 20 }, (_, i) => w('ok', i * 0.6, i * 0.6 + 0.5))
    for (const c of buildCues(words)) expect(c.end - c.start).toBeLessThanOrEqual(6)
  })

  it('rounds times to milliseconds so the stored doc stays small and stable', () => {
    expect(buildCues([w('hey', 0.12345, 0.98765)])[0]).toEqual({ start: 0.123, end: 0.988, text: 'hey' })
  })
})

describe('wordsFromAnnotation', () => {
  it('takes the most confident alternative of each transcription and flattens its words', () => {
    const annotation = {
      speechTranscriptions: [
        {
          alternatives: [
            {
              confidence: 0.9,
              words: [
                { word: 'Hi', startTime: { seconds: 0 }, endTime: { nanos: 400_000_000 } },
                { word: 'there', startTime: { nanos: 500_000_000 }, endTime: { seconds: 1 } },
              ],
            },
          ],
        },
        { alternatives: [] },
      ],
    }
    expect(wordsFromAnnotation(annotation)).toEqual([w('Hi', 0, 0.4), w('there', 0.5, 1)])
  })

  it('returns an empty list when there is no speech', () => {
    expect(wordsFromAnnotation({})).toEqual([])
  })
})
