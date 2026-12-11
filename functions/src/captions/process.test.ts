// Orchestration for intro-video captioning (a11y plan Task 1; D82). Dependencies are injected so
// the contract is pinned without Google Cloud: which uploads qualify, what gets written for each
// outcome, and that a result for a video the nanny has since replaced is thrown away.
import { describe, it, expect, vi } from 'vitest'
import { introVideoOwner, processIntroVideo, type CaptionDeps } from './process'

describe('introVideoOwner', () => {
  it.each([
    ['intro-videos/abc/intro.mp4', 'abc'],
    ['intro-videos/abc/intro.mov', 'abc'],
  ])('%s belongs to %s', (path, uid) => expect(introVideoOwner(path)).toBe(uid))

  it.each([
    ['profile-photos/abc/photo.jpg'],
    ['intro-videos/abc/other.mp4'],
    ['intro-videos/abc/nested/intro.mp4'],
    ['intro-videos//intro.mp4'],
  ])('ignores %s', (path) => expect(introVideoOwner(path)).toBeNull())
})

function deps(over: Partial<CaptionDeps> = {}): CaptionDeps & { writes: unknown[] } {
  const writes: unknown[] = []
  return {
    writes,
    annotate: vi.fn().mockResolvedValue({
      speechTranscriptions: [
        {
          alternatives: [
            {
              confidence: 0.9,
              words: [
                { word: 'Hi,', startTime: { seconds: 0 }, endTime: { nanos: 400_000_000 } },
                { word: 'friends.', startTime: { nanos: 500_000_000 }, endTime: { seconds: 1 } },
              ],
            },
          ],
        },
      ],
    }),
    currentGeneration: vi.fn().mockResolvedValue('7'),
    currentCaptionsPath: vi.fn().mockResolvedValue('intro-videos/maya/intro.mp4'),
    write: vi.fn(async (_uid: string, data: unknown) => {
      writes.push(data)
    }),
    ...over,
  }
}

const upload = { bucket: 'b', path: 'intro-videos/maya/intro.mp4', generation: '7' }

describe('processIntroVideo', () => {
  it('does nothing for files that are not intro videos', async () => {
    const d = deps()
    await processIntroVideo({ ...upload, path: 'profile-photos/maya/photo.jpg' }, d)
    expect(d.annotate).not.toHaveBeenCalled()
    expect(d.writes).toEqual([])
  })

  it('marks pending, transcribes the gs:// object, then stores ready cues for that video', async () => {
    const d = deps()
    await processIntroVideo(upload, d)
    expect(d.annotate).toHaveBeenCalledWith('gs://b/intro-videos/maya/intro.mp4')
    expect(d.writes[0]).toMatchObject({ status: 'pending', videoPath: upload.path })
    expect(d.writes[1]).toEqual({
      status: 'ready',
      source: 'auto',
      videoPath: upload.path,
      cues: [{ start: 0, end: 1, text: 'Hi, friends.' }],
    })
  })

  it('records no_speech when the video has no recognizable words', async () => {
    const d = deps({ annotate: vi.fn().mockResolvedValue({ speechTranscriptions: [] }) })
    await processIntroVideo(upload, d)
    expect(d.writes.at(-1)).toEqual({ status: 'no_speech', videoPath: upload.path, cues: [] })
  })

  it('records failed (and does not throw) when the API errors, so the nanny can type a transcript', async () => {
    const d = deps({ annotate: vi.fn().mockRejectedValue(new Error('API not enabled')) })
    await expect(processIntroVideo(upload, d)).resolves.toBeUndefined()
    expect(d.writes.at(-1)).toEqual({ status: 'failed', videoPath: upload.path, cues: [] })
  })

  it('discards the result if the nanny replaced the video while it was transcribing', async () => {
    const d = deps({ currentGeneration: vi.fn().mockResolvedValue('8') })
    await processIntroVideo(upload, d)
    expect(d.writes).toHaveLength(1) // only the initial pending mark
  })

  it('discards the result if a newer upload (even with a different extension) has taken over', async () => {
    const d = deps({ currentCaptionsPath: vi.fn().mockResolvedValue('intro-videos/maya/intro.mov') })
    await processIntroVideo(upload, d)
    expect(d.writes).toHaveLength(1)
  })
})
