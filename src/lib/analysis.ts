import type { FormatId } from './formats'

/**
 * Turning raw numbers into judgements. Every rule here is shown to the user
 * on the page, so keep them simple enough to explain in one sentence.
 */

export type Verdict = 'identical' | 'indistinguishable' | 'excellent' | 'good' | 'noticeable' | 'poor'

/**
 * SSIM thresholds commonly used in the compression literature:
 * >= 0.99 is generally indistinguishable side by side, >= 0.95 is high quality,
 * below 0.90 artifacts are easy to spot.
 */
export function verdict(mse: number, ssim: number): Verdict {
  if (mse === 0) return 'identical'
  if (ssim >= 0.99) return 'indistinguishable'
  if (ssim >= 0.95) return 'excellent'
  if (ssim >= 0.9) return 'good'
  if (ssim >= 0.8) return 'noticeable'
  return 'poor'
}

export const VERDICT_TONE: Record<Verdict, 'great' | 'ok' | 'warn' | 'bad'> = {
  identical: 'great',
  indistinguishable: 'great',
  excellent: 'great',
  good: 'ok',
  noticeable: 'warn',
  poor: 'bad',
}

/** Fraction of space saved. Negative when the new file is bigger. */
export function savedFraction(originalBytes: number, newBytes: number): number {
  return originalBytes > 0 ? 1 - newBytes / originalBytes : 0
}

/** Original size divided by new size, e.g. 4.2 means "4.2 : 1". */
export function compressionRatio(originalBytes: number, newBytes: number): number {
  return newBytes > 0 ? originalBytes / newBytes : 0
}

export function bitsPerPixel(bytes: number, width: number, height: number): number {
  return (bytes * 8) / (width * height)
}

/**
 * Efficiency score (0-100) = space saved x SSIM x 100.
 * A conversion only scores well if it is both smaller and still looks the same.
 * A file that got bigger scores 0.
 */
export function efficiencyScore(originalBytes: number, newBytes: number, ssim: number): number {
  const saved = Math.max(0, savedFraction(originalBytes, newBytes))
  return Math.round(saved * Math.max(0, ssim) * 1000) / 10
}

export interface Candidate {
  format: FormatId
  bytes: number
  ssim: number
}

export const RECOMMEND_SSIM = 0.95

/**
 * "Which format gives the best balance for this image?"
 * Rule: the smallest file that still keeps SSIM >= 0.95. If no format reaches
 * that, pick the one with the highest SSIM.
 */
export function recommend<T extends Candidate>(candidates: T[], threshold = RECOMMEND_SSIM): { pick: T; metThreshold: boolean } | null {
  if (candidates.length === 0) return null
  const good = candidates.filter((c) => c.ssim >= threshold)
  if (good.length > 0) {
    const pick = good.reduce((best, c) => (c.bytes < best.bytes ? c : best))
    return { pick, metThreshold: true }
  }
  const pick = candidates.reduce((best, c) => (c.ssim > best.ssim ? c : best))
  return { pick, metThreshold: false }
}
