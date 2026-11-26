/**
 * Main-thread image input/output: reading files, rasterising SVG.
 * SVG needs the DOM's <img> element to render, which workers don't have.
 */
import { guessFormat, sniffFormat, type SourceFormat } from './formats'
import type { Pixels } from './metrics'

export class ImageLoadError extends Error {
  readonly code: 'unsupported' | 'tooLarge' | 'unreadable'
  constructor(code: 'unsupported' | 'tooLarge' | 'unreadable', message?: string) {
    super(message ?? code)
    this.code = code
  }
}

/** ~50 megapixels: beyond this, browsers run out of canvas memory. */
export const MAX_PIXELS = 50_000_000
export const MAX_SIDE = 8192
const DEFAULT_SVG_WIDTH = 1024

export async function detectFormat(file: File): Promise<SourceFormat | null> {
  const head = new Uint8Array(await file.slice(0, 512).arrayBuffer())
  return sniffFormat(head) ?? guessFormat(file.name, file.type)
}

/** Looks for an EXIF block (camera data, GPS, orientation) near the start of the file. */
export async function hasExif(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 128 * 1024).arrayBuffer())
  for (let i = 0; i < head.length - 4; i++) {
    if (head[i] === 0x45 && head[i + 1] === 0x78 && head[i + 2] === 0x69 && head[i + 3] === 0x66) {
      // "Exif" (JPEG/AVIF) or "eXIf"-style chunks are close enough for a yes/no flag
      return true
    }
    if (head[i] === 0x65 && head[i + 1] === 0x58 && head[i + 2] === 0x49 && head[i + 3] === 0x66) return true
  }
  return false
}

function checkSize(w: number, h: number) {
  if (w * h > MAX_PIXELS || w > MAX_SIDE * 2 || h > MAX_SIDE * 2) throw new ImageLoadError('tooLarge')
}

function canvas2d(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new ImageLoadError('unreadable')
  return ctx
}

/** Decode JPG/PNG/WebP/AVIF/GIF/BMP with the browser's own decoder (honours EXIF rotation). */
export async function decodeWithBrowser(file: Blob): Promise<Pixels> {
  const bmp = await createImageBitmap(file, {
    imageOrientation: 'from-image',
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  })
  try {
    checkSize(bmp.width, bmp.height)
    const ctx = canvas2d(bmp.width, bmp.height)
    ctx.drawImage(bmp, 0, 0)
    const img = ctx.getImageData(0, 0, bmp.width, bmp.height)
    return { data: img.data, width: img.width, height: img.height }
  } finally {
    bmp.close()
  }
}

// ---------------------------------------------------------------------------
// SVG
// ---------------------------------------------------------------------------

function parseLength(v: string | null): number | null {
  if (!v) return null
  const m = /^\s*([\d.]+)\s*(px)?\s*$/.exec(v)
  return m ? parseFloat(m[1]) : null
}

/** Intrinsic size of an SVG from width/height, falling back to its viewBox. */
export function svgSize(text: string): { width: number; height: number } {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = doc.documentElement
  if (!root || root.nodeName.toLowerCase() !== 'svg') throw new ImageLoadError('unreadable')
  const w = parseLength(root.getAttribute('width'))
  const h = parseLength(root.getAttribute('height'))
  const vb = root.getAttribute('viewBox')?.split(/[\s,]+/).map(Number)
  const vbw = vb && vb.length === 4 ? vb[2] : null
  const vbh = vb && vb.length === 4 ? vb[3] : null
  let width = w ?? vbw ?? DEFAULT_SVG_WIDTH
  let height = h ?? vbh ?? (vbw && vbh ? (width * vbh) / vbw : width)
  if (!w && h && vbw && vbh) width = (h * vbw) / vbh
  // Tiny icons (e.g. 24x24) are rendered at a useful size by default.
  if (Math.max(width, height) < 256) {
    const s = 512 / Math.max(width, height)
    width *= s
    height *= s
  }
  return { width: Math.round(width), height: Math.round(height) }
}

/**
 * Rasterise SVG markup at an exact pixel size. Width/height are written onto
 * the root element because Firefox refuses to draw SVGs without them.
 */
export async function rasterizeSvg(text: string, width: number, height: number): Promise<Pixels> {
  checkSize(width, height)
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = doc.documentElement
  if (!root.getAttribute('viewBox')) {
    const w0 = parseLength(root.getAttribute('width'))
    const h0 = parseLength(root.getAttribute('height'))
    if (w0 && h0) root.setAttribute('viewBox', `0 0 ${w0} ${h0}`)
  }
  root.setAttribute('width', String(width))
  root.setAttribute('height', String(height))
  root.setAttribute('preserveAspectRatio', 'none')
  const markup = new XMLSerializer().serializeToString(doc)
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    const ctx = canvas2d(width, height)
    ctx.drawImage(img, 0, 0, width, height)
    const data = ctx.getImageData(0, 0, width, height)
    return { data: data.data, width, height }
  } catch {
    throw new ImageLoadError('unreadable')
  } finally {
    URL.revokeObjectURL(url)
  }
}

// ---------------------------------------------------------------------------
// Drawing helpers for the UI
// ---------------------------------------------------------------------------

export function pixelsToCanvas(px: Pixels, canvas: HTMLCanvasElement) {
  canvas.width = px.width
  canvas.height = px.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0)
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
