// Intro-video captions, client half (a11y plan Task 1; DECISIONS D82). WCAG 1.2.2 needs real,
// synchronized captions. Cues live on the nanny doc; the browser turns them into WebVTT here. The
// cue text is partly nanny-typed (the caption editor), so it must never be able to break the VTT
// file structure or smuggle markup into the caption renderer.
import { describe, it, expect } from 'vitest'
import { cuesToVtt, formatVttTime, sanitizeCueText, transcriptFromCues, validateCues } from './captions'

describe('formatVttTime', () => {
  it.each([
    [0, '00:00:00.000'],
    [1.5, '00:00:01.500'],
    [61.25, '00:01:01.250'],
    [3600 + 2.004, '01:00:02.004'],
  ])('%s s → %s', (sec, out) => expect(formatVttTime(sec)).toBe(out))

  it('clamps negatives and NaN to zero rather than emitting an invalid timestamp', () => {
    expect(formatVttTime(-3)).toBe('00:00:00.000')
    expect(formatVttTime(Number.NaN)).toBe('00:00:00.000')
  })
})

describe('sanitizeCueText', () => {
  it('collapses line breaks so a cue can never end early or start a new block', () => {
    expect(sanitizeCueText('hi\n\nthere\r\nfriend')).toBe('hi there friend')
  })
  it('removes the cue-timing arrow so text cannot forge a timestamp line', () => {
    expect(sanitizeCueText('a --> b')).toBe('a b')
  })
  it('strips angle brackets so no VTT tag or HTML reaches the renderer', () => {
    expect(sanitizeCueText('<b>hi</b> <script>x</script>')).toBe('bhi/b scriptx/script')
  })
  it('caps length so one cue cannot become a wall of text', () => {
    expect(sanitizeCueText('a'.repeat(500)).length).toBe(200)
  })
})

describe('cuesToVtt', () => {
  it('builds a valid WebVTT document', () => {
    const vtt = cuesToVtt([
      { start: 0, end: 2.5, text: 'Hi, I’m Maya.' },
      { start: 2.5, end: 5, text: 'I love tide pools.' },
    ])
    expect(vtt).toBe(
      'WEBVTT\n\n1\n00:00:00.000 --> 00:00:02.500\nHi, I’m Maya.\n\n2\n00:00:02.500 --> 00:00:05.000\nI love tide pools.\n',
    )
  })
  it('drops empty or zero-length cues', () => {
    const vtt = cuesToVtt([
      { start: 0, end: 1, text: '   ' },
      { start: 2, end: 2, text: 'x' },
      { start: 3, end: 4, text: 'kept' },
    ])
    expect(vtt).toBe('WEBVTT\n\n1\n00:00:03.000 --> 00:00:04.000\nkept\n')
  })
  it('sanitizes cue text on the way out', () => {
    expect(cuesToVtt([{ start: 0, end: 1, text: 'a\n\n2\n00:00 --> 99' }])).not.toMatch(/a\n\n2/)
  })
})

describe('transcriptFromCues', () => {
  it('joins cue text into readable prose', () => {
    expect(
      transcriptFromCues([
        { start: 0, end: 1, text: 'Hi, I’m Maya.' },
        { start: 1, end: 2, text: 'I love tide pools.' },
      ]),
    ).toBe('Hi, I’m Maya. I love tide pools.')
  })
})

describe('validateCues', () => {
  it('accepts a well-formed list', () => {
    expect(validateCues([{ start: 0, end: 1, text: 'ok' }])).toBe(true)
  })
  it('rejects non-arrays, bad numbers, end before start, and over-long lists', () => {
    expect(validateCues('x')).toBe(false)
    expect(validateCues([{ start: 'a', end: 1, text: 'x' }])).toBe(false)
    expect(validateCues([{ start: 2, end: 1, text: 'x' }])).toBe(false)
    expect(validateCues(Array.from({ length: 301 }, (_, i) => ({ start: i, end: i + 1, text: 'x' })))).toBe(false)
  })
})
