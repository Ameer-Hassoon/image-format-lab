import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormatId, SourceFormat } from '../lib/formats'
import { ImageLoadError } from '../lib/imageio'
import {
  compareAllFormats,
  convert,
  findQuality,
  prepareReference,
  loadSource,
  qualityCurve,
  svgSkipReason,
  type CompareRow,
  type Conversion,
  type CurvePoint,
  type SearchStep,
  type SearchTarget,
  type SourceImage,
  type SvgSkipReason,
} from '../lib/pipeline'
import type { ConvertSettings } from '../lib/types'
import { spawnCodec, type Codec } from '../worker/client'
import { CodecPool } from '../worker/pool'

export type LabError =
  | { kind: 'unsupported' | 'tooLarge' | 'unreadable' }
  | { kind: 'convertFailed'; detail: string }

export type TaskStatus = 'idle' | 'running' | 'done' | 'error'

export interface CompareState {
  status: TaskStatus
  rows: CompareRow[]
  svgSkipped: SvgSkipReason
  quality: number
  /** Unique colours in the reference, shown when SVG is skipped. */
  colors: number
}

export interface SearchState {
  status: TaskStatus
  target: SearchTarget | null
  steps: SearchStep[]
  quality: number | null
}

export interface CurveState {
  status: TaskStatus
  points: CurvePoint[]
  size: { width: number; height: number } | null
}

export const DEFAULT_SETTINGS: ConvertSettings = {
  format: 'webp',
  quality: 75,
  lossless: false,
  effort: 'balanced',
  chroma: '420',
  width: 0,
  height: 0,
  keepAspect: true,
  grayscale: false,
  background: '#ffffff',
  svgColors: 16,
  svgDetail: 'medium',
}

/** A sensible first target for each input format. */
function defaultTarget(f: SourceFormat): FormatId {
  switch (f) {
    case 'webp':
      return 'avif'
    case 'svg':
      return 'png'
    default:
      return 'webp'
  }
}

const IDLE_COMPARE: CompareState = { status: 'idle', rows: [], svgSkipped: null, quality: 0, colors: 0 }
const IDLE_SEARCH: SearchState = { status: 'idle', target: null, steps: [], quality: null }
const IDLE_CURVE: CurveState = { status: 'idle', points: [], size: null }

export function settingsChanged(a: ConvertSettings, b: ConvertSettings): boolean {
  return (Object.keys(a) as (keyof ConvertSettings)[]).some((k) => a[k] !== b[k])
}

export function useLab() {
  const mainCodec = useRef<Codec | null>(null)
  const bgPool = useRef<CodecPool | null>(null)
  /** True while the background pool is working; an idle pool is reused instead of restarted. */
  const bgBusy = useRef(false)
  const searchCodec = useRef<Codec | null>(null)
  /** Increments on every new job so late results from cancelled work are dropped. */
  const jobId = useRef(0)
  /** True while the main worker is busy with a conversion. */
  const inFlight = useRef(false)
  /** Pending automatic re-conversion after a settings change. */
  const autoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const [source, setSource] = useState<SourceImage | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<LabError | null>(null)
  const [settings, setSettings] = useState<ConvertSettings>(DEFAULT_SETTINGS)
  const [conversion, setConversion] = useState<Conversion | null>(null)
  const [converting, setConverting] = useState(false)
  const [compare, setCompare] = useState<CompareState>(IDLE_COMPARE)
  const [curve, setCurve] = useState<CurveState>(IDLE_CURVE)
  const [search, setSearch] = useState<SearchState>(IDLE_SEARCH)

  const codec = useCallback(() => {
    if (!mainCodec.current) mainCodec.current = spawnCodec()
    return mainCodec.current
  }, [])

  /**
   * Stops background work. A busy pool has to be terminated to cancel its
   * encodes; an idle one is kept so the next run skips starting four workers
   * and loading the codecs again.
   */
  const stopBackground = useCallback((force = false) => {
    if (bgPool.current && (bgBusy.current || force)) {
      bgPool.current.dispose()
      bgPool.current = null
    }
    bgBusy.current = false
  }, [])

  const stopSearch = useCallback(() => {
    searchCodec.current?.dispose()
    searchCodec.current = null
  }, [])

  /** Cancels whatever the main worker is doing by replacing it. */
  const resetMain = useCallback(() => {
    mainCodec.current?.dispose()
    mainCodec.current = null
  }, [])

  useEffect(
    () => () => {
      clearTimeout(autoTimer.current)
      mainCodec.current?.dispose()
      bgPool.current?.dispose()
      searchCodec.current?.dispose()
    },
    [],
  )

  const startBackground = useCallback(
    async (conv: Conversion, src: SourceImage, job: number) => {
      stopBackground()
      const pool = bgPool.current ?? new CodecPool()
      bgPool.current = pool
      bgBusy.current = true
      const alive = () => jobId.current === job && bgPool.current === pool
      const skip = svgSkipReason(conv.analysis.refInfo.uniqueColors, src.format)
      setCompare({
        status: 'running',
        rows: [],
        svgSkipped: skip,
        quality: conv.settings.quality,
        colors: conv.analysis.refInfo.uniqueColors,
      })
      setCurve(IDLE_CURVE)
      const order: FormatId[] = ['jpg', 'png', 'webp', 'avif', 'svg']
      try {
        const rows: CompareRow[] = []
        await compareAllFormats(conv.ref, conv.settings, pool, skip === null, (row) => {
          if (!alive()) return
          rows.push(row)
          rows.sort((x, y) => order.indexOf(x.format) - order.indexOf(y.format))
          setCompare((c) => ({ ...c, rows: [...rows] }))
        })
        if (!alive()) return
        setCompare((c) => ({ ...c, status: 'done' }))

        setCurve({ status: 'running', points: [], size: null })
        const points: CurvePoint[] = []
        const size = await qualityCurve(conv.ref, conv.settings, pool, (p) => {
          if (!alive()) return
          points.push(p)
          setCurve((c) => ({ ...c, points: [...points] }))
        })
        if (!alive()) return
        setCurve({ status: 'done', points: [...points], size })
      } catch (err) {
        if (!alive()) return
        console.error(err)
        setCompare((c) => (c.status === 'running' ? { ...c, status: 'error' } : c))
        setCurve((c) => ({ ...c, status: 'error' }))
      } finally {
        if (bgPool.current === pool) bgBusy.current = false
      }
    },
    [stopBackground],
  )

  const runConversion = useCallback(
    async (src: SourceImage, s: ConvertSettings) => {
      const job = ++jobId.current
      clearTimeout(autoTimer.current)
      stopBackground()
      stopSearch()
      setSearch(IDLE_SEARCH)
      // A newer request wins: stop the old encode instead of queueing behind it.
      if (inFlight.current) resetMain()
      inFlight.current = true
      setConverting(true)
      setError(null)
      try {
        const conv = await convert(src, s, codec())
        if (jobId.current !== job) {
          URL.revokeObjectURL(conv.url)
          return
        }
        inFlight.current = false
        setConversion((old) => {
          if (old) URL.revokeObjectURL(old.url)
          return conv
        })
        setConverting(false)
        void startBackground(conv, src, job)
      } catch (err) {
        if (jobId.current !== job) return
        inFlight.current = false
        console.error(err)
        setConverting(false)
        setError({ kind: 'convertFailed', detail: err instanceof Error ? err.message : String(err) })
      }
    },
    [codec, resetMain, startBackground, stopBackground, stopSearch],
  )

  const load = useCallback(
    async (file: File) => {
      const job = ++jobId.current
      clearTimeout(autoTimer.current)
      stopBackground()
      if (inFlight.current) {
        resetMain()
        inFlight.current = false
      }
      setLoading(true)
      setConverting(false)
      setError(null)
      try {
        const src = await loadSource(file, codec())
        if (jobId.current !== job) return
        setSource((old) => {
          if (old) URL.revokeObjectURL(old.url)
          return src
        })
        setConversion((old) => {
          if (old) URL.revokeObjectURL(old.url)
          return null
        })
        setCompare(IDLE_COMPARE)
        setCurve(IDLE_CURVE)
        const next: ConvertSettings = {
          ...settings,
          format: defaultTarget(src.format),
          width: src.width,
          height: src.height,
        }
        setSettings(next)
        setLoading(false)
        // Show results straight away with sensible defaults; the user can refine and convert again.
        void runConversion(src, next)
      } catch (err) {
        if (jobId.current !== job) return
        setLoading(false)
        if (err instanceof ImageLoadError) setError({ kind: err.code })
        else setError({ kind: 'unreadable' })
      }
    },
    [codec, resetMain, runConversion, settings, stopBackground],
  )

  const convertNow = useCallback(() => {
    if (source) void runConversion(source, settings)
  }, [runConversion, settings, source])

  /**
   * Changing any setting re-runs the conversion, so picking a format shows that
   * format straight away. Rapid changes (dragging a slider, typing a width) are
   * collapsed into one conversion after a short pause.
   */
  const updateSettings = useCallback(
    (next: ConvertSettings) => {
      setSettings(next)
      if (!source) return
      clearTimeout(autoTimer.current)
      autoTimer.current = setTimeout(() => void runConversion(source, next), 250)
    },
    [runConversion, source],
  )

  const reset = useCallback(() => {
    jobId.current++
    clearTimeout(autoTimer.current)
    inFlight.current = false
    stopBackground(true)
    stopSearch()
    setSearch(IDLE_SEARCH)
    resetMain()
    setSource((old) => {
      if (old) URL.revokeObjectURL(old.url)
      return null
    })
    setConversion((old) => {
      if (old) URL.revokeObjectURL(old.url)
      return null
    })
    setConverting(false)
    setCompare(IDLE_COMPARE)
    setCurve(IDLE_CURVE)
    setError(null)
  }, [resetMain, stopBackground, stopSearch])

  /**
   * Find the quality setting that meets a target, then convert at that
   * quality so the whole page shows the result.
   */
  const runSearch = useCallback(
    async (target: SearchTarget) => {
      if (!source) return
      clearTimeout(autoTimer.current)
      stopSearch()
      const c = spawnCodec()
      searchCodec.current = c
      const alive = () => searchCodec.current === c
      const base = { ...settings, lossless: false }
      setSearch({ status: 'running', target, steps: [], quality: null })
      try {
        // Prepare from the current settings: the last conversion may predate a size change.
        const { ref } = await prepareReference(source, base, c)
        if (!alive()) return
        const r = await findQuality(ref, base, c, target, (step) => {
          if (alive()) setSearch((st) => ({ ...st, steps: [...st.steps, step] }))
        })
        if (!alive()) return
        searchCodec.current = null
        c.dispose()
        if (r.quality !== null) {
          const next = { ...base, quality: r.quality }
          setSettings(next)
          // runConversion clears the search state, so restore it afterwards.
          await runConversion(source, next)
        }
        setSearch({ status: 'done', target, steps: r.steps, quality: r.quality })
      } catch (err) {
        if (!alive()) return
        console.error(err)
        setSearch((st) => ({ ...st, status: 'error' }))
      }
    },
    [runConversion, settings, source, stopSearch],
  )

  return {
    source,
    loading,
    error,
    clearError: () => setError(null),
    settings,
    setSettings: updateSettings,
    conversion,
    converting,
    compare,
    curve,
    search,
    runSearch,
    load,
    convertNow,
    reset,
  }
}

export type Lab = ReturnType<typeof useLab>
