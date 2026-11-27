import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useI18n } from '../i18n/i18n'
import { FORMATS, formatLabel } from '../lib/formats'
import { formatBytes } from '../lib/format-numbers'
import type { Conversion, SourceImage } from '../lib/pipeline'
import { cx, PixelCanvas, Segmented, Spinner } from './ui'

type Mode = 'slider' | 'side' | 'difference'

function Tag({ label, detail, color }: { label: string; detail: string; color: string }) {
  return (
    <span className="pointer-events-none inline-flex flex-col rounded-md bg-black/70 px-2.5 py-1.5 text-xs leading-tight text-white backdrop-blur-sm">
      <span className="text-white/65">{label}</span>
      <span className="num ltr inline-flex items-center gap-1.5 font-semibold">
        <span aria-hidden className="size-2 rounded-full" style={{ background: color }} />
        {detail}
      </span>
    </span>
  )
}

export function Viewer({ source, conversion, busy }: { source: SourceImage; conversion: Conversion | null; busy: boolean }) {
  const { t } = useI18n()
  const [mode, setMode] = useState<Mode>('slider')
  const [pos, setPos] = useState(50)
  const stage = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  const w = conversion?.width ?? source.width
  const h = conversion?.height ?? source.height
  const aspect = w / h
  const outColor = conversion ? FORMATS[conversion.format].color : '#8d9096'
  const beforeDetail = `${formatLabel(source.format)}  ${formatBytes(source.bytes)}`
  const afterDetail = conversion ? `${FORMATS[conversion.format].label}  ${formatBytes(conversion.bytes)}` : '…'

  const moveTo = useCallback((clientX: number) => {
    const el = stage.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)))
  }, [])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    moveTo(e.clientX)
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) moveTo(e.clientX)
  }
  const onPointerUp = () => {
    dragging.current = false
  }
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2
    if (e.key === 'ArrowLeft') setPos((p) => Math.max(0, p - step))
    else if (e.key === 'ArrowRight') setPos((p) => Math.min(100, p + step))
    else if (e.key === 'Home') setPos(0)
    else if (e.key === 'End') setPos(100)
    else return
    e.preventDefault()
  }

  // Fit the image inside the stage: full width, but never taller than 68% of the viewport.
  const boxStyle = { aspectRatio: String(aspect), width: `min(100%, calc(68vh * ${aspect}))` }

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5">
        <Segmented<Mode>
          label={t.viewer.label}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'slider', label: t.viewer.slider },
            { value: 'side', label: t.viewer.sideBySide },
            { value: 'difference', label: t.viewer.difference },
          ]}
        />
        {mode === 'difference' && <p className="text-xs text-faint">{t.viewer.differenceNote}</p>}
      </div>

      <div className="relative flex min-h-[320px] flex-1 items-center justify-center bg-stage p-4 md:p-6" dir="ltr">
        {mode === 'slider' && (
          <div
            ref={stage}
            className="checker relative cursor-ew-resize touch-none select-none overflow-hidden rounded-lg"
            style={boxStyle}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <img src={source.url} alt={t.viewer.original} className="absolute inset-0 size-full object-contain" draggable={false} />
            {conversion && (
              <img
                src={conversion.url}
                alt={t.viewer.converted}
                className="absolute inset-0 size-full object-contain"
                style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
                draggable={false}
              />
            )}
            {conversion && (
              <>
                <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2" style={{ left: `${pos}%`, background: outColor }} />
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label={t.viewer.handle}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(pos)}
                  onKeyDown={onKey}
                  className="absolute top-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-text shadow-lg ring-2"
                  style={{ left: `${pos}%`, ['--tw-ring-color' as string]: outColor }}
                >
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M9 6l-6 6 6 6M15 6l6 6-6 6" />
                  </svg>
                </div>
              </>
            )}
            <div className="absolute start-2 top-2">
              <Tag label={t.viewer.original} detail={beforeDetail} color="#ffffff" />
            </div>
            <div className="absolute end-2 top-2">
              <Tag label={t.viewer.converted} detail={afterDetail} color={outColor} />
            </div>
          </div>
        )}

        {mode === 'side' && (
          <div className="grid w-full gap-3 sm:grid-cols-2">
            {[
              { url: source.url, label: t.viewer.original, detail: beforeDetail, color: '#ffffff' },
              { url: conversion?.url, label: t.viewer.converted, detail: afterDetail, color: outColor },
            ].map((p) => (
              <figure key={p.label} className="flex flex-col gap-2">
                <div className="checker relative overflow-hidden rounded-lg" style={{ aspectRatio: String(aspect) }}>
                  {p.url && <img src={p.url} alt={p.label} className="absolute inset-0 size-full object-contain" />}
                </div>
                <figcaption className="flex items-baseline justify-between text-xs text-white">
                  <span className="text-white/65">{p.label}</span>
                  <span className="num ltr inline-flex items-center gap-1.5 font-semibold">
                    <span aria-hidden className="size-2 rounded-full" style={{ background: p.color }} />
                    {p.detail}
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        )}

        {mode === 'difference' && (
          <div className="relative overflow-hidden rounded-lg bg-black" style={boxStyle}>
            {conversion?.analysis.diffMap ? (
              <PixelCanvas pixels={conversion.analysis.diffMap} className="size-full object-contain" label={t.viewer.difference} />
            ) : null}
          </div>
        )}

        {(busy || !conversion) && (
          <div
            className={cx(
              'absolute inset-0 flex items-center justify-center',
              busy ? 'bg-stage/50' : 'pointer-events-none',
            )}
            role="status"
          >
            {busy ? (
              <span className="flex items-center gap-3 rounded-lg bg-panel px-4 py-2 text-sm font-medium shadow-lg">
                <Spinner /> {t.settings.converting}
              </span>
            ) : null}
          </div>
        )}
      </div>
    </div>
  )
}
