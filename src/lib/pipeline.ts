/**
 * The conversion pipeline, step by step:
 *   1. decode the source file into pixels
 *   2. prepare: resize / grayscale  -> the "reference" image
 *   3. encode the reference into the target format
 *   4. decode the new file back into pixels
 *   5. measure: compare reference and decoded output
 */
import type { Codec } from '../worker/client'
import type { CodecPool } from '../worker/pool'
import { FORMATS, RASTER_FORMATS, type FormatId, type SourceFormat } from './formats'
import { ImageLoadError, decodeWithBrowser, detectFormat, hasExif, rasterizeSvg, svgSize } from './imageio'
import type { Pixels, Rgb } from './metrics'
import { searchQuality } from './search'
import type { AnalysisResult, ConvertSettings, EncodeParams } from './types'

export interface SourceImage {
  file: File
  name: string
  format: SourceFormat
  bytes: number
  width: number
  height: number
  pixels: Pixels
  svgText?: string
  hasExif: boolean
  /** Object URL of the original file, for display. */
  url: string
  decodeMs: number
}

export async function loadSource(file: File, codec: Codec): Promise<SourceImage> {
  const format = await detectFormat(file)
  if (!format) throw new ImageLoadError('unsupported')
  const t0 = performance.now()
  let pixels: Pixels
  let svgText: string | undefined
  if (format === 'svg') {
    svgText = await file.text()
    const { width, height } = svgSize(svgText)
    pixels = await rasterizeSvg(svgText, width, height)
  } else {
    try {
      pixels = await decodeWithBrowser(file)
    } catch (err) {
      if (err instanceof ImageLoadError) throw err
      // Older browsers may not decode AVIF/WebP natively: use the WebAssembly decoder.
      if (format === 'gif' || format === 'bmp') throw new ImageLoadError('unreadable')
      try {
        const r = await codec.api.decodeSource(await file.arrayBuffer(), format)
        pixels = r.pixels
      } catch {
        throw new ImageLoadError('unreadable')
      }
    }
  }
  return {
    file,
    name: file.name || `image.${format}`,
    format,
    bytes: file.size,
    width: pixels.width,
    height: pixels.height,
    pixels,
    svgText,
    hasExif: await hasExif(file, format),
    url: URL.createObjectURL(file),
    decodeMs: performance.now() - t0,
  }
}

export function hexToRgb(hex: string): Rgb {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex)
  if (!m) return { r: 255, g: 255, b: 255 }
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) }
}

export function encodeParams(s: ConvertSettings, format: FormatId = s.format): EncodeParams {
  return {
    format,
    quality: s.quality,
    lossless: FORMATS[format].supportsLosslessToggle ? s.lossless : format === 'png',
    effort: s.effort,
    chroma: s.chroma,
    background: hexToRgb(s.background),
    svgColors: s.svgColors,
    svgDetail: s.svgDetail,
  }
}

/**
 * Builds the reference image inside the codec worker and returns a copy.
 * SVG sources are re-rendered at the target size so they stay sharp.
 */
export async function prepareReference(source: SourceImage, s: ConvertSettings, codec: Codec): Promise<{ ref: Pixels; ms: number }> {
  const t0 = performance.now()
  let ref: Pixels
  if (source.svgText) {
    const raster =
      s.width === source.width && s.height === source.height
        ? source.pixels
        : await rasterizeSvg(source.svgText, s.width, s.height)
    ref = await codec.api.prepare(raster, s.width, s.height, s.grayscale)
  } else {
    ref = await codec.api.prepare(source.pixels, s.width, s.height, s.grayscale)
  }
  return { ref, ms: performance.now() - t0 }
}

export interface Measured {
  format: FormatId
  params: EncodeParams
  blob: Blob
  bytes: number
  width: number
  height: number
  out: Pixels
  analysis: AnalysisResult
  timings: { encode: number; decode: number; analyze: number }
  tracedAt?: { width: number; height: number }
}

/** Encode the worker's reference and decode the result back to pixels. */
async function encodeAndDecode(ref: Pixels, params: EncodeParams, codec: Codec) {
  const enc = await codec.api.encodeReference(params)
  const blob = new Blob([enc.bytes], { type: FORMATS[params.format].mime })
  let out: Pixels
  let decodeMs: number
  if (params.format === 'svg') {
    const t0 = performance.now()
    out = await rasterizeSvg(new TextDecoder().decode(enc.bytes), ref.width, ref.height)
    decodeMs = performance.now() - t0
  } else {
    const r = await codec.api.decode(enc.bytes, params.format)
    out = r.pixels
    decodeMs = r.ms
  }
  return { enc, blob, out, decodeMs }
}

/** Encode the worker's reference, decode the result and run the full analysis. */
export async function encodeAndMeasure(
  ref: Pixels,
  params: EncodeParams,
  codec: Codec,
  opts: { visuals: boolean },
): Promise<Measured> {
  const { enc, blob, out, decodeMs } = await encodeAndDecode(ref, params, codec)
  const analysis = await codec.api.analyzeAgainstReference(out, params.background, opts.visuals)
  return {
    format: params.format,
    params,
    blob,
    bytes: blob.size,
    width: out.width,
    height: out.height,
    out,
    analysis,
    timings: { encode: enc.ms, decode: decodeMs, analyze: analysis.ms },
    tracedAt: enc.tracedAt,
  }
}

export interface Scored {
  format: FormatId
  blob: Blob
  bytes: number
  width: number
  height: number
  psnr: number
  ssim: number
  encodeMs: number
}

/**
 * Encode, decode and measure only size, PSNR and SSIM. The background jobs
 * (format comparison, quality curve, search, batch, benchmark) use this; it
 * skips the colour statistics and maps, which cost far more than SSIM.
 */
export async function encodeAndScore(ref: Pixels, params: EncodeParams, codec: Codec): Promise<Scored> {
  const { enc, blob, out } = await encodeAndDecode(ref, params, codec)
  const s = await codec.api.scoreAgainstReference(out, params.background)
  return { format: params.format, blob, bytes: blob.size, width: out.width, height: out.height, psnr: s.psnr, ssim: s.ssim, encodeMs: enc.ms }
}

export interface Conversion extends Measured {
  id: number
  settings: ConvertSettings
  ref: Pixels
  url: string
  prepareMs: number
  totalMs: number
}

let nextId = 1

export async function convert(source: SourceImage, settings: ConvertSettings, codec: Codec): Promise<Conversion> {
  const t0 = performance.now()
  const { ref, ms: prepareMs } = await prepareReference(source, settings, codec)
  const m = await encodeAndMeasure(ref, encodeParams(settings), codec, { visuals: true })
  return {
    ...m,
    id: nextId++,
    settings,
    ref,
    url: URL.createObjectURL(m.blob),
    prepareMs,
    totalMs: performance.now() - t0,
  }
}

// ---------------------------------------------------------------------------
// Background analysis: every format, and quality vs size
// ---------------------------------------------------------------------------

export interface CompareRow {
  format: FormatId
  bytes: number
  psnr: number
  ssim: number
  encodeMs: number
  blob: Blob
}

export type SvgSkipReason = 'tooManyColors' | null

/** Vector tracing only makes sense for flat graphics; photos turn into huge files. */
export function svgSkipReason(uniqueColorCount: number, sourceFormat: SourceFormat): SvgSkipReason {
  if (sourceFormat === 'svg') return null
  return uniqueColorCount > 4096 ? 'tooManyColors' : null
}

/** Give every worker in the pool its own copy of the reference image. */
export async function shareReference(pool: CodecPool, ref: Pixels): Promise<void> {
  await Promise.all(pool.codecs.map((c) => c.api.setReference(ref)))
}

export async function compareAllFormats(
  ref: Pixels,
  settings: ConvertSettings,
  pool: CodecPool,
  includeSvg: boolean,
  onRow: (row: CompareRow) => void,
): Promise<CompareRow[]> {
  await shareReference(pool, ref)
  const formats: FormatId[] = includeSvg ? [...RASTER_FORMATS, 'svg'] : RASTER_FORMATS
  return pool.map(
    formats,
    async (format, codec) => {
      // Same quality for all lossy formats, lossless only where it is the only option.
      const params = { ...encodeParams(settings, format), lossless: format === 'png' }
      const m = await encodeAndScore(ref, params, codec)
      return { format, bytes: m.bytes, psnr: m.psnr, ssim: m.ssim, encodeMs: m.encodeMs, blob: m.blob }
    },
    onRow,
  )
}

export interface CurvePoint {
  format: FormatId
  quality: number
  bpp: number
  bytes: number
  ssim: number
  psnr: number
}

export const CURVE_QUALITIES = [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100]
export const CURVE_FORMATS: FormatId[] = ['jpg', 'webp', 'avif']
/** The curve needs ~33 encodes, so it runs on a smaller copy of the image. */
export const CURVE_MAX_SIDE = 640

export async function qualityCurve(
  ref: Pixels,
  settings: ConvertSettings,
  pool: CodecPool,
  onPoint: (p: CurvePoint) => void,
): Promise<{ width: number; height: number }> {
  const s = Math.min(1, CURVE_MAX_SIDE / Math.max(ref.width, ref.height))
  const w = Math.max(1, Math.round(ref.width * s))
  const h = Math.max(1, Math.round(ref.height * s))
  const small = await pool.codecs[0].api.prepare(ref, w, h, false)
  await shareReference(pool, small)
  const fast = { ...settings, effort: 'fast' as const }
  const jobs: { format: FormatId; quality: number; lossless: boolean }[] = []
  for (const quality of CURVE_QUALITIES) for (const format of CURVE_FORMATS) jobs.push({ format, quality, lossless: false })
  // PNG has no quality setting: it appears as a single lossless point.
  jobs.push({ format: 'png', quality: 100, lossless: true })
  await pool.map(
    jobs,
    async ({ format, quality, lossless }, codec) => {
      const params = { ...encodeParams({ ...fast, quality }, format), lossless }
      const m = await encodeAndScore(small, params, codec)
      return { format, quality, bytes: m.bytes, bpp: (m.bytes * 8) / (w * h), ssim: m.ssim, psnr: m.psnr } satisfies CurvePoint
    },
    onPoint,
  )
  return { width: w, height: h }
}

// ---------------------------------------------------------------------------
// Target search: the smallest file that meets a quality or size goal
// ---------------------------------------------------------------------------

export type SearchTarget = { kind: 'ssim'; value: number } | { kind: 'size'; bytes: number }

export interface SearchStep {
  quality: number
  bytes: number
  ssim: number
  /** Whether this quality setting meets the target. */
  ok: boolean
}

export interface SearchResult {
  /** The chosen quality setting, or null when no setting meets the target. */
  quality: number | null
  steps: SearchStep[]
}

/**
 * Binary search over the quality setting (1-100). Higher quality gives a
 * larger file and higher SSIM, so each test halves the remaining range and
 * about seven encodes find the answer instead of a hundred.
 *
 * - SSIM target: the lowest quality whose SSIM reaches the target.
 * - Size target: the highest quality whose file fits in the budget.
 */
export async function findQuality(
  ref: Pixels,
  settings: ConvertSettings,
  codec: Codec,
  target: SearchTarget,
  onStep: (step: SearchStep) => void,
): Promise<SearchResult> {
  await codec.api.setReference(ref)
  const steps: SearchStep[] = []
  const cache = new Map<number, SearchStep>()
  const test = async (quality: number) => {
    const hit = cache.get(quality)
    if (hit) return hit
    const params = { ...encodeParams({ ...settings, quality }), lossless: false }
    const m = await encodeAndScore(ref, params, codec)
    const ok = target.kind === 'ssim' ? m.ssim >= target.value : m.bytes <= target.bytes
    const step = { quality, bytes: m.bytes, ssim: m.ssim, ok }
    cache.set(quality, step)
    steps.push(step)
    onStep(step)
    return step
  }

  const quality = await searchQuality(async (q) => (await test(q)).ok, target.kind === 'ssim' ? 'lowest' : 'highest')
  return { quality, steps }
}
