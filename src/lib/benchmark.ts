/**
 * Benchmark: every lossy format at every quality step on a fixed image set,
 * then the numbers a codec comparison reports: average rate–distortion
 * curves and BD-rate between each pair of formats.
 */
import { bdRate, ssimToDb, type RatePoint } from './bd'
import type { FormatId } from './formats'

export const BENCH_FORMATS: FormatId[] = ['jpg', 'webp', 'avif']
export const BENCH_QUALITIES = [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100]
export const BENCH_PAIRS: [test: FormatId, ref: FormatId][] = [
  ['webp', 'jpg'],
  ['avif', 'jpg'],
  ['avif', 'webp'],
]

/** The Kodak Lossless True Color Image Suite: 24 photographs, 768 × 512. */
export const KODAK_IMAGES = Array.from({ length: 24 }, (_, i) => `kodim${String(i + 1).padStart(2, '0')}.png`)

export interface BenchPoint {
  image: string
  format: FormatId
  /** Quality setting; 100 with format 'png' marks the lossless reference. */
  quality: number
  bytes: number
  bpp: number
  psnr: number
  ssim: number
  encodeMs: number
}

export interface BenchRun {
  /** ISO date of the run. */
  date: string
  userAgent: string
  effort: string
  workers: number
  totalMs: number
  images: string[]
  points: BenchPoint[]
}

export type QualityMetric = 'psnr' | 'ssim'

const metricDb = (p: BenchPoint, m: QualityMetric) => (m === 'psnr' ? p.psnr : ssimToDb(p.ssim))

function curveFor(points: BenchPoint[], image: string, format: FormatId, metric: QualityMetric): RatePoint[] {
  return points.filter((p) => p.image === image && p.format === format).map((p) => ({ rate: p.bpp, quality: metricDb(p, metric) }))
}

export interface PairSummary {
  test: FormatId
  ref: FormatId
  metric: QualityMetric
  /** BD-rate for each image that had enough overlap. */
  perImage: { image: string; rate: number }[]
  mean: number | null
  median: number | null
  /** Images where the test format needed fewer bits. */
  wins: number
}

const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** BD-rate per image, then summarised: the usual way codec comparisons report it. */
export function summarisePair(run: Pick<BenchRun, 'images' | 'points'>, test: FormatId, ref: FormatId, metric: QualityMetric): PairSummary {
  const perImage: { image: string; rate: number }[] = []
  for (const image of run.images) {
    const r = bdRate(curveFor(run.points, image, ref, metric), curveFor(run.points, image, test, metric))
    if (r) perImage.push({ image, rate: r.rate })
  }
  const rates = perImage.map((p) => p.rate)
  return {
    test,
    ref,
    metric,
    perImage,
    mean: rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null,
    median: median(rates),
    wins: rates.filter((r) => r < 0).length,
  }
}

export interface AveragePoint {
  format: FormatId
  quality: number
  bpp: number
  psnr: number
  ssim: number
  encodeMs: number
}

/** Mean bpp, PSNR, SSIM and encode time across images at each quality setting. */
export function averageCurves(run: Pick<BenchRun, 'points'>): AveragePoint[] {
  const groups = new Map<string, BenchPoint[]>()
  for (const p of run.points) {
    const key = `${p.format}:${p.quality}`
    groups.set(key, [...(groups.get(key) ?? []), p])
  }
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  const out: AveragePoint[] = []
  for (const ps of groups.values()) {
    const finitePsnr = ps.map((p) => p.psnr).filter(Number.isFinite)
    out.push({
      format: ps[0].format,
      quality: ps[0].quality,
      bpp: mean(ps.map((p) => p.bpp)),
      psnr: finitePsnr.length ? mean(finitePsnr) : Infinity,
      ssim: mean(ps.map((p) => p.ssim)),
      encodeMs: mean(ps.map((p) => p.encodeMs)),
    })
  }
  return out.sort((a, b) => a.format.localeCompare(b.format) || a.quality - b.quality)
}
