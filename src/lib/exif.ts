import type { SourceFormat } from './formats'

const fourcc = (b: Uint8Array, at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3])

/** JPEG: an APP1 segment that starts with "Exif\0\0", before the image data begins. */
function jpegHasExif(b: Uint8Array): boolean {
  let i = 2
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return false
    const marker = b[i + 1]
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2
      continue
    }
    if (marker === 0xda || marker === 0xd9) return false // start of scan / end of image
    const len = (b[i + 2] << 8) | b[i + 3]
    if (marker === 0xe1 && i + 10 <= b.length && fourcc(b, i + 4) === 'Exif' && b[i + 8] === 0 && b[i + 9] === 0) return true
    i += 2 + len
  }
  return false
}

/** PNG: an "eXIf" chunk, which the specification places before the image data. */
function pngHasExif(b: Uint8Array): boolean {
  let i = 8
  while (i + 8 <= b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0
    const type = fourcc(b, i + 4)
    if (type === 'eXIf') return true
    if (type === 'IEND') return false
    i += 12 + len
  }
  return false
}

/** WebP: the EXIF flag in the extended header, or an "EXIF" chunk. */
function webpHasExif(b: Uint8Array): boolean {
  let i = 12
  while (i + 8 <= b.length) {
    const type = fourcc(b, i)
    const len = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0
    if (type === 'VP8X' && i + 8 < b.length && b[i + 8] & 0x08) return true
    if (type === 'EXIF') return true
    i += 8 + len + (len & 1)
  }
  return false
}

/**
 * Whether the file carries EXIF metadata (camera settings, GPS location,
 * orientation). `head` is the start of the file; metadata sits before the
 * image data in every format here, so 128 KB is enough in practice.
 */
export function hasExifBlock(head: Uint8Array, format: SourceFormat): boolean {
  switch (format) {
    case 'jpg':
      return jpegHasExif(head)
    case 'png':
      return pngHasExif(head)
    case 'webp':
      return webpHasExif(head)
    case 'avif': {
      // AVIF lists metadata as an item of type "Exif" in its header boxes.
      for (let i = 0; i + 4 <= head.length; i++) if (head[i] === 0x45 && fourcc(head, i) === 'Exif') return true
      return false
    }
    default:
      return false
  }
}
