import { describe, it, expect, beforeAll, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { IntroVideo } from './IntroVideo'

// The whole point of this component is to honour the "hear her voice while you read" intent
// WITHOUT breaking WCAG 1.4.2: it must open MUTED (no auto-sound), keep the native controls so
// pause/volume are always reachable, and turn sound on only from an explicit, labelled tap.
// These tests pin exactly that contract — the accessible-but-still-warm behaviour is the feature.

beforeAll(() => {
  // jsdom has no media stack; play() is undefined and would throw.
  Object.defineProperty(HTMLMediaElement.prototype, 'play', {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  })
})

function getVideo() {
  // The video carries an aria-label but no ARIA role jsdom exposes by default; query the element.
  return document.querySelector('video') as HTMLVideoElement
}

describe('IntroVideo', () => {
  it('opens muted, autoplaying, looping, with native controls visible', () => {
    render(<IntroVideo src="https://x.test/v.mp4" name="Maya Brooks" />)
    const v = getVideo()
    expect(v).toBeTruthy()
    expect(v.muted).toBe(true)
    expect(v.autoplay).toBe(true)
    expect(v.loop).toBe(true)
    expect(v.controls).toBe(true)
  })

  it('offers a labelled, first-name unmute control while muted', () => {
    render(<IntroVideo src="https://x.test/v.mp4" name="Maya Brooks" />)
    expect(screen.getByRole('button', { name: /tap to hear maya/i })).toBeInTheDocument()
    expect(screen.getByText(/playing on mute/i)).toBeInTheDocument()
  })

  it('unmutes from the beginning on tap, then retires the control', () => {
    render(<IntroVideo src="https://x.test/v.mp4" name="Maya Brooks" />)
    const v = getVideo()
    v.currentTime = 12 // pretend the muted loop had been running

    fireEvent.click(screen.getByRole('button', { name: /tap to hear maya/i }))

    expect(v.muted).toBe(false)
    expect(v.currentTime).toBe(0)
    expect(screen.queryByRole('button', { name: /tap to hear maya/i })).not.toBeInTheDocument()
    expect(screen.getByText(/you’re hearing maya/i)).toBeInTheDocument()
  })
})

// WCAG 2.3.3 / 2.2.2 and the user's OS setting (a11y plan Task 2, 2026-12-11): someone who has
// asked their device to reduce motion should not get a looping, moving video the moment the
// profile opens. They still get the poster frame, native controls, and the labelled play-with-sound
// tap — just no motion they didn't ask for.
describe('IntroVideo — prefers-reduced-motion', () => {
  function mockReducedMotion(reduce: boolean) {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: reduce && query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    })
  }

  it('does not autoplay or loop when the user prefers reduced motion', () => {
    mockReducedMotion(true)
    render(<IntroVideo src="https://x.test/v.mp4" name="Maya Brooks" />)
    const v = getVideo()
    expect(v.autoplay).toBe(false)
    expect(v.loop).toBe(false)
    expect(v.controls).toBe(true)
    expect(screen.getByRole('button', { name: /tap to hear maya/i })).toBeInTheDocument()
    mockReducedMotion(false)
  })
})

// WCAG 1.2.2 Captions (Prerecorded) + 1.2.3 media alternative (a11y plan Task 1; D82).
// A deaf parent must get the nanny's words: a real captions <track> (on by default) plus a
// readable transcript. While captions are still being generated, say so instead of pretending.
describe('IntroVideo — captions and transcript', () => {
  beforeAll(() => {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:captions-1') })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
  })
  const ready = {
    status: 'ready' as const,
    source: 'auto' as const,
    cues: [
      { start: 0, end: 2, text: 'Hi, I’m Maya.' },
      { start: 2, end: 4, text: 'I love tide pools.' },
    ],
  }

  it('attaches an English captions track, on by default, from a same-origin blob URL', () => {
    render(<IntroVideo src="https://x.test/v.mp4" name="Maya Brooks" captions={ready} />)
    const track = document.querySelector('video track') as HTMLTrackElement
    expect(track).toBeTruthy()
    expect(track.kind).toBe('captions')
    expect(track.srclang).toBe('en')
    expect(track.default).toBe(true)
    expect(track.getAttribute('src')).toBe('blob:captions-1')
  })

  it('offers the full transcript as text under the video', () => {
    render(<IntroVideo src="https://x.test/v.mp4" name="Maya Brooks" captions={ready} />)
    expect(screen.getByText(/read the transcript/i)).toBeInTheDocument()
    expect(screen.getByText('Hi, I’m Maya. I love tide pools.')).toBeInTheDocument()
  })

  it('says captions are on the way while they are pending, with no empty track', () => {
    render(<IntroVideo src="https://x.test/v.mp4" name="Maya Brooks" captions={{ status: 'pending' }} />)
    expect(document.querySelector('video track')).toBeNull()
    expect(screen.getByText(/captions are on the way/i)).toBeInTheDocument()
  })

  it('shows a nanny-written transcript when auto-captioning could not run', () => {
    render(
      <IntroVideo
        src="https://x.test/v.mp4"
        name="Maya Brooks"
        captions={{ status: 'failed', manualTranscript: 'Hello! I have five years with toddlers.' }}
      />,
    )
    expect(screen.getByText('Hello! I have five years with toddlers.')).toBeInTheDocument()
  })
})
