import { describe, expect, it } from 'vitest'
import { compressionRatio, efficiencyScore, recommend, savedFraction, verdict } from './analysis'
import { outputFileName, sniffFormat, uniqueNames } from './formats'
import {
  channelImage,
  colorStats,
  differenceMap,
  errorStats,
  flatten,
  hasTransparency,
  histogram,
  msSsim,
  psnrFromMse,
  rgbToLab,
  ssim,
  uniqueColors,
  type Pixels,
} from './metrics'

/** Deterministic pseudo-random generator so tests never flake. */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function make(width: number, height: number, fn: (x: number, y: number) => [number, number, number, number?]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = fn(x, y)
      const i = (y * width + x) * 4
      data[i] = r
      data[i + 1] = g
      data[i + 2] = b
      data[i + 3] = a
    }
  }
  return { data, width, height }
}

/** A textured test image: gradients plus a checkerboard. */
const scene = (w = 96, h = 64) =>
  make(w, h, (x, y) => [(x * 255) / w, (y * 255) / h, ((x >> 3) + (y >> 3)) % 2 ? 200 : 40])

function addNoise(px: Pixels, amount: number, seed = 1): Pixels {
  const r = rng(seed)
  const data = new Uint8ClampedArray(px.data)
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) data[i + c] += (r() - 0.5) * 2 * amount
  }
  return { ...px, data }
}

describe('MSE and PSNR', () => {
  it('identical images have zero error and infinite PSNR', () => {
    const a = scene()
    const e = errorStats(a, a)
    expect(e.mse).toBe(0)
    expect(e.psnr).toBe(Infinity)
    expect(e.changedRatio).toBe(0)
  })

  it('a constant offset of 10 levels gives MSE 100 and PSNR ~28.13 dB', () => {
    const a = make(16, 16, () => [100, 100, 100])
    const b = make(16, 16, () => [110, 110, 110])
    const e = errorStats(a, b)
    expect(e.mse).toBe(100)
    expect(e.psnr).toBeCloseTo(10 * Math.log10((255 * 255) / 100), 6)
    expect(e.psnr).toBeCloseTo(28.13, 2)
    expect(e.maxError).toBe(10)
    expect(e.visibleChangeRatio).toBe(0)
  })

  it('per-channel error is reported separately', () => {
    const a = make(8, 8, () => [0, 0, 0])
    const b = make(8, 8, () => [20, 0, 0])
    const e = errorStats(a, b)
    expect(e.mseR).toBe(400)
    expect(e.mseG).toBe(0)
    expect(e.psnrG).toBe(Infinity)
    expect(e.mse).toBeCloseTo(400 / 3, 6)
  })

  it('psnrFromMse follows the textbook formula', () => {
    expect(psnrFromMse(255 * 255)).toBeCloseTo(0, 9)
    expect(psnrFromMse(1)).toBeCloseTo(48.13, 2)
  })

  it('rejects images of different sizes', () => {
    expect(() => errorStats(scene(10, 10), scene(10, 11))).toThrow()
  })
})

describe('SSIM', () => {
  it('is exactly 1 for identical images', () => {
    const a = scene()
    expect(ssim(a, a).ssim).toBeCloseTo(1, 6)
  })

  it('drops as noise increases', () => {
    const a = scene()
    const s1 = ssim(a, addNoise(a, 5)).ssim
    const s2 = ssim(a, addNoise(a, 20)).ssim
    const s3 = ssim(a, addNoise(a, 60)).ssim
    expect(s1).toBeLessThan(1)
    expect(s2).toBeLessThan(s1)
    expect(s3).toBeLessThan(s2)
  })

  it('is symmetric', () => {
    const a = scene()
    const b = addNoise(a, 15)
    expect(ssim(a, b).ssim).toBeCloseTo(ssim(b, a).ssim, 5)
  })

  it('is negative for an inverted image (structure reversed)', () => {
    const a = scene()
    const inv = make(a.width, a.height, (x, y) => {
      const i = (y * a.width + x) * 4
      return [255 - a.data[i], 255 - a.data[i + 1], 255 - a.data[i + 2]]
    })
    expect(ssim(a, inv).ssim).toBeLessThan(0)
  })

  it('produces a valid-mode map of (w-10) x (h-10)', () => {
    const r = ssim(scene(40, 30), scene(40, 30))
    expect(r.mapWidth).toBe(30)
    expect(r.mapHeight).toBe(20)
    expect(r.downsample).toBe(1)
  })

  it('downsamples large images like the reference implementation', () => {
    const big = scene(1024, 768)
    expect(ssim(big, big).downsample).toBe(3)
  })

  it('handles images smaller than the 11x11 window', () => {
    const a = scene(6, 6)
    expect(ssim(a, a).ssim).toBeCloseTo(1, 6)
    expect(ssim(a, addNoise(a, 40)).ssim).toBeLessThan(1)
  })
})

describe('colour and pixel helpers', () => {
  it('converts pure white and black to the expected Lab values', () => {
    const [lw, aw, bw] = rgbToLab(255, 255, 255)
    expect(lw).toBeCloseTo(100, 1)
    expect(Math.abs(aw)).toBeLessThan(0.01)
    expect(Math.abs(bw)).toBeLessThan(0.01)
    expect(rgbToLab(0, 0, 0)[0]).toBeCloseTo(0, 6)
  })

  it('Delta E is zero for identical images and grows with colour shift', () => {
    const a = scene()
    expect(colorStats(a, a).meanDeltaE).toBe(0)
    const small = colorStats(a, addNoise(a, 3)).meanDeltaE
    const large = colorStats(a, addNoise(a, 30)).meanDeltaE
    expect(large).toBeGreaterThan(small)
  })

  it('counts unique colours', () => {
    const two = make(10, 10, (x) => (x < 5 ? [255, 0, 0] : [0, 0, 255]))
    expect(uniqueColors(two)).toBe(2)
    const grad = make(256, 1, (x) => [x, 0, 0])
    expect(uniqueColors(grad)).toBe(256)
  })

  it('detects transparency and flattens onto a background', () => {
    const px = make(2, 1, (x) => (x === 0 ? [255, 0, 0, 0] : [0, 0, 255, 255]))
    expect(hasTransparency(px)).toBe(true)
    const flat = flatten(px, { r: 255, g: 255, b: 255 })
    expect(hasTransparency(flat)).toBe(false)
    expect(Array.from(flat.data.subarray(0, 4))).toEqual([255, 255, 255, 255])
    expect(Array.from(flat.data.subarray(4, 8))).toEqual([0, 0, 255, 255])
  })

  it('histogram bins sum to the pixel count', () => {
    const a = scene()
    const h = histogram(a)
    const total = h.r.reduce((s, v) => s + v, 0)
    expect(total).toBe(a.width * a.height)
  })

  it('difference map is dark for identical images and capped in size', () => {
    const a = scene(2000, 1000)
    const d = differenceMap(a, a, 500)
    expect(d.width).toBe(500)
    expect(d.height).toBe(250)
    expect(d.data[0]).toBe(10)
  })
})

describe('analysis rules', () => {
  it('computes saved space and compression ratio', () => {
    expect(savedFraction(1000, 250)).toBe(0.75)
    expect(savedFraction(1000, 1500)).toBe(-0.5)
    expect(compressionRatio(1000, 250)).toBe(4)
  })

  it('efficiency is zero when the file grows', () => {
    expect(efficiencyScore(1000, 2000, 1)).toBe(0)
    expect(efficiencyScore(1000, 250, 1)).toBe(75)
    expect(efficiencyScore(1000, 250, 0.9)).toBe(67.5)
  })

  it('verdict follows the SSIM thresholds', () => {
    expect(verdict(0, 1)).toBe('identical')
    expect(verdict(1, 0.995)).toBe('indistinguishable')
    expect(verdict(1, 0.96)).toBe('excellent')
    expect(verdict(1, 0.92)).toBe('good')
    expect(verdict(1, 0.85)).toBe('noticeable')
    expect(verdict(1, 0.5)).toBe('poor')
  })

  it('recommends the smallest file that keeps SSIM >= 0.95', () => {
    const r = recommend([
      { format: 'jpg', bytes: 500, ssim: 0.96 },
      { format: 'png', bytes: 3000, ssim: 1 },
      { format: 'webp', bytes: 300, ssim: 0.97 },
      { format: 'avif', bytes: 100, ssim: 0.9 },
    ])
    expect(r?.pick.format).toBe('webp')
    expect(r?.metThreshold).toBe(true)
  })

  it('falls back to the highest SSIM when nothing reaches the threshold', () => {
    const r = recommend([
      { format: 'jpg', bytes: 500, ssim: 0.8 },
      { format: 'avif', bytes: 100, ssim: 0.9 },
    ])
    expect(r?.pick.format).toBe('avif')
    expect(r?.metThreshold).toBe(false)
  })
})

describe('format sniffing', () => {
  const bytes = (...xs: (number | string)[]) =>
    new Uint8Array(xs.flatMap((x) => (typeof x === 'string' ? [...x].map((c) => c.charCodeAt(0)) : [x])))

  it('recognises files by their magic bytes', () => {
    expect(sniffFormat(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('jpg')
    expect(sniffFormat(bytes(0x89, 'PNG', 0x0d, 0x0a))).toBe('png')
    expect(sniffFormat(bytes('RIFF', 0, 0, 0, 0, 'WEBPVP8 '))).toBe('webp')
    expect(sniffFormat(bytes(0, 0, 0, 0x1c, 'ftypavif'))).toBe('avif')
    expect(sniffFormat(bytes('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('svg')
    expect(sniffFormat(bytes('hello'))).toBeNull()
  })
})

describe('MS-SSIM', () => {
  it('is 1 for identical images and uses all five scales when large enough', () => {
    const a = scene(256, 256)
    const r = msSsim(a, a)
    expect(r.value).toBeCloseTo(1, 6)
    expect(r.scales).toBe(5)
  })

  it('drops as noise increases', () => {
    const a = scene(256, 256)
    const s1 = msSsim(a, addNoise(a, 8)).value
    const s2 = msSsim(a, addNoise(a, 40)).value
    expect(s1).toBeLessThan(1)
    expect(s2).toBeLessThan(s1)
  })

  it('uses fewer scales for small images', () => {
    const a = scene(48, 48)
    expect(msSsim(a, a).scales).toBe(3)
    expect(msSsim(a, a).value).toBeCloseTo(1, 6)
  })
})

describe('YCbCr channels', () => {
  it('matches the JFIF formulas for pure colours', () => {
    const px = make(3, 1, (x) => (x === 0 ? [255, 255, 255] : x === 1 ? [255, 0, 0] : [0, 0, 255]))
    const y = channelImage(px, 'y').data
    const cb = channelImage(px, 'cb').data
    const cr = channelImage(px, 'cr').data
    // White: full brightness, no colour (both chroma channels at the 128 midpoint).
    expect(y[0]).toBe(255)
    expect(cb[0]).toBe(128)
    expect(cr[0]).toBe(128)
    // Red pushes Cr up; blue pushes Cb up.
    expect(cr[4]).toBe(255)
    expect(y[4]).toBe(76)
    expect(cb[8]).toBe(255)
    expect(y[8]).toBe(29)
  })
})

describe('file names', () => {
  it('swaps the extension for the output format', () => {
    expect(outputFileName('holiday.photo.jpeg', 'webp')).toBe('holiday.photo.webp')
  })

  it('numbers duplicate names so a zip keeps every file', () => {
    expect(uniqueNames(['a.webp', 'b.webp', 'a.webp', 'a.webp'])).toEqual(['a.webp', 'b.webp', 'a-2.webp', 'a-3.webp'])
  })
})
