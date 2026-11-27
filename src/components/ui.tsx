import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { FORMATS, type FormatId } from '../lib/formats'
import { pixelsToCanvas } from '../lib/imageio'
import type { Pixels } from '../lib/metrics'

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ')
}

/**
 * Keyboard support for a radio group (WAI-ARIA radio group pattern): the arrow
 * keys move the selection and focus, mirrored for right-to-left layouts, and
 * Home/End jump to the ends. Only the checked option is in the tab order.
 */
export function radioGroupKeys<T>(values: readonly T[], value: T, onChange: (v: T) => void) {
  return (e: KeyboardEvent<HTMLElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
    const n = values.length
    const i = Math.max(0, values.indexOf(value))
    const step: Record<string, number> = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 1, ArrowUp: -1 }
    let next: number
    if (e.key in step) next = (i + step[e.key] + n) % n
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = n - 1
    else return
    e.preventDefault()
    onChange(values[next])
    e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]')[next]?.focus()
  }
}

export function Section({
  id,
  title,
  intro,
  aside,
  children,
}: {
  id: string
  title: string
  intro?: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="border-t border-line py-14 md:py-20">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="max-w-2xl">
          <h2 id={`${id}-title`} className="text-2xl font-semibold tracking-tight md:text-[2.5rem] md:leading-[1.05]">
            {title}
          </h2>
          {intro && <p className="mt-3 text-muted">{intro}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = 'md',
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (v: T) => void
  label: string
  size?: 'sm' | 'md'
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-lg bg-raised p-1"
      onKeyDown={radioGroupKeys(
        options.map((o) => o.value),
        value,
        onChange,
      )}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cx(
              'rounded-md font-medium transition-colors',
              size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm',
              active ? 'bg-panel text-text shadow-sm ring-1 ring-line-strong' : 'text-muted hover:text-text',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function FormatDot({ format, className }: { format: FormatId; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx('inline-block size-2.5 shrink-0 rounded-full', className)}
      style={{ background: FORMATS[format].color }}
    />
  )
}

export function FormatName({ format }: { format: FormatId }) {
  return (
    <span className="ltr inline-flex items-center gap-2 font-semibold">
      <FormatDot format={format} />
      {FORMATS[format].label}
    </span>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  hint?: string
  disabled?: boolean
}) {
  return (
    <label className={cx('flex cursor-pointer items-start gap-3', disabled && 'cursor-not-allowed opacity-50')}>
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden
        className={cx(
          'relative mt-0.5 h-5 w-9 shrink-0 rounded-full ring-1 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-webp',
          checked ? 'bg-accent ring-accent' : 'bg-raised ring-line-strong',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-[inset-inline-start]',
            checked ? 'start-[1.125rem]' : 'start-0.5',
          )}
        />
      </span>
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-faint">{hint}</span>}
      </span>
    </label>
  )
}

/** Renders raw pixels into a canvas element. */
export function PixelCanvas({ pixels, className, label }: { pixels: Pixels; className?: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (ref.current) pixelsToCanvas(pixels, ref.current)
  }, [pixels])
  return <canvas ref={ref} className={className} role={label ? 'img' : undefined} aria-label={label} />
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx('inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent', className)}
    />
  )
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'bad'; children: ReactNode }) {
  const color = tone === 'bad' ? 'var(--color-bad)' : tone === 'warn' ? 'var(--color-warn)' : 'var(--color-webp)'
  return (
    <p className="rounded-e-md border-s-[3px] bg-ink px-3 py-2 text-xs text-muted" style={{ borderColor: color }}>
      {children}
    </p>
  )
}
