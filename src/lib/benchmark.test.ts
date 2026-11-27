import { describe, expect, it } from 'vitest'
import { averageCurves, summarisePair, type BenchPoint } from './benchmark'

/** A synthetic run where WebP always needs 80% of JPG's bits for the same quality. */
function fakeRun() {
  const images = ['a.png', 'b.png']
  const points: BenchPoint[] = []
  for (const image of images) {
    for (const [i, bpp] of [0.25, 0.5, 1, 2, 4].entries()) {
      const psnr = 28 + i * 3 + (image === 'b.png' ? 1 : 0)
      const ssim = 0.9 + i * 0.02
      points.push({ image, format: 'jpg', quality: 20 + i * 20, bytes: 1, bpp, psnr, ssim, encodeMs: 10 })
      points.push({ image, format: 'webp', quality: 20 + i * 20, bytes: 1, bpp: bpp * 0.8, psnr, ssim, encodeMs: 30 })
    }
  }
  return { images, points }
}

describe('benchmark summaries', () => {
  it('computes BD-rate per image and summarises it', () => {
    const s = summarisePair(fakeRun(), 'webp', 'jpg', 'psnr')
    expect(s.perImage).toHaveLength(2)
    expect(s.mean).toBeCloseTo(-0.2, 4)
    expect(s.median).toBeCloseTo(-0.2, 4)
    expect(s.wins).toBe(2)
    expect(summarisePair(fakeRun(), 'webp', 'jpg', 'ssim').mean).toBeCloseTo(-0.2, 4)
  })

  it('averages each quality step across images', () => {
    const avg = averageCurves(fakeRun())
    const jpg20 = avg.find((p) => p.format === 'jpg' && p.quality === 20)!
    expect(jpg20.bpp).toBeCloseTo(0.25, 9)
    expect(jpg20.psnr).toBeCloseTo(28.5, 9)
    expect(avg.filter((p) => p.format === 'webp')).toHaveLength(5)
  })
})
