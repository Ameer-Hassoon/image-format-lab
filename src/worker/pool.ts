import { spawnCodec, type Codec } from './client'

/**
 * A small pool of codec workers. Each worker runs one encode at a time, so
 * independent jobs (every format, every quality step, every file in a batch)
 * run in parallel on separate CPU cores.
 */
export class CodecPool {
  readonly codecs: Codec[]
  private disposed = false

  constructor(size = defaultPoolSize()) {
    this.codecs = Array.from({ length: Math.max(1, size) }, () => spawnCodec())
  }

  get size() {
    return this.codecs.length
  }

  get alive() {
    return !this.disposed
  }

  /**
   * Runs `fn` for every item, spreading the items over the workers. Results
   * come back in input order; `onResult` fires as each one finishes.
   */
  async map<T, R>(
    items: readonly T[],
    fn: (item: T, codec: Codec, index: number) => Promise<R>,
    onResult?: (result: R, index: number) => void,
  ): Promise<R[]> {
    const results = new Array<R>(items.length)
    let next = 0
    const lane = async (codec: Codec) => {
      while (next < items.length && !this.disposed) {
        const i = next++
        results[i] = await fn(items[i], codec, i)
        if (!this.disposed) onResult?.(results[i], i)
      }
    }
    await Promise.all(this.codecs.map(lane))
    if (this.disposed) throw new PoolDisposedError()
    return results
  }

  dispose() {
    this.disposed = true
    for (const c of this.codecs) c.dispose()
  }
}

export class PoolDisposedError extends Error {
  constructor() {
    super('Worker pool was stopped')
  }
}

/** Leave one core for the page itself; more than four workers rarely helps and costs memory. */
export function defaultPoolSize(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2
  return Math.min(4, Math.max(1, cores - 1))
}
