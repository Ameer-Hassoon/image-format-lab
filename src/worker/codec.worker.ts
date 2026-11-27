/// <reference lib="webworker" />
/**
 * All heavy work runs here so the page never freezes:
 * resizing, encoding (WebAssembly codecs), decoding, vector tracing and metrics.
 */
import * as Comlink from 'comlink'
import decodeAvif from '@jsquash/avif/decode'
import encodeAvif from '@jsquash/avif/encode'
import decodeJpeg from '@jsquash/jpeg/decode'
import encodeJpeg from '@jsquash/jpeg/encode'
import optimisePng from '@jsquash/oxipng/optimise'
import decodePng from '@jsquash/png/decode'
import decodeWebp from '@jsquash/webp/decode'
import encodeWebp from '@jsquash/webp/encode'
import ImageTracer from 'imagetracerjs'
import type { FormatId } from '../lib/formats'
import {
  colorStats,
  differenceMap,
  errorStats,
  flatten,
  hasTransparency,
  histogram,
  msSsim,
  ssim,
  ssimMapImage,
  uniqueColors,
  type Pixels,
  type Rgb,
} from '../lib/metrics'
import type { AnalysisResult, EncodeParams, EncodeResult, ScoreResult, SvgDetail } from '../lib/types'

const toImageData = (px: Pixels) => new ImageData(new Uint8ClampedArray(px.data), px.width, px.height)
const fromImageData = (img: ImageData): Pixels => ({ data: img.data, width: img.width, height: img.height })

function transferPixels(px: Pixels): Pixels {
  return Comlink.transfer(px, [px.data.buffer as ArrayBuffer])
}

/** Resize with the browser's high-quality smoothing on an OffscreenCanvas. */
function resize(src: Pixels, width: number, height: number): Pixels {
  if (src.width === width && src.height === height) return src
  const from = new OffscreenCanvas(src.width, src.height)
  from.getContext('2d')!.putImageData(toImageData(src), 0, 0)
  // Large reductions in one step alias badly; halve repeatedly first.
  let canvas: OffscreenCanvas = from
  while (canvas.width / 2 >= width && canvas.height / 2 >= height) {
    const half = new OffscreenCanvas(Math.round(canvas.width / 2), Math.round(canvas.height / 2))
    const hctx = half.getContext('2d')!
    hctx.imageSmoothingQuality = 'high'
    hctx.drawImage(canvas, 0, 0, half.width, half.height)
    canvas = half
  }
  const to = new OffscreenCanvas(width, height)
  const ctx = to.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(canvas, 0, 0, width, height)
  return fromImageData(ctx.getImageData(0, 0, width, height))
}

function grayscale(px: Pixels): Pixels {
  const d = new Uint8ClampedArray(px.data)
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
    d[i] = d[i + 1] = d[i + 2] = y
  }
  return { ...px, data: d }
}

const SVG_DETAIL: Record<SvgDetail, { ltres: number; qtres: number; pathomit: number }> = {
  low: { ltres: 2, qtres: 2, pathomit: 16 },
  medium: { ltres: 1, qtres: 1, pathomit: 8 },
  high: { ltres: 0.5, qtres: 0.5, pathomit: 2 },
}

/** Tracing is O(pixels x colours), so large images are traced at most this big. */
const MAX_TRACE = 1000

function traceToSvg(px: Pixels, colors: number, detail: SvgDetail) {
  const scale = Math.min(1, MAX_TRACE / Math.max(px.width, px.height))
  const tw = Math.max(1, Math.round(px.width * scale))
  const th = Math.max(1, Math.round(px.height * scale))
  const input = scale < 1 ? resize(px, tw, th) : px
  let svg: string = ImageTracer.imagedataToSVG(toImageData(input), {
    ...SVG_DETAIL[detail],
    numberofcolors: colors,
    colorsampling: 2,
    colorquantcycles: 3,
    roundcoords: 1,
    scale: px.width / tw,
    strokewidth: 1,
    viewbox: false,
    desc: false,
  })
  // Add a viewBox so the file scales cleanly wherever it is used.
  svg = svg.replace('<svg ', `<svg viewBox="0 0 ${px.width} ${px.height}" `)
  return { svg, tracedAt: scale < 1 ? { width: tw, height: th } : undefined }
}

const EFFORT = {
  webpMethod: { fast: 2, balanced: 4, max: 6 },
  avifSpeed: { fast: 9, balanced: 6, max: 3 },
  pngLevel: { fast: 1, balanced: 2, max: 4 },
} as const

async function encode(px: Pixels, p: EncodeParams): Promise<EncodeResult> {
  const t0 = performance.now()
  let bytes: ArrayBuffer
  let tracedAt: EncodeResult['tracedAt']
  switch (p.format) {
    case 'jpg': {
      // JPEG has no alpha channel, so composite onto the chosen background first.
      const flat = flatten(px, p.background)
      bytes = await encodeJpeg(toImageData(flat), {
        quality: p.quality,
        progressive: true,
        optimize_coding: true,
        auto_subsample: false,
        chroma_subsample: p.chroma === '444' ? 1 : 2,
      })
      break
    }
    case 'png':
      bytes = await optimisePng(toImageData(px), { level: EFFORT.pngLevel[p.effort], interlace: false, optimiseAlpha: true })
      break
    case 'webp':
      bytes = await encodeWebp(toImageData(px), {
        quality: p.lossless ? 100 : p.quality,
        lossless: p.lossless ? 1 : 0,
        method: EFFORT.webpMethod[p.effort],
        exact: p.lossless ? 1 : 0,
      })
      break
    case 'avif':
      bytes = await encodeAvif(
        toImageData(px),
        p.lossless
          ? { lossless: true, speed: EFFORT.avifSpeed[p.effort] }
          : { quality: p.quality, speed: EFFORT.avifSpeed[p.effort], subsample: p.chroma === '444' ? 3 : 1 },
      )
      break
    case 'svg': {
      const r = traceToSvg(px, p.svgColors, p.svgDetail)
      bytes = new TextEncoder().encode(r.svg).buffer as ArrayBuffer
      tracedAt = r.tracedAt
      break
    }
  }
  const ms = performance.now() - t0
  return Comlink.transfer({ bytes, ms, tracedAt }, [bytes])
}

async function decode(bytes: ArrayBuffer, format: Exclude<FormatId, 'svg'>): Promise<{ pixels: Pixels; ms: number }> {
  const t0 = performance.now()
  let img: ImageData | null
  switch (format) {
    case 'jpg':
      img = await decodeJpeg(bytes)
      break
    case 'png':
      img = await decodePng(bytes)
      break
    case 'webp':
      img = await decodeWebp(bytes)
      break
    case 'avif':
      img = await decodeAvif(bytes)
      break
  }
  if (!img) throw new Error(`Could not decode ${format}`)
  const pixels = fromImageData(img)
  return Comlink.transfer({ pixels, ms: performance.now() - t0 }, [pixels.data.buffer as ArrayBuffer])
}

/**
 * Compare the prepared reference with the decoded output.
 * Both are composited over the same background first, so the numbers measure
 * compression loss only, not transparency handling.
 */
function analyze(ref: Pixels, out: Pixels, bg: Rgb, visuals: boolean): AnalysisResult {
  const t0 = performance.now()
  const a = flatReference(bg)
  const b = flatten(out, bg)
  const s = ssim(a, b)
  const result: AnalysisResult = {
    error: errorStats(a, b),
    ssim: s.ssim,
    ssimDownsample: s.downsample,
    color: colorStats(a, b),
    histRef: histogram(a),
    histOut: histogram(b),
    refInfo: { uniqueColors: uniqueColors(ref), hasAlpha: hasTransparency(ref) },
    outInfo: { uniqueColors: uniqueColors(out), hasAlpha: hasTransparency(out) },
    ms: 0,
  }
  const transfers: ArrayBuffer[] = []
  if (visuals) {
    result.msSsim = msSsim(a, b).value
    result.diffMap = differenceMap(a, b)
    result.ssimMap = ssimMapImage(s)
    transfers.push(result.diffMap.data.buffer as ArrayBuffer, result.ssimMap.data.buffer as ArrayBuffer)
  }
  result.ms = performance.now() - t0
  return Comlink.transfer(result, transfers)
}

/**
 * The prepared image is kept inside the worker so it is not copied across
 * threads for every encode and every measurement.
 */
let reference: Pixels | null = null

function requireReference(): Pixels {
  if (!reference) throw new Error('No reference image set')
  return reference
}

/**
 * The reference composited over the background, cached: the comparison, the
 * quality curve and the benchmark measure many encodes against the same one.
 */
let flatCache: { ref: Pixels; key: string; flat: Pixels } | null = null

function flatReference(bg: Rgb): Pixels {
  const ref = requireReference()
  const key = `${bg.r},${bg.g},${bg.b}`
  if (!flatCache || flatCache.ref !== ref || flatCache.key !== key) flatCache = { ref, key, flat: flatten(ref, bg) }
  return flatCache.flat
}

/** PSNR and SSIM only: what the background jobs need, without colour statistics or maps. */
function score(out: Pixels, bg: Rgb): ScoreResult {
  const t0 = performance.now()
  const a = flatReference(bg)
  const b = flatten(out, bg)
  const e = errorStats(a, b)
  return { psnr: e.psnr, mse: e.mse, ssim: ssim(a, b).ssim, ms: performance.now() - t0 }
}

const api = {
  /** Resize and colour-convert the source, keep it as the reference, return a copy. */
  prepare(src: Pixels, width: number, height: number, toGray: boolean): Pixels {
    let px = resize(src, width, height)
    if (toGray) px = grayscale(px)
    reference = px === src ? { ...src, data: new Uint8ClampedArray(src.data) } : px
    return transferPixels({ ...reference, data: new Uint8ClampedArray(reference.data) })
  },
  setReference(px: Pixels) {
    reference = px
  },
  encodeReference(p: EncodeParams) {
    return encode(requireReference(), p)
  },
  analyzeAgainstReference(out: Pixels, bg: Rgb, visuals: boolean) {
    return analyze(requireReference(), out, bg, visuals)
  },
  scoreAgainstReference(out: Pixels, bg: Rgb) {
    return score(out, bg)
  },
  /** Fallback decoder for sources the browser cannot read itself. */
  decodeSource(bytes: ArrayBuffer, format: Exclude<FormatId, 'svg'>) {
    return decode(bytes, format)
  },
  decode,
}

export type CodecApi = typeof api

Comlink.expose(api)
