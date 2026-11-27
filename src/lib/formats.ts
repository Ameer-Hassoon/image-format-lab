export type FormatId = 'jpg' | 'png' | 'webp' | 'avif' | 'svg'

export type Compression = 'lossy' | 'lossless' | 'both' | 'vector'

export interface FormatInfo {
  id: FormatId
  label: string
  ext: string
  mime: string
  /** Colour used for this format everywhere in the UI (charts, chips, tables). */
  color: string
  compression: Compression
  supportsAlpha: boolean
  /** Has a quality slider. */
  supportsQuality: boolean
  /** Can switch between lossy and lossless. */
  supportsLosslessToggle: boolean
}

export const FORMATS: Record<FormatId, FormatInfo> = {
  jpg: {
    id: 'jpg',
    label: 'JPG',
    ext: 'jpg',
    mime: 'image/jpeg',
    color: '#c4512a',
    compression: 'lossy',
    supportsAlpha: false,
    supportsQuality: true,
    supportsLosslessToggle: false,
  },
  png: {
    id: 'png',
    label: 'PNG',
    ext: 'png',
    mime: 'image/png',
    color: '#17806a',
    compression: 'lossless',
    supportsAlpha: true,
    supportsQuality: false,
    supportsLosslessToggle: false,
  },
  webp: {
    id: 'webp',
    label: 'WebP',
    ext: 'webp',
    mime: 'image/webp',
    color: '#2f5fcc',
    compression: 'both',
    supportsAlpha: true,
    supportsQuality: true,
    supportsLosslessToggle: true,
  },
  avif: {
    id: 'avif',
    label: 'AVIF',
    ext: 'avif',
    mime: 'image/avif',
    color: '#7445c0',
    compression: 'both',
    supportsAlpha: true,
    supportsQuality: true,
    supportsLosslessToggle: true,
  },
  svg: {
    id: 'svg',
    label: 'SVG',
    ext: 'svg',
    mime: 'image/svg+xml',
    color: '#a8740c',
    compression: 'vector',
    supportsAlpha: true,
    supportsQuality: false,
    supportsLosslessToggle: false,
  },
}

export const FORMAT_ORDER: FormatId[] = ['jpg', 'png', 'webp', 'avif', 'svg']
export const RASTER_FORMATS: FormatId[] = ['jpg', 'png', 'webp', 'avif']

/** Formats we can read but not write. Decoded by the browser. */
export type InputOnlyFormat = 'gif' | 'bmp'
export type SourceFormat = FormatId | InputOnlyFormat

const MIME_TO_FORMAT: Record<string, SourceFormat> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/pjpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
}

const EXT_TO_FORMAT: Record<string, SourceFormat> = {
  jpg: 'jpg',
  jpeg: 'jpg',
  jfif: 'jpg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
  svg: 'svg',
  gif: 'gif',
  bmp: 'bmp',
}

/** Identify a file by its magic bytes, which is more reliable than the name. */
export function sniffFormat(head: Uint8Array): SourceFormat | null {
  const b = head
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to))
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  if (ascii(4, 8) === 'ftyp' && /avi[fs]/.test(ascii(8, 12))) return 'avif'
  if (ascii(0, 3) === 'GIF') return 'gif'
  if (ascii(0, 2) === 'BM') return 'bmp'
  const text = new TextDecoder().decode(b.subarray(0, 512)).trimStart().toLowerCase()
  if (text.startsWith('<svg') || (text.startsWith('<?xml') && text.includes('<svg'))) return 'svg'
  return null
}

export function guessFormat(name: string, mime: string): SourceFormat | null {
  if (MIME_TO_FORMAT[mime]) return MIME_TO_FORMAT[mime]
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  return EXT_TO_FORMAT[ext] ?? null
}

export function formatLabel(f: SourceFormat): string {
  return f in FORMATS ? FORMATS[f as FormatId].label : f.toUpperCase()
}

export function outputFileName(inputName: string, format: FormatId): string {
  const base = inputName.replace(/\.[^.]+$/, '') || 'image'
  return `${base}.${FORMATS[format].ext}`
}

/** Output file names, with a number added when two inputs share a name. */
export function uniqueNames(names: string[]): string[] {
  const used = new Map<string, number>()
  return names.map((name) => {
    const n = used.get(name) ?? 0
    used.set(name, n + 1)
    if (n === 0) return name
    const dot = name.lastIndexOf('.')
    return dot > 0 ? `${name.slice(0, dot)}-${n + 1}${name.slice(dot)}` : `${name}-${n + 1}`
  })
}
