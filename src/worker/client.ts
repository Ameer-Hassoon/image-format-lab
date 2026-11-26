import * as Comlink from 'comlink'
import type { CodecApi } from './codec.worker'

export interface Codec {
  api: Comlink.Remote<CodecApi>
  dispose(): void
}

/** Starts a codec worker. Disposing terminates it, which also cancels any running work. */
export function spawnCodec(): Codec {
  const worker = new Worker(new URL('./codec.worker.ts', import.meta.url), { type: 'module', name: 'codec' })
  const api = Comlink.wrap<CodecApi>(worker)
  return {
    api,
    dispose() {
      api[Comlink.releaseProxy]()
      worker.terminate()
    },
  }
}
