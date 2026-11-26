import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { PixelCanvas, Section, Segmented } from '../components/ui'
import { tpl, useI18n } from '../i18n/i18n'
import { errorToHeat, rampColor, type Pixels } from '../lib/metrics'
import type { Conversion } from '../lib/pipeline'

const REGION = 32
const ZOOM = 8

function toCanvas(px: Pixels): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = px.width
  c.height = px.height
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0)
  return c
}

/** Start the inspector on the most damaged area so there is something to see. */
function worstSpot(diff: Pixels, fullW: number, fullH: number) {
  let best = -1
  let at = 0
  for (let i = 0; i < diff.data.length; i += 4) {
    const v = diff.data[i] + diff.data[i + 1] + diff.data[i + 2]
    if (v > best) {
      best = v
      at = i / 4
    }
  }
  const x = ((at % diff.width) + 0.5) * (fullW / diff.width)
  const y = (Math.floor(at / diff.width) + 0.5) * (fullH / diff.height)
  return { x, y }
}

function clampRegion(cx: number, cy: number, w: number, h: number) {
  const size = Math.min(REGION, w, h)
  return {
    x: Math.round(Math.min(Math.max(0, cx - size / 2), w - size)),
    y: Math.round(Math.min(Math.max(0, cy - size / 2), h - size)),
    size,
  }
}

function Zoomed({ source, region, label }: { source: HTMLCanvasElement; region: { x: number; y: number; size: number }; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    c.width = region.size * ZOOM
    c.height = region.size * ZOOM
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.drawImage(source, region.x, region.y, region.size, region.size, 0, 0, c.width, c.height)
  }, [source, region])
  return (
    <figure className="flex flex-col gap-2">
      <canvas ref={ref} className="pixelated checker aspect-square w-full rounded-md ring-1 ring-line" role="img" aria-label={label} />
      <figcaption className="text-xs text-muted">{label}</figcaption>
    </figure>
  )
}

function PixelInspector({ conversion }: { conversion: Conversion }) {
  const { t } = useI18n()
  const { ref, out } = conversion
  const refCanvas = useMemo(() => toCanvas(ref), [ref])
  const outCanvas = useMemo(() => toCanvas(out), [out])
  const [center, setCenter] = useState(() =>
    conversion.analysis.diffMap ? worstSpot(conversion.analysis.diffMap, ref.width, ref.height) : { x: ref.width / 2, y: ref.height / 2 },
  )
  const region = clampRegion(center.x, center.y, ref.width, ref.height)

  // Amplified difference for just the inspected region.
  const diffCanvas = useMemo(() => {
    const { x, y, size } = region
    const d = new Uint8ClampedArray(size * size * 4)
    for (let yy = 0; yy < size; yy++) {
      for (let xx = 0; xx < size; xx++) {
        const i = ((y + yy) * ref.width + (x + xx)) * 4
        const e = Math.max(
          Math.abs(ref.data[i] - out.data[i]),
          Math.abs(ref.data[i + 1] - out.data[i + 1]),
          Math.abs(ref.data[i + 2] - out.data[i + 2]),
        )
        const [r, g, b] = rampColor(errorToHeat(e))
        const o = (yy * size + xx) * 4
        d[o] = r
        d[o + 1] = g
        d[o + 2] = b
        d[o + 3] = 255
      }
    }
    return toCanvas({ data: d, width: size, height: size })
  }, [region.x, region.y, region.size, ref, out])

  const thumb = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = thumb.current
    if (!c) return
    const s = Math.min(1, 520 / ref.width)
    c.width = Math.round(ref.width * s)
    c.height = Math.round(ref.height * s)
    const ctx = c.getContext('2d')!
    ctx.drawImage(refCanvas, 0, 0, c.width, c.height)
    ctx.strokeStyle = '#fcd68a'
    ctx.lineWidth = 2
    ctx.strokeRect(region.x * s - 1, region.y * s - 1, Math.max(4, region.size * s) + 2, Math.max(4, region.size * s) + 2)
  }, [refCanvas, ref.width, ref.height, region.x, region.y, region.size])

  const onPick = (e: MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setCenter({ x: ((e.clientX - r.left) / r.width) * ref.width, y: ((e.clientY - r.top) / r.height) * ref.height })
  }

  return (
    <div className="mt-12">
      <h3 className="text-lg font-semibold">{t.changes.inspector}</h3>
      <p className="mt-1 text-sm text-muted">{t.changes.inspectorHint}</p>
      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" dir="ltr">
        <div>
          <canvas ref={thumb} onClick={onPick} className="checker w-full cursor-crosshair rounded-md ring-1 ring-line" />
          <p className="num mt-2 text-xs text-faint" dir="auto">
            {tpl(t.changes.region, { size: region.size, x: region.x, y: region.y })}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Zoomed source={refCanvas} region={region} label={t.changes.original} />
          <Zoomed source={outCanvas} region={region} label={t.changes.converted} />
          <Zoomed source={diffCanvas} region={{ x: 0, y: 0, size: region.size }} label={t.changes.difference} />
        </div>
      </div>
    </div>
  )
}

export function ChangesSection({ conversion }: { conversion: Conversion }) {
  const { t } = useI18n()
  const [tab, setTab] = useState<'pixel' | 'ssim'>('pixel')
  const a = conversion.analysis
  const map = tab === 'pixel' ? a.diffMap : a.ssimMap
  return (
    <Section
      id="changes"
      title={t.changes.title}
      intro={t.changes.intro}
      aside={
        <Segmented
          label={t.changes.title}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'pixel', label: t.changes.pixelTab },
            { value: 'ssim', label: t.changes.ssimTab },
          ]}
        />
      }
    >
      <div className="rounded-2xl bg-panel p-3 ring-1 ring-line md:p-5">
        {map && (
          <PixelCanvas
            pixels={map}
            className="mx-auto block h-auto max-h-[70vh] w-full rounded-md object-contain"
            label={tab === 'pixel' ? t.changes.pixelTab : t.changes.ssimTab}
          />
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
          <span>{tab === 'pixel' ? t.changes.pixelNote : t.changes.ssimNote}</span>
          <span className="flex items-center gap-2" dir="ltr">
            <span className="h-2 w-40 rounded-full" style={{ background: 'linear-gradient(90deg, #0a1022, #382c78, #a78bfa, #fdba8c, #fff4d6)' }} />
          </span>
        </div>
      </div>
      <PixelInspector key={conversion.id} conversion={conversion} />
    </Section>
  )
}
