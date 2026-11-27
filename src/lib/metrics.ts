/**
 * Image quality metrics, implemented from first principles.
 *
 * All functions take plain RGBA pixel buffers so they run the same in the
 * browser, in a Web Worker and in Node (unit tests).
 *
 * References
 * - PSNR / MSE: standard definitions, peak value MAX = 255 for 8-bit images.
 * - SSIM: Z. Wang, A. C. Bovik, H. R. Sheikh, E. P. Simoncelli,
 *   "Image quality assessment: from error visibility to structural similarity",
 *   IEEE Trans. Image Processing, 13(4), 2004.
 *   Uses an 11x11 Gaussian window (sigma = 1.5), K1 = 0.01, K2 = 0.03, and the
 *   automatic downsampling step from the authors' reference implementation.
 * - MS-SSIM: Z. Wang, E. P. Simoncelli, A. C. Bovik, "Multiscale structural
 *   similarity for image quality assessment", Asilomar Conference on Signals,
 *   Systems and Computers, 2003. Five scales with the published weights.
 * - Delta E: CIE 1976 colour difference in CIELAB (D65 white point).
 * - YCbCr: ITU-T T.871 (JFIF), the full-range conversion JPEG uses.
 */

export interface Pixels {
  data: Uint8ClampedArray
  width: number
  height: number
}

export interface Rgb {
  r: number
  g: number
  b: number
}

const MAX = 255

// ---------------------------------------------------------------------------
// Preparation
// ---------------------------------------------------------------------------

/**
 * Composite an image over a solid background so it becomes fully opaque.
 * Metrics compare what a viewer would see, so transparent pixels are compared
 * against the same background in both images.
 */
export function flatten(px: Pixels, bg: Rgb): Pixels {
  const src = px.data
  const out = new Uint8ClampedArray(src.length)
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3] / 255
    out[i] = src[i] * a + bg.r * (1 - a)
    out[i + 1] = src[i + 1] * a + bg.g * (1 - a)
    out[i + 2] = src[i + 2] * a + bg.b * (1 - a)
    out[i + 3] = 255
  }
  return { data: out, width: px.width, height: px.height }
}

/** Rec. 601 luma, the same weighting JPEG uses for its Y channel. */
export function luma(px: Pixels): Float32Array {
  const d = px.data
  const n = px.width * px.height
  const y = new Float32Array(n)
  for (let i = 0, p = 0; p < n; i += 4, p++) {
    y[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
  }
  return y
}

export function hasTransparency(px: Pixels): boolean {
  const d = px.data
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true
  return false
}

/** Counts distinct RGB colours with a 2^24-bit set (2 MB), ignoring alpha. */
export function uniqueColors(px: Pixels): number {
  const seen = new Uint8Array(1 << 21)
  const d = px.data
  let count = 0
  for (let i = 0; i < d.length; i += 4) {
    const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]
    const byte = key >> 3
    const bit = 1 << (key & 7)
    if ((seen[byte] & bit) === 0) {
      seen[byte] |= bit
      count++
    }
  }
  return count
}

// ---------------------------------------------------------------------------
// Pixel error: MSE and PSNR
// ---------------------------------------------------------------------------

export interface ErrorStats {
  /** Mean squared error over R, G and B. */
  mse: number
  mseR: number
  mseG: number
  mseB: number
  /** Peak signal-to-noise ratio in dB. Infinity when the images are identical. */
  psnr: number
  psnrR: number
  psnrG: number
  psnrB: number
  /** Largest absolute difference on any channel (0-255). */
  maxError: number
  /** Share of pixels where any channel changed at all. */
  changedRatio: number
  /** Share of pixels where some channel moved by more than 10 levels. */
  visibleChangeRatio: number
}

export function psnrFromMse(mse: number): number {
  return mse === 0 ? Infinity : 10 * Math.log10((MAX * MAX) / mse)
}

export function errorStats(a: Pixels, b: Pixels): ErrorStats {
  assertSameSize(a, b)
  const da = a.data
  const db = b.data
  const n = a.width * a.height
  let sr = 0
  let sg = 0
  let sb = 0
  let maxError = 0
  let changed = 0
  let visible = 0
  for (let i = 0; i < da.length; i += 4) {
    const er = da[i] - db[i]
    const eg = da[i + 1] - db[i + 1]
    const eb = da[i + 2] - db[i + 2]
    sr += er * er
    sg += eg * eg
    sb += eb * eb
    const m = Math.max(Math.abs(er), Math.abs(eg), Math.abs(eb))
    if (m > 0) changed++
    if (m > 10) visible++
    if (m > maxError) maxError = m
  }
  const mseR = sr / n
  const mseG = sg / n
  const mseB = sb / n
  const mse = (sr + sg + sb) / (3 * n)
  return {
    mse,
    mseR,
    mseG,
    mseB,
    psnr: psnrFromMse(mse),
    psnrR: psnrFromMse(mseR),
    psnrG: psnrFromMse(mseG),
    psnrB: psnrFromMse(mseB),
    maxError,
    changedRatio: changed / n,
    visibleChangeRatio: visible / n,
  }
}

// ---------------------------------------------------------------------------
// SSIM
// ---------------------------------------------------------------------------

export interface SsimResult {
  /** Mean SSIM, 1 means structurally identical. */
  ssim: number
  /** Local SSIM values, one per window position. */
  map: Float32Array
  mapWidth: number
  mapHeight: number
  /** Downsampling factor applied before measuring. */
  downsample: number
}

const K1 = 0.01
const K2 = 0.03
const C1 = (K1 * MAX) ** 2
const C2 = (K2 * MAX) ** 2
const WINDOW = 11
const SIGMA = 1.5

function gaussianKernel(size: number, sigma: number): Float32Array {
  const k = new Float32Array(size)
  const mid = (size - 1) / 2
  let sum = 0
  for (let i = 0; i < size; i++) {
    k[i] = Math.exp(-((i - mid) ** 2) / (2 * sigma * sigma))
    sum += k[i]
  }
  for (let i = 0; i < size; i++) k[i] /= sum
  return k
}

const KERNEL = gaussianKernel(WINDOW, SIGMA)

/** Average-pool by an integer factor (what the reference SSIM code does for large images). */
function downsampleLuma(y: Float32Array, w: number, h: number, f: number) {
  if (f === 1) return { y, w, h }
  const nw = Math.floor(w / f)
  const nh = Math.floor(h / f)
  const out = new Float32Array(nw * nh)
  const area = f * f
  for (let oy = 0; oy < nh; oy++) {
    for (let ox = 0; ox < nw; ox++) {
      let s = 0
      for (let dy = 0; dy < f; dy++) {
        const row = (oy * f + dy) * w + ox * f
        for (let dx = 0; dx < f; dx++) s += y[row + dx]
      }
      out[oy * nw + ox] = s / area
    }
  }
  return { y: out, w: nw, h: nh }
}

/**
 * Separable Gaussian filter in "valid" mode: the output only contains window
 * positions that fit entirely inside the image, size (w-10) x (h-10).
 */
function filterValid(src: Float32Array, w: number, h: number): Float32Array {
  const ow = w - WINDOW + 1
  const oh = h - WINDOW + 1
  const tmp = new Float32Array(ow * h)
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < ow; x++) {
      let s = 0
      for (let k = 0; k < WINDOW; k++) s += src[row + x + k] * KERNEL[k]
      tmp[y * ow + x] = s
    }
  }
  const out = new Float32Array(ow * oh)
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      let s = 0
      for (let k = 0; k < WINDOW; k++) s += tmp[(y + k) * ow + x] * KERNEL[k]
      out[y * ow + x] = s
    }
  }
  return out
}

/** SSIM for images too small for an 11x11 window: one window over the whole image. */
function globalSsim(x: Float32Array, y: Float32Array): number {
  const n = x.length
  let mx = 0
  let my = 0
  for (let i = 0; i < n; i++) {
    mx += x[i]
    my += y[i]
  }
  mx /= n
  my /= n
  let vx = 0
  let vy = 0
  let cxy = 0
  for (let i = 0; i < n; i++) {
    vx += (x[i] - mx) ** 2
    vy += (y[i] - my) ** 2
    cxy += (x[i] - mx) * (y[i] - my)
  }
  const d = Math.max(1, n - 1)
  vx /= d
  vy /= d
  cxy /= d
  return ((2 * mx * my + C1) * (2 * cxy + C2)) / ((mx * mx + my * my + C1) * (vx + vy + C2))
}

export function ssim(a: Pixels, b: Pixels): SsimResult {
  assertSameSize(a, b)
  const f = Math.max(1, Math.round(Math.min(a.width, a.height) / 256))
  const A = downsampleLuma(luma(a), a.width, a.height, f)
  const B = downsampleLuma(luma(b), b.width, b.height, f)
  const { w, h } = A

  if (w < WINDOW || h < WINDOW) {
    const v = globalSsim(A.y, B.y)
    return { ssim: v, map: Float32Array.of(v), mapWidth: 1, mapHeight: 1, downsample: f }
  }

  const n = w * h
  const xx = new Float32Array(n)
  const yy = new Float32Array(n)
  const xy = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    xx[i] = A.y[i] * A.y[i]
    yy[i] = B.y[i] * B.y[i]
    xy[i] = A.y[i] * B.y[i]
  }

  const mu1 = filterValid(A.y, w, h)
  const mu2 = filterValid(B.y, w, h)
  const s11 = filterValid(xx, w, h)
  const s22 = filterValid(yy, w, h)
  const s12 = filterValid(xy, w, h)

  const m = mu1.length
  const map = new Float32Array(m)
  let total = 0
  for (let i = 0; i < m; i++) {
    const m1 = mu1[i]
    const m2 = mu2[i]
    const m1sq = m1 * m1
    const m2sq = m2 * m2
    const m12 = m1 * m2
    const sigma1 = s11[i] - m1sq
    const sigma2 = s22[i] - m2sq
    const sigma12 = s12[i] - m12
    const v = ((2 * m12 + C1) * (2 * sigma12 + C2)) / ((m1sq + m2sq + C1) * (sigma1 + sigma2 + C2))
    map[i] = v
    total += v
  }

  return {
    ssim: total / m,
    map,
    mapWidth: w - WINDOW + 1,
    mapHeight: h - WINDOW + 1,
    downsample: f,
  }
}

// ---------------------------------------------------------------------------
// MS-SSIM (multi-scale SSIM)
// ---------------------------------------------------------------------------

/** Scale weights from Wang et al. 2003, finest scale first. */
export const MS_SSIM_WEIGHTS = [0.0448, 0.2856, 0.3001, 0.2363, 0.1333]

/** Mean luminance term l and contrast-structure term cs over all window positions. */
function ssimTerms(x: Float32Array, y: Float32Array, w: number, h: number): { l: number; cs: number } {
  const n = w * h
  const xx = new Float32Array(n)
  const yy = new Float32Array(n)
  const xy = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    xx[i] = x[i] * x[i]
    yy[i] = y[i] * y[i]
    xy[i] = x[i] * y[i]
  }
  const mu1 = filterValid(x, w, h)
  const mu2 = filterValid(y, w, h)
  const s11 = filterValid(xx, w, h)
  const s22 = filterValid(yy, w, h)
  const s12 = filterValid(xy, w, h)
  let l = 0
  let cs = 0
  const m = mu1.length
  for (let i = 0; i < m; i++) {
    const m1 = mu1[i]
    const m2 = mu2[i]
    const v1 = s11[i] - m1 * m1
    const v2 = s22[i] - m2 * m2
    const c12 = s12[i] - m1 * m2
    l += (2 * m1 * m2 + C1) / (m1 * m1 + m2 * m2 + C1)
    cs += (2 * c12 + C2) / (v1 + v2 + C2)
  }
  return { l: l / m, cs: cs / m }
}

/**
 * Multi-scale SSIM. The image is compared at five scales, halving the size
 * each time; coarse scales capture overall structure, fine scales detail.
 * Small images use fewer scales, with the remaining weights renormalised.
 */
export function msSsim(a: Pixels, b: Pixels): { value: number; scales: number } {
  assertSameSize(a, b)
  let x = luma(a)
  let y = luma(b)
  let w = a.width
  let h = a.height
  let scales = MS_SSIM_WEIGHTS.length
  while (scales > 1 && Math.min(w, h) / 2 ** (scales - 1) < WINDOW) scales--
  if (Math.min(w, h) < WINDOW) return { value: globalSsim(x, y), scales: 1 }
  const weights = MS_SSIM_WEIGHTS.slice(0, scales)
  const total = weights.reduce((s, v) => s + v, 0)
  let value = 1
  for (let j = 0; j < scales; j++) {
    const { l, cs } = ssimTerms(x, y, w, h)
    const wj = weights[j] / total
    // Negative contrast-structure (inverted detail) counts as no similarity.
    value *= Math.max(0, j === scales - 1 ? l * cs : cs) ** wj
    if (j < scales - 1) {
      const dx = downsampleLuma(x, w, h, 2)
      const dy = downsampleLuma(y, w, h, 2)
      x = dx.y
      y = dy.y
      w = dx.w
      h = dx.h
    }
  }
  return { value, scales }
}

// ---------------------------------------------------------------------------
// YCbCr: how JPEG, WebP and AVIF see colour
// ---------------------------------------------------------------------------

export type Channel = 'rgb' | 'y' | 'cb' | 'cr'

/**
 * One YCbCr channel as a greyscale image (JFIF full range). Lossy codecs keep
 * Y (brightness) at full resolution but often store Cb and Cr (colour) at
 * half resolution, which is called 4:2:0 chroma subsampling.
 */
export function channelImage(px: Pixels, channel: Exclude<Channel, 'rgb'>, chromaGain = 1): Pixels {
  const d = px.data
  const out = new Uint8ClampedArray(d.length)
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]
    const g = d[i + 1]
    const b = d[i + 2]
    const v =
      channel === 'y'
        ? 0.299 * r + 0.587 * g + 0.114 * b
        : channel === 'cb'
          ? 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
          : 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
    // Natural images use a narrow range of chroma; a gain spreads it out so it can be seen.
    out[i] = out[i + 1] = out[i + 2] = channel === 'y' ? v : 128 + (v - 128) * chromaGain
    out[i + 3] = 255
  }
  return { data: out, width: px.width, height: px.height }
}

// ---------------------------------------------------------------------------
// Colour difference: CIE76 Delta E
// ---------------------------------------------------------------------------

const SRGB_TO_LINEAR = new Float32Array(256)
for (let i = 0; i < 256; i++) {
  const c = i / 255
  SRGB_TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function labF(t: number) {
  return t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116
}

export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const R = SRGB_TO_LINEAR[r]
  const G = SRGB_TO_LINEAR[g]
  const B = SRGB_TO_LINEAR[b]
  // sRGB -> XYZ (D65), normalised by the reference white
  const x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047
  const y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B
  const z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883
  const fx = labF(x)
  const fy = labF(y)
  const fz = labF(z)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

export interface ColorStats {
  /** Average CIE76 Delta E. Below ~2.3 is generally not noticeable. */
  meanDeltaE: number
  /** 95th percentile Delta E, the "worst areas". */
  p95DeltaE: number
}

/** Samples up to ~500k pixels on a regular grid, which is plenty for an average. */
export function colorStats(a: Pixels, b: Pixels): ColorStats {
  assertSameSize(a, b)
  const n = a.width * a.height
  const step = Math.max(1, Math.floor(n / 500_000))
  // A typed array sorts numerically and far faster than a plain array with a comparator.
  const values = new Float64Array(Math.ceil(n / step))
  const da = a.data
  const db = b.data
  let sum = 0
  let k = 0
  for (let p = 0; p < n; p += step) {
    const i = p * 4
    let de = 0
    if (da[i] !== db[i] || da[i + 1] !== db[i + 1] || da[i + 2] !== db[i + 2]) {
      const [l1, a1, b1] = rgbToLab(da[i], da[i + 1], da[i + 2])
      const [l2, a2, b2] = rgbToLab(db[i], db[i + 1], db[i + 2])
      de = Math.sqrt((l1 - l2) ** 2 + (a1 - a2) ** 2 + (b1 - b2) ** 2)
    }
    values[k++] = de
    sum += de
  }
  values.sort()
  return {
    meanDeltaE: sum / values.length,
    p95DeltaE: values[Math.min(values.length - 1, Math.floor(values.length * 0.95))],
  }
}

// ---------------------------------------------------------------------------
// Histograms
// ---------------------------------------------------------------------------

export interface Histogram {
  r: Uint32Array
  g: Uint32Array
  b: Uint32Array
  l: Uint32Array
}

export function histogram(px: Pixels): Histogram {
  const r = new Uint32Array(256)
  const g = new Uint32Array(256)
  const b = new Uint32Array(256)
  const l = new Uint32Array(256)
  const d = px.data
  for (let i = 0; i < d.length; i += 4) {
    r[d[i]]++
    g[d[i + 1]]++
    b[d[i + 2]]++
    l[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++
  }
  return { r, g, b, l }
}

// ---------------------------------------------------------------------------
// Visualisations
// ---------------------------------------------------------------------------

/** Colour ramp for heatmaps: unchanged areas stay dark, changes glow. */
const RAMP: [number, number, number][] = [
  [10, 16, 34],
  [56, 44, 120],
  [167, 139, 250],
  [253, 186, 140],
  [255, 244, 214],
]

export function rampColor(t: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, t)) * (RAMP.length - 1)
  const i = Math.min(RAMP.length - 2, Math.floor(x))
  const f = x - i
  const a = RAMP[i]
  const b = RAMP[i + 1]
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

function fitSize(w: number, h: number, maxDim: number) {
  const s = Math.min(1, maxDim / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) }
}

/**
 * Maps a channel error (0-255) to the heatmap scale. A square root curve
 * makes typical compression errors of 2-6 levels visible while an error of
 * 24 levels or more is already shown at full brightness.
 */
export const DIFF_FULL_SCALE = 24
export function errorToHeat(e: number): number {
  return Math.sqrt(Math.min(1, e / DIFF_FULL_SCALE))
}

/**
 * Absolute-difference heatmap. Each output pixel shows the largest channel
 * error inside the source block it covers.
 */
export function differenceMap(a: Pixels, b: Pixels, maxDim = 1200): Pixels {
  assertSameSize(a, b)
  const { w, h } = fitSize(a.width, a.height, maxDim)
  const out = new Uint8ClampedArray(w * h * 4)
  const sx = a.width / w
  const sy = a.height / h
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy)
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy))
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx)
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx))
      let m = 0
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * a.width + xx) * 4
          const e = Math.max(
            Math.abs(a.data[i] - b.data[i]),
            Math.abs(a.data[i + 1] - b.data[i + 1]),
            Math.abs(a.data[i + 2] - b.data[i + 2]),
          )
          if (e > m) m = e
        }
      }
      const [r, g, bl] = rampColor(errorToHeat(m))
      const o = (y * w + x) * 4
      out[o] = r
      out[o + 1] = g
      out[o + 2] = bl
      out[o + 3] = 255
    }
  }
  return { data: out, width: w, height: h }
}

/** Turns an SSIM map into an image: dark where structure is kept, bright where it was lost. */
export function ssimMapImage(s: SsimResult): Pixels {
  const { mapWidth: w, mapHeight: h, map } = s
  const out = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    // Local SSIM of 0.5 or less is a severe loss; square root keeps mild losses visible.
    const [r, g, b] = rampColor(Math.sqrt(Math.min(1, Math.max(0, (1 - map[i]) * 2))))
    out[i * 4] = r
    out[i * 4 + 1] = g
    out[i * 4 + 2] = b
    out[i * 4 + 3] = 255
  }
  return { data: out, width: w, height: h }
}

function assertSameSize(a: Pixels, b: Pixels) {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error(`Image sizes differ: ${a.width}x${a.height} vs ${b.width}x${b.height}`)
  }
}
