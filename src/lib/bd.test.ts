import { describe, expect, it } from 'vitest'
import { bdRate, cleanCurve, pchip, ssimToDb, type RatePoint } from './bd'

/** A synthetic rate–quality curve: quality = a + b * log2(rate). */
const curve = (a: number, b: number, rates: number[]): RatePoint[] => rates.map((rate) => ({ rate, quality: a + b * Math.log2(rate) }))
const RATES = [0.1, 0.2, 0.4, 0.8, 1.6, 3.2]

describe('BD-rate', () => {
  it('is zero for identical curves', () => {
    const c = curve(30, 6, RATES)
    expect(bdRate(c, c)!.rate).toBeCloseTo(0, 6)
  })

  it('recovers an exact constant rate saving', () => {
    const ref = curve(30, 6, RATES)
    // Same quality at 70% of the bits: a 30% saving.
    const test = ref.map((p) => ({ rate: p.rate * 0.7, quality: p.quality }))
    expect(bdRate(ref, test)!.rate).toBeCloseTo(-0.3, 4)
    expect(bdRate(test, ref)!.rate).toBeCloseTo(1 / 0.7 - 1, 4)
  })

  it('only averages over the quality range both curves cover', () => {
    const ref = curve(30, 6, RATES)
    const test = curve(30, 6, [0.4, 0.8, 1.6])
    const r = bdRate(ref, test)!
    expect(r.range[0]).toBeCloseTo(30 + 6 * Math.log2(0.4), 6)
    expect(r.range[1]).toBeCloseTo(30 + 6 * Math.log2(1.6), 6)
  })

  it('returns null when the curves do not overlap', () => {
    expect(bdRate(curve(20, 1, [0.1, 0.2]), curve(60, 1, [0.1, 0.2]))).toBeNull()
    expect(bdRate([{ rate: 1, quality: 30 }], curve(30, 6, RATES))).toBeNull()
  })
})

describe('curve helpers', () => {
  it('cleanCurve drops dominated, duplicate and infinite points', () => {
    const c = cleanCurve([
      { rate: 1, quality: 30 },
      { rate: 0.5, quality: 31 }, // better on both axes: replaces the first point
      { rate: 2, quality: 31 }, // same quality, more bits
      { rate: 4, quality: Infinity },
      { rate: 3, quality: 40 },
    ])
    expect(c).toEqual([
      { rate: 0.5, quality: 31 },
      { rate: 3, quality: 40 },
    ])
  })

  it('pchip passes through its points and stays monotone', () => {
    const xs = [0, 1, 2, 3, 4]
    const ys = [0, 0.1, 2, 2.1, 5]
    const f = pchip(xs, ys)
    xs.forEach((x, i) => expect(f(x)).toBeCloseTo(ys[i], 9))
    let prev = -Infinity
    for (let x = 0; x <= 4; x += 0.01) {
      const v = f(x)
      expect(v).toBeGreaterThanOrEqual(prev - 1e-12)
      prev = v
    }
  })

  it('ssimToDb maps 0.9 to 10 dB and 0.99 to 20 dB', () => {
    expect(ssimToDb(0.9)).toBeCloseTo(10, 9)
    expect(ssimToDb(0.99)).toBeCloseTo(20, 9)
    expect(Number.isFinite(ssimToDb(1))).toBe(true)
  })
})
