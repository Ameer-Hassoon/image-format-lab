/**
 * Bjøntegaard delta rate (BD-rate): how many more or fewer bits one codec
 * needs than another for the same quality, averaged over the quality range
 * both cover.
 *
 * Reference: G. Bjøntegaard, "Calculation of average PSNR differences between
 * RD-curves", ITU-T VCEG-M33, 2001.
 *
 * The original method fits a cubic polynomial through four points. Like
 * current codec-testing tools (for example the AOM/libaom scripts), this
 * version interpolates log-rate with a monotone piecewise cubic (PCHIP)
 * instead, which stays well behaved with many points and never overshoots.
 */

export interface RatePoint {
  /** Bits per pixel (or any rate unit, as long as both curves use the same one). */
  rate: number
  /** Quality in decibels, higher is better (PSNR, or SSIM converted with ssimToDb). */
  quality: number
}

/** SSIM expressed in decibels so it spreads out near 1, like PSNR does. */
export function ssimToDb(ssim: number): number {
  return -10 * Math.log10(Math.max(1e-10, 1 - ssim))
}

/**
 * Keep the points that form a usable curve: finite values, sorted by quality,
 * and each point costing more bits than the one before (the efficient front).
 */
export function cleanCurve(points: RatePoint[]): RatePoint[] {
  const sorted = points
    .filter((p) => Number.isFinite(p.rate) && Number.isFinite(p.quality) && p.rate > 0)
    .sort((a, b) => a.quality - b.quality || a.rate - b.rate)
  const out: RatePoint[] = []
  for (const p of sorted) {
    const last = out[out.length - 1]
    if (last && p.quality <= last.quality) continue
    // A point that buys more quality for fewer bits replaces worse points before it.
    while (out.length && out[out.length - 1].rate >= p.rate) out.pop()
    out.push(p)
  }
  return out
}

/** Monotone cubic Hermite interpolation (Fritsch–Carlson). xs must be strictly increasing. */
export function pchip(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length
  const h: number[] = []
  const delta: number[] = []
  for (let i = 0; i < n - 1; i++) {
    h.push(xs[i + 1] - xs[i])
    delta.push((ys[i + 1] - ys[i]) / h[i])
  }
  const d = new Array<number>(n).fill(0)
  if (n === 2) {
    d[0] = d[1] = delta[0]
  } else {
    for (let i = 1; i < n - 1; i++) {
      if (delta[i - 1] * delta[i] <= 0) d[i] = 0
      else {
        const w1 = 2 * h[i] + h[i - 1]
        const w2 = h[i] + 2 * h[i - 1]
        d[i] = (w1 + w2) / (w1 / delta[i - 1] + w2 / delta[i])
      }
    }
    const end = (h0: number, h1: number, d0: number, d1: number) => {
      let v = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1)
      if (Math.sign(v) !== Math.sign(d0)) v = 0
      else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(v) > Math.abs(3 * d0)) v = 3 * d0
      return v
    }
    d[0] = end(h[0], h[1], delta[0], delta[1])
    d[n - 1] = end(h[n - 2], h[n - 3], delta[n - 2], delta[n - 3])
  }
  return (x: number) => {
    let i = 0
    while (i < n - 2 && x > xs[i + 1]) i++
    const t = (x - xs[i]) / h[i]
    const t2 = t * t
    const t3 = t2 * t
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h[i] * d[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h[i] * d[i + 1]
    )
  }
}

/** Composite Simpson integration of f over [a, b]. */
function integrate(f: (x: number) => number, a: number, b: number, steps = 400): number {
  const n = steps % 2 ? steps + 1 : steps
  const hh = (b - a) / n
  let s = f(a) + f(b)
  for (let i = 1; i < n; i++) s += f(a + i * hh) * (i % 2 ? 4 : 2)
  return (s * hh) / 3
}

export interface BdResult {
  /** Fraction: -0.3 means the test codec needs 30% fewer bits than the reference. */
  rate: number
  /** The quality interval (dB) both curves cover, over which the average is taken. */
  range: [number, number]
}

/**
 * BD-rate of `test` relative to `reference`. Returns null when the curves
 * have fewer than two usable points or do not overlap in quality.
 */
export function bdRate(reference: RatePoint[], test: RatePoint[]): BdResult | null {
  const a = cleanCurve(reference)
  const b = cleanCurve(test)
  if (a.length < 2 || b.length < 2) return null
  const lo = Math.max(a[0].quality, b[0].quality)
  const hi = Math.min(a[a.length - 1].quality, b[b.length - 1].quality)
  if (!(hi > lo)) return null
  const fa = pchip(
    a.map((p) => p.quality),
    a.map((p) => Math.log10(p.rate)),
  )
  const fb = pchip(
    b.map((p) => p.quality),
    b.map((p) => Math.log10(p.rate)),
  )
  const avgDiff = (integrate(fb, lo, hi) - integrate(fa, lo, hi)) / (hi - lo)
  return { rate: 10 ** avgDiff - 1, range: [lo, hi] }
}
