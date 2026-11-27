import { asset } from '../config'
import { DEFAULT_SETTINGS } from '../lab/useLab'
import { BENCH_FORMATS, BENCH_QUALITIES, type BenchPoint, type BenchRun } from '../lib/benchmark'
import type { FormatId } from '../lib/formats'
import { decodeWithBrowser } from '../lib/imageio'
import type { Pixels } from '../lib/metrics'
import { encodeAndMeasure, encodeParams } from '../lib/pipeline'
import type { Effort } from '../lib/types'
import type { Codec } from '../worker/client'
import type { CodecPool } from '../worker/pool'

export const BENCH_EFFORT: Effort = 'balanced'

export function benchJobs(): { format: FormatId; quality: number }[] {
  const jobs: { format: FormatId; quality: number }[] = []
  for (const format of BENCH_FORMATS) for (const quality of BENCH_QUALITIES) jobs.push({ format, quality })
  // PNG is lossless: one point per image, as the size of a perfect copy.
  jobs.push({ format: 'png', quality: 100 })
  return jobs
}

/**
 * Runs the whole benchmark. All images are decoded first, then every
 * (image, format, quality) job goes into one queue shared by the workers, so
 * no worker sits idle waiting for another image's slowest encode.
 */
export async function runBenchmark(
  pool: CodecPool,
  images: string[],
  onPoint: (p: BenchPoint, done: number, total: number) => void,
): Promise<BenchRun> {
  const t0 = performance.now()
  const decoded = new Map<string, Pixels>()
  await Promise.all(
    images.map(async (image) => {
      const blob = await (await fetch(asset(`benchmark/kodak/${image}`))).blob()
      decoded.set(image, await decodeWithBrowser(blob))
    }),
  )
  const jobs = images.flatMap((image) => benchJobs().map((j) => ({ ...j, image })))
  // Which image each worker currently holds as its reference.
  const holding = new Map<Codec, string>()
  const points: BenchPoint[] = []
  await pool.map(
    jobs,
    async ({ image, format, quality }, codec) => {
      const px = decoded.get(image)!
      if (holding.get(codec) !== image) {
        await codec.api.setReference(px)
        holding.set(codec, image)
      }
      const s = { ...DEFAULT_SETTINGS, format, quality, effort: BENCH_EFFORT, lossless: format === 'png' }
      const m = await encodeAndMeasure(px, encodeParams(s), codec, { visuals: false })
      return {
        image,
        format,
        quality,
        bytes: m.bytes,
        bpp: (m.bytes * 8) / (px.width * px.height),
        ssim: m.analysis.ssim,
        psnr: m.analysis.error.psnr,
        encodeMs: m.timings.encode,
      } satisfies BenchPoint
    },
    (p) => {
      points.push(p)
      onPoint(p, points.length, jobs.length)
    },
  )
  // Keep a stable order in the saved results regardless of finishing order.
  const order = new Map(jobs.map((j, i) => [`${j.image}:${j.format}:${j.quality}`, i]))
  points.sort((x, y) => order.get(`${x.image}:${x.format}:${x.quality}`)! - order.get(`${y.image}:${y.format}:${y.quality}`)!)
  return {
    date: new Date().toISOString(),
    userAgent: navigator.userAgent,
    effort: BENCH_EFFORT,
    workers: pool.size,
    totalMs: performance.now() - t0,
    images,
    points,
  }
}
