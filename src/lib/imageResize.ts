// Shrink a profile photo in the browser before uploading it. A phone camera photo is often 3–8 MB;
// an avatar needs ~1200px, which as a JPEG is a few hundred KB — roughly 10–20× less to upload on
// a mobile connection. If the browser can't decode the file (e.g. HEIC outside Safari) we upload
// the original unchanged, so this can only ever help.

export const PHOTO_MAX_EDGE = 1200
const SMALL_ENOUGH_BYTES = 500_000
const JPEG_QUALITY = 0.85

export interface DecodedImage {
  width: number
  height: number
  close: () => void
}

/** Decode/encode, injectable so the logic is testable without a real canvas. */
export interface ImageCodec {
  decode: (file: File) => Promise<DecodedImage>
  encode: (img: DecodedImage, size: { width: number; height: number }) => Promise<Blob>
}

export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** The real browser codec: createImageBitmap (respects EXIF rotation) → canvas → JPEG. */
export const browserCodec: ImageCodec = {
  async decode(file) {
    return createImageBitmap(file, { imageOrientation: 'from-image' })
  },
  async encode(img, size) {
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no 2d context')
    ctx.drawImage(img as ImageBitmap, 0, 0, size.width, size.height)
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', JPEG_QUALITY),
    )
  },
}

export async function shrinkImage(file: File, codec: ImageCodec = browserCodec): Promise<File> {
  let img: DecodedImage
  try {
    img = await codec.decode(file)
  } catch {
    return file
  }
  try {
    const fitsAlready = Math.max(img.width, img.height) <= PHOTO_MAX_EDGE
    if (fitsAlready && file.size <= SMALL_ENOUGH_BYTES) return file
    const blob = await codec.encode(img, fitWithin(img.width, img.height, PHOTO_MAX_EDGE))
    if (blob.size >= file.size) return file
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' })
  } catch {
    return file
  } finally {
    img.close()
  }
}
