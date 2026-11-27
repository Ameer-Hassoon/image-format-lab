import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormatId, SourceFormat } from '../lib/formats'
import { ImageLoadError } from '../lib/imageio'
import {
  compareAllFormats,
  convert,
  loadSource,
  qualityCurve,
  svgSkipReason,
  type CompareRow,
  type Conversion,
  type CurvePoint,
  type SourceImage,
  type SvgSkipReason,
} from '../lib/pipeline'
import type { ConvertSettings } from '../lib/types'
import { spawnCodec, type Codec } from '../worker/client'

export type LabError =
  | { kind: 'unsupported' | 'tooLarge' | 'unreadable' }
  | { kind: 'convertFailed'; detail: string }

export type TaskStatus = 'idle' | 'running' | 'done' | 'error'

export interface CompareState {
  status: TaskStatus
  rows: CompareRow[]
  current: FormatId | null
  svgSkipped: SvgSkipReason
  quality: number
  /** Unique colours in the reference, shown when SVG is skipped. */
  colors: number
}

export interface CurveState {
  status: TaskStatus
  points: CurvePoint[]
  size: { width: number; height: number } | null
}

const DEFAULT_SETTINGS: ConvertSettings = {
  format: 'webp',
  quality: 75,
  lossless: false,
  effort: 'balanced',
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

const IDLE_COMPARE: CompareState = { status: 'idle', rows: [], current: null, svgSkipped: null, quality: 0, colors: 0 }
const IDLE_CURVE: CurveState = { status: 'idle', points: [], size: null }

export function settingsChanged(a: ConvertSettings, b: ConvertSettings): boolean {
  return (Object.keys(a) as (keyof ConvertSettings)[]).some((k) => a[k] !== b[k])
}

export function useLab() {
  const mainCodec = useRef<Codec | null>(null)
  const bgCodec = useRef<Codec | null>(null)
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

  const codec = useCallback(() => {
    if (!mainCodec.current) mainCodec.current = spawnCodec()
    return mainCodec.current
  }, [])

  const stopBackground = useCallback(() => {
    bgCodec.current?.dispose()
    bgCodec.current = null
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
      bgCodec.current?.dispose()
    },
    [],
  )

  const startBackground = useCallback(
    async (conv: Conversion, src: SourceImage, job: number) => {
      stopBackground()
      const bg = spawnCodec()
      bgCodec.current = bg
      const alive = () => jobId.current === job && bgCodec.current === bg
      const skip = svgSkipReason(conv.analysis.refInfo.uniqueColors, src.format)
      setCompare({
        status: 'running',
        rows: [],
        current: 'jpg',
        svgSkipped: skip,
        quality: conv.settings.quality,
        colors: conv.analysis.refInfo.uniqueColors,
      })
      setCurve(IDLE_CURVE)
      try {
        const rows: CompareRow[] = []
        await compareAllFormats(conv.ref, conv.settings, bg, skip === null, (row) => {
          if (!alive()) return
          rows.push(row)
          const order: FormatId[] = ['jpg', 'png', 'webp', 'avif', 'svg']
          const next = order[order.indexOf(row.format) + 1] ?? null
          setCompare((c) => ({ ...c, rows: [...rows], current: next === 'svg' && skip ? null : next }))
        })
        if (!alive()) return
        setCompare((c) => ({ ...c, status: 'done', current: null }))

        setCurve({ status: 'running', points: [], size: null })
        const points: CurvePoint[] = []
        const size = await qualityCurve(conv.ref, conv.settings, bg, (p) => {
          if (!alive()) return
          points.push(p)
          setCurve((c) => ({ ...c, points: [...points] }))
        })
        if (!alive()) return
        setCurve({ status: 'done', points: [...points], size })
      } catch (err) {
        if (!alive()) return
        console.error(err)
        setCompare((c) => (c.status === 'running' ? { ...c, status: 'error', current: null } : c))
        setCurve((c) => ({ ...c, status: 'error' }))
      } finally {
        if (bgCodec.current === bg) {
          bg.dispose()
          bgCodec.current = null
        }
      }
    },
    [stopBackground],
  )

  const runConversion = useCallback(
    async (src: SourceImage, s: ConvertSettings) => {
      const job = ++jobId.current
      clearTimeout(autoTimer.current)
      stopBackground()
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
    [codec, resetMain, startBackground, stopBackground],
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
    stopBackground()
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
  }, [resetMain, stopBackground])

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
    load,
    convertNow,
    reset,
  }
}

export type Lab = ReturnType<typeof useLab>
