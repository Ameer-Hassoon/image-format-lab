/**
 * Binary search over the integer quality range 1-100, given a test that
 * reports whether a quality setting meets the goal.
 *
 * - 'lowest':  the test passes from some quality upwards (an SSIM target);
 *              returns the lowest passing quality.
 * - 'highest': the test passes up to some quality (a file-size budget);
 *              returns the highest passing quality.
 *
 * Returns null when no quality passes. Each quality is tested at most once,
 * about seven tests in total.
 */
export async function searchQuality(
  passes: (quality: number) => Promise<boolean>,
  mode: 'lowest' | 'highest',
  min = 1,
  max = 100,
): Promise<number | null> {
  const seen = new Map<number, boolean>()
  const test = async (q: number) => {
    if (!seen.has(q)) seen.set(q, await passes(q))
    return seen.get(q)!
  }
  let lo = min
  let hi = max
  while (lo < hi) {
    if (mode === 'lowest') {
      const mid = Math.floor((lo + hi) / 2)
      if (await test(mid)) hi = mid
      else lo = mid + 1
    } else {
      const mid = Math.ceil((lo + hi) / 2)
      if (await test(mid)) lo = mid
      else hi = mid - 1
    }
  }
  return (await test(lo)) ? lo : null
}
