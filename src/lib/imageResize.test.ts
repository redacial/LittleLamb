// Profile photos were uploaded at full camera size (often 3–8 MB from a phone), which on a mobile
// connection made "add a photo" in sitter setup take "forever" (David, 2026-11-30). A profile
// avatar never needs more than ~1200px, so we shrink before uploading.
import { describe, it, expect, vi } from 'vitest'
import { fitWithin, shrinkImage, type ImageCodec } from './imageResize'

describe('fitWithin', () => {
  it('scales the long edge down to the max, keeping the aspect ratio', () => {
    expect(fitWithin(4032, 3024, 1200)).toEqual({ width: 1200, height: 900 })
    expect(fitWithin(3024, 4032, 1200)).toEqual({ width: 900, height: 1200 })
  })
  it('never scales up', () => {
    expect(fitWithin(800, 600, 1200)).toEqual({ width: 800, height: 600 })
  })
})

function photo(bytes: number, type = 'image/jpeg', name = 'IMG_1234.jpg'): File {
  return new File([new Uint8Array(bytes)], name, { type })
}

function codec(over: Partial<ImageCodec> = {}): ImageCodec {
  return {
    decode: vi.fn(async () => ({ width: 4032, height: 3024, close: () => {} })),
    encode: vi.fn(async () => new Blob([new Uint8Array(250_000)], { type: "image/jpeg" })),
    ...over,
  }
}

describe('shrinkImage', () => {
  it('turns a big phone photo into a ~1200px JPEG', async () => {
    const c = codec()
    const out = await shrinkImage(photo(5_000_000), c)
    expect(c.encode).toHaveBeenCalledWith(expect.anything(), { width: 1200, height: 900 })
    expect(out.type).toBe('image/jpeg')
    expect(out.name).toBe('photo.jpg')
    expect(out.size).toBe(250_000)
  })

  it('leaves an already-small image alone', async () => {
    const c = codec({ decode: vi.fn(async () => ({ width: 800, height: 600, close: () => {} })) })
    const small = photo(120_000)
    expect(await shrinkImage(small, c)).toBe(small)
    expect(c.encode).not.toHaveBeenCalled()
  })

  it('falls back to the original when the browser cannot read the image (e.g. HEIC outside Safari)', async () => {
    const original = photo(3_000_000, 'image/heic', 'IMG_9.HEIC')
    const c = codec({ decode: vi.fn(async () => { throw new Error('unsupported') }) })
    expect(await shrinkImage(original, c)).toBe(original)
  })

  it('keeps the original if "shrinking" would make it bigger', async () => {
    const original = photo(200_000)
    const c = codec({ encode: vi.fn(async () => new Blob([new Uint8Array(900_000)], { type: 'image/jpeg' })) })
    expect(await shrinkImage(original, c)).toBe(original)
  })
})
