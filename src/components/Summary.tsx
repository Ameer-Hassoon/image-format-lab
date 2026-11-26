import { useEffect, useState } from 'react'
import { useI18n } from '../i18n/i18n'
import { compressionRatio, efficiencyScore, savedFraction, verdict, VERDICT_TONE } from '../lib/analysis'
import { FORMATS } from '../lib/formats'
import { fmt, formatBytes, formatDb, formatMs, formatPercent } from '../lib/format-numbers'
import type { Conversion, SourceImage } from '../lib/pipeline'
import { cx } from './ui'

const TONE_COLOR = { great: 'var(--color-great)', ok: 'var(--color-ok)', warn: 'var(--color-warn)', bad: 'var(--color-bad)' }

export function Stepper({ stage }: { stage: 1 | 2 | 3 | 4 }) {
  const { t } = useI18n()
  const steps = [t.steps.upload, t.steps.select, t.steps.convert, t.steps.compare]
  return (
    <ol aria-label={t.steps.label} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {steps.map((label, i) => {
        const n = i + 1
        const done = n < stage
        const current = n === stage
        return (
          <li key={label} className="flex items-center gap-2" aria-current={current ? 'step' : undefined}>
            <span
              className={cx(
                'num flex size-5 items-center justify-center rounded-full text-[11px] font-semibold',
                done ? 'bg-png text-ink' : current ? 'bg-raised text-text ring-1 ring-png' : 'bg-raised text-faint',
              )}
            >
              {n}
            </span>
            <span className={cx(current ? 'font-medium text-text' : done ? 'text-muted' : 'text-faint')}>{label}</span>
            {n < 4 && <span aria-hidden className="mx-1 h-px w-5 bg-line-strong" />}
          </li>
        )
      })}
    </ol>
  )
}

function Readout({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div className="flex flex-col gap-1 px-4 py-4 md:px-5">
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="num ltr text-xl font-semibold tracking-tight md:text-2xl" style={color ? { color } : undefined}>
        {value}
      </dd>
      {sub && <dd className="num ltr text-xs text-muted">{sub}</dd>}
    </div>
  )
}

export function SummaryStrip({ source, conversion }: { source: SourceImage; conversion: Conversion }) {
  const { t } = useI18n()
  const a = conversion.analysis
  const saved = savedFraction(source.bytes, conversion.bytes)
  const grew = saved < 0
  const v = verdict(a.error.mse, a.ssim)
  const tone = TONE_COLOR[VERDICT_TONE[v]]
  const color = FORMATS[conversion.format].color

  // Hide the cue once the reader starts scrolling into the analysis.
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 400)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <section aria-label={t.summary.title} className="mt-6">
      <div className="overflow-hidden rounded-2xl bg-panel ring-1 ring-line">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3">
          <span className="inline-flex items-center gap-2 text-sm font-semibold" style={{ color: tone }}>
            <span aria-hidden className="size-2 rounded-full" style={{ background: tone }} />
            {t.quality.verdicts[v].title}
          </span>
          <span className="text-sm text-muted">{t.quality.verdicts[v].body}</span>
        </div>
        <dl className="grid grid-cols-2 divide-line sm:grid-cols-3 lg:grid-cols-6 [&>*]:border-line [&>*]:border-b lg:[&>*]:border-b-0 lg:[&>*:not(:first-child)]:border-s">
          <Readout
            label={t.summary.size}
            value={formatBytes(conversion.bytes)}
            sub={`${formatBytes(source.bytes)} → ${formatBytes(conversion.bytes)}`}
            color={color}
          />
          <Readout
            label={grew ? t.summary.grew : t.summary.saved}
            value={formatPercent(Math.abs(saved))}
            color={grew ? 'var(--color-bad)' : 'var(--color-great)'}
          />
          <Readout label={t.summary.ratio} value={`${fmt.two(compressionRatio(source.bytes, conversion.bytes))} : 1`} />
          <Readout label={t.summary.psnr} value={formatDb(a.error.psnr)} />
          <Readout label={t.summary.ssim} value={fmt.three(a.ssim)} color={tone} />
          <Readout
            label={t.summary.efficiency}
            value={`${fmt.one(efficiencyScore(source.bytes, conversion.bytes, a.ssim))}`}
            sub={`${t.summary.time}: ${formatMs(conversion.totalMs)}`}
          />
        </dl>
      </div>
      <a
        href="#size"
        className={cx(
          'mx-auto mt-5 flex w-fit items-center gap-2 rounded-full px-4 py-2 text-sm text-muted transition-opacity hover:text-text',
          scrolled && 'pointer-events-none opacity-0',
        )}
      >
        {t.summary.scrollCue}
        <svg viewBox="0 0 24 24" className="size-4 motion-safe:animate-bounce" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </a>
    </section>
  )
}

const NAV_IDS = ['size', 'quality', 'changes', 'color', 'properties', 'formats', 'curve', 'learn'] as const

export function SectionNav() {
  const { t } = useI18n()
  const [active, setActive] = useState<string>('size')
  useEffect(() => {
    const els = NAV_IDS.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e)
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) setActive(visible[0].target.id)
      },
      { rootMargin: '-20% 0px -60% 0px' },
    )
    els.forEach((e) => io.observe(e))
    return () => io.disconnect()
  }, [])
  return (
    <nav aria-label={t.nav.label} className="sticky top-0 z-20 -mx-4 border-b border-line bg-ink/90 px-4 backdrop-blur md:-mx-8 md:px-8">
      <ul className="flex gap-1 overflow-x-auto py-2 text-sm [scrollbar-width:none]">
        {NAV_IDS.map((id) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={active === id ? 'true' : undefined}
              className={cx(
                'block whitespace-nowrap rounded-md px-3 py-1.5',
                active === id ? 'bg-raised font-medium text-text' : 'text-muted hover:text-text',
              )}
            >
              {t.nav[id]}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
