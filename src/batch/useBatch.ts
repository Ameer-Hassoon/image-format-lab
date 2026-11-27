import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_SETTINGS } from '../lab/useLab'
import type { FormatId, SourceFormat } from '../lib/formats'
import { encodeAndMeasure, encodeParams, loadSource, prepareReference } from '../lib/pipeline'
import type { Chroma, ConvertSettings, Effort } from '../lib/types'
import { CodecPool, PoolDisposedError } from '../worker/pool'

export interface BatchSettings {
  format: FormatId
  quality: number
  lossless: boolean
  effort: Effort
  chroma: Chroma
  /** Longest side in pixels, or 0 to keep each image's size. */
  maxSide: number
}

export interface BatchResult {
  sourceFormat: SourceFormat
  sourceBytes: number
  sourceWidth: number
  sourceHeight: number
  format: FormatId
  bytes: number
  width: number
  height: number
  psnr: number
  ssim: number
  ms: number
  blob: Blob
}

export interface BatchItem {
  id: number
  file: File
  status: 'waiting' | 'running' | 'done' | 'error'
  result?: BatchResult
}

export const MAX_SIDE_OPTIONS = [0, 2048, 1280, 800] as const

let nextId = 1

/** Settings for one file: the batch settings plus a size that respects the longest-side limit. */
export function fileSettings(b: BatchSettings, width: number, height: number): ConvertSettings {
  const scale = b.maxSide ? Math.min(1, b.maxSide / Math.max(width, height)) : 1
  return {
    ...DEFAULT_SETTINGS,
    format: b.format,
    quality: b.quality,
    lossless: b.lossless,
    effort: b.effort,
    chroma: b.chroma,
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export function useBatch() {
  const [items, setItems] = useState<BatchItem[]>([])
  const [settings, setSettings] = useState<BatchSettings>({
    format: 'webp',
    quality: 75,
    lossless: false,
    effort: 'balanced',
    chroma: '420',
    maxSide: 0,
  })
  const [running, setRunning] = useState(false)
  const [elapsed, setElapsed] = useState<number | null>(null)
  const [workers, setWorkers] = useState(0)
  const pool = useRef<CodecPool | null>(null)

  const stop = useCallback(() => {
    pool.current?.dispose()
    pool.current = null
    setRunning(false)
  }, [])

  useEffect(() => () => pool.current?.dispose(), [])

  const start = useCallback(
    (files: File[]) => {
      stop()
      setElapsed(null)
      setItems(files.map((file) => ({ id: nextId++, file, status: 'waiting' })))
    },
    [stop],
  )

  const clear = useCallback(() => {
    stop()
    setItems([])
    setElapsed(null)
  }, [stop])

  const remove = useCallback((id: number) => setItems((list) => list.filter((i) => i.id !== id)), [])

  const update = (id: number, patch: Partial<BatchItem>) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)))

  const run = useCallback(async () => {
    stop()
    const p = new CodecPool()
    pool.current = p
    setWorkers(p.size)
    setRunning(true)
    setElapsed(null)
    const queue = items.map((i) => ({ ...i, status: 'waiting' as const, result: undefined }))
    setItems(queue)
    const t0 = performance.now()
    try {
      await p.map(queue, async (item, codec) => {
        update(item.id, { status: 'running' })
        const started = performance.now()
        try {
          const src = await loadSource(item.file, codec)
          URL.revokeObjectURL(src.url)
          const s = fileSettings(settings, src.width, src.height)
          const { ref } = await prepareReference(src, s, codec)
          const m = await encodeAndMeasure(ref, encodeParams(s), codec, { visuals: false })
          const result: BatchResult = {
            sourceFormat: src.format,
            sourceBytes: src.bytes,
            sourceWidth: src.width,
            sourceHeight: src.height,
            format: m.format,
            bytes: m.bytes,
            width: m.width,
            height: m.height,
            psnr: m.analysis.error.psnr,
            ssim: m.analysis.ssim,
            ms: performance.now() - started,
            blob: m.blob,
          }
          if (pool.current === p) update(item.id, { status: 'done', result })
        } catch (err) {
          if (err instanceof PoolDisposedError || pool.current !== p) throw err
          console.error(err)
          update(item.id, { status: 'error' })
        }
      })
      if (pool.current === p) setElapsed(performance.now() - t0)
    } catch (err) {
      if (!(err instanceof PoolDisposedError)) console.error(err)
    } finally {
      if (pool.current === p) {
        p.dispose()
        pool.current = null
        setRunning(false)
      }
    }
  }, [items, settings, stop])

  return { items, settings, setSettings, running, elapsed, workers, start, run, stop, clear, remove }
}

export type Batch = ReturnType<typeof useBatch>
