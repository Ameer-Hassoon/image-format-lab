import { describe, expect, it } from 'vitest'
import { searchQuality } from './search'

describe('searchQuality', () => {
  it('finds the lowest quality that reaches a threshold', async () => {
    const tested: number[] = []
    const q = await searchQuality(async (x) => (tested.push(x), x >= 63), 'lowest')
    expect(q).toBe(63)
    expect(tested.length).toBeLessThanOrEqual(8)
    expect(new Set(tested).size).toBe(tested.length)
  })

  it('finds the highest quality that fits a budget', async () => {
    expect(await searchQuality(async (x) => x * 1000 <= 41_500, 'highest')).toBe(41)
  })

  it('handles the edges of the range', async () => {
    expect(await searchQuality(async () => true, 'lowest')).toBe(1)
    expect(await searchQuality(async () => true, 'highest')).toBe(100)
    expect(await searchQuality(async () => false, 'lowest')).toBeNull()
    expect(await searchQuality(async () => false, 'highest')).toBeNull()
  })
})
