import { describe, expect, it } from 'vitest'
import { hasExifBlock } from './exif'

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]

/** JPEG with the given segments (marker, payload) followed by start-of-scan and data. */
function jpeg(segments: [number, number[]][], scanData: number[] = []) {
  const out = [0xff, 0xd8]
  for (const [marker, payload] of segments) out.push(0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 255, ...payload)
  out.push(0xff, 0xda, 0, 2, ...scanData)
  return new Uint8Array(out)
}

function png(chunks: [string, number[]][]) {
  const out = [0x89, ...ascii('PNG'), 0x0d, 0x0a, 0x1a, 0x0a]
  for (const [type, data] of chunks) out.push(...be32(data.length), ...ascii(type), ...data, 0, 0, 0, 0)
  return new Uint8Array(out)
}

function webp(chunks: [string, number[]][]) {
  const body = chunks.flatMap(([type, data]) => [...ascii(type), ...le32(data.length), ...data, ...(data.length & 1 ? [0] : [])])
  return new Uint8Array([...ascii('RIFF'), ...le32(body.length + 4), ...ascii('WEBP'), ...body])
}

describe('EXIF detection', () => {
  it('finds an APP1 Exif segment in a JPEG', () => {
    expect(hasExifBlock(jpeg([[0xe0, ascii('JFIF\0')], [0xe1, [...ascii('Exif'), 0, 0, 1, 2]]]), 'jpg')).toBe(true)
  })

  it('ignores the bytes "Exif" inside JPEG image data or an XMP segment', () => {
    expect(hasExifBlock(jpeg([[0xe1, ascii('http://ns.adobe.com/xap/1.0/ Exif')]], ascii('..Exif..')), 'jpg')).toBe(false)
  })

  it('finds an eXIf chunk in a PNG, but not the word inside image data', () => {
    expect(hasExifBlock(png([['IHDR', new Array(13).fill(0)], ['eXIf', [1, 2]], ['IDAT', [0]]]), 'png')).toBe(true)
    expect(hasExifBlock(png([['IHDR', new Array(13).fill(0)], ['IDAT', ascii('eXIf Exif')], ['IEND', []]]), 'png')).toBe(false)
  })

  it('reads the WebP extended-header flag and EXIF chunk', () => {
    expect(hasExifBlock(webp([['VP8X', [0x08, 0, 0, 0, 0, 0, 0, 0, 0, 0]]]), 'webp')).toBe(true)
    expect(hasExifBlock(webp([['VP8X', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], ['VP8 ', [1, 2, 3]], ['EXIF', [1]]]), 'webp')).toBe(true)
    expect(hasExifBlock(webp([['VP8 ', ascii('EXIF data?')]]), 'webp')).toBe(false)
  })

  it('reports no EXIF for formats that cannot carry it here', () => {
    expect(hasExifBlock(new Uint8Array(ascii('<svg>Exif</svg>')), 'svg')).toBe(false)
  })
})
