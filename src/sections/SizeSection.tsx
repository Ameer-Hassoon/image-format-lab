import { Section } from '../components/ui'
import { tpl, useI18n } from '../i18n/i18n'
import { bitsPerPixel, compressionRatio, efficiencyScore, savedFraction } from '../lib/analysis'
import { FORMATS, formatLabel } from '../lib/formats'
import { fmt, formatBytes, formatPercent } from '../lib/format-numbers'
import type { Conversion, SourceImage } from '../lib/pipeline'

function Bar({ label, sub, bytes, max, color, striped }: { label: string; sub: string; bytes: number; max: number; color: string; striped?: boolean }) {
  const pct = Math.max(0.4, (bytes / max) * 100)
  return (
    <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-[13rem_1fr] sm:items-center">
      <div className="flex items-baseline justify-between gap-3 sm:block">
        <div className="text-sm font-medium">{label}</div>
        <div className="num ltr text-xs text-faint">{sub}</div>
      </div>
      <div className="flex items-center gap-3">
        <div className="h-7 flex-1 overflow-hidden rounded-md bg-raised">
          <div
            className="h-full rounded-md transition-[width] duration-700"
            style={{
              width: `${pct}%`,
              background: striped ? `repeating-linear-gradient(135deg, ${color} 0 6px, transparent 6px 12px)` : color,
              opacity: striped ? 0.5 : 1,
            }}
          />
        </div>
        <div className="num ltr w-24 text-end text-sm font-semibold">{formatBytes(bytes)}</div>
      </div>
    </div>
  )
}

export function SizeSection({ source, conversion }: { source: SourceImage; conversion: Conversion }) {
  const { t } = useI18n()
  const saved = savedFraction(source.bytes, conversion.bytes)
  const raw = conversion.width * conversion.height * 4
  const max = Math.max(raw, source.bytes, conversion.bytes)
  const color = FORMATS[conversion.format].color
  const bppIn = bitsPerPixel(source.bytes, source.width, source.height)
  const bppOut = bitsPerPixel(conversion.bytes, conversion.width, conversion.height)
  const score = efficiencyScore(source.bytes, conversion.bytes, conversion.analysis.ssim)

  const body =
    Math.abs(saved) < 0.01
      ? t.size.sameBody
      : saved > 0
        ? tpl(t.size.savedBody, { pct: formatPercent(saved), ratio: `\u2066${fmt.two(compressionRatio(source.bytes, conversion.bytes))} : 1\u2069` })
        : tpl(t.size.grewBody, { pct: formatPercent(-saved) })

  return (
    <Section id="size" title={t.size.title} intro={t.size.intro}>
      <div className="flex flex-col gap-4">
        <Bar
          label={t.size.uncompressed}
          sub={`${conversion.width} × ${conversion.height} × 4 B`}
          bytes={raw}
          max={max}
          color="var(--color-faint)"
          striped
        />
        <Bar label={t.size.original} sub={formatLabel(source.format)} bytes={source.bytes} max={max} color="var(--color-original)" />
        <Bar label={t.size.converted} sub={FORMATS[conversion.format].label} bytes={conversion.bytes} max={max} color={color} />
      </div>
      <p className="mt-6 max-w-2xl text-lg">{body}</p>

      <div className="mt-10 grid gap-8 md:grid-cols-2">
        <div>
          <h3 className="font-semibold">{t.size.bpp}</h3>
          <p className="mt-1 text-sm text-muted">{t.size.bppHint}</p>
          <dl className="mt-4 flex gap-10">
            <div>
              <dt className="text-xs text-faint">{t.size.original}</dt>
              <dd className="num font-display text-3xl font-semibold" style={{ color: 'var(--color-original)' }}>
                {fmt.two(bppIn)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-faint">{t.size.converted}</dt>
              <dd className="num font-display text-3xl font-semibold" style={{ color }}>
                {fmt.two(bppOut)}
              </dd>
            </div>
          </dl>
        </div>
        <div>
          <h3 className="font-semibold">{t.size.efficiency}</h3>
          <p className="mt-1 text-sm text-muted">{t.size.efficiencyHint}</p>
          <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="num font-display text-5xl font-semibold tracking-tight">{fmt.one(score)}</span>
            <span className="text-sm text-faint">/ 100</span>
            <code className="num ltr rounded-md bg-raised px-2 py-1 text-xs text-muted">
              {t.size.efficiencyFormula} = {formatPercent(Math.max(0, saved))} × {fmt.three(conversion.analysis.ssim)} × 100
            </code>
          </div>
        </div>
      </div>
    </Section>
  )
}
