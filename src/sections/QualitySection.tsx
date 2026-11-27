import { Notice, Section } from '../components/ui'
import { tpl, useI18n } from '../i18n/i18n'
import { verdict, VERDICT_TONE } from '../lib/analysis'
import { fmt, formatDb, formatPercent } from '../lib/format-numbers'
import type { Conversion } from '../lib/pipeline'

const TONE_COLOR = { great: 'var(--color-great)', ok: 'var(--color-ok)', warn: 'var(--color-warn)', bad: 'var(--color-bad)' }

/** Where an SSIM value sits on the 0.8-1.0 scale where all the interesting differences happen. */
function SsimScale({ value }: { value: number }) {
  const marks = [0.8, 0.85, 0.9, 0.95, 1]
  const pos = (v: number) => Math.min(100, Math.max(0, ((v - 0.8) / 0.2) * 100))
  return (
    <div className="mt-6" dir="ltr">
      <div className="relative h-2 rounded-full" style={{ background: 'linear-gradient(90deg, var(--color-bad), var(--color-warn) 40%, var(--color-ok) 62%, var(--color-great) 85%)' }}>
        <div
          className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text shadow-[0_0_0_3px_var(--color-panel)] ring-1 ring-text/20"
          style={{ left: `${pos(value)}%` }}
        />
      </div>
      <div className="relative mt-2 h-4 text-[11px] text-faint">
        {marks.map((m) => (
          <span key={m} className="num absolute -translate-x-1/2" style={{ left: `${pos(m)}%` }}>
            {m === 1 ? '1.00' : m.toFixed(2)}
          </span>
        ))}
      </div>
    </div>
  )
}

export function QualitySection({ conversion }: { conversion: Conversion }) {
  const { t } = useI18n()
  const a = conversion.analysis
  const e = a.error
  const v = verdict(e.mse, a.ssim)
  const tone = TONE_COLOR[VERDICT_TONE[v]]

  const rows: [string, string, string][] = [
    [t.quality.psnr, formatDb(e.psnr), t.quality.psnrHint],
    [t.quality.ssim, fmt.three(a.ssim), t.quality.ssimHint],
    ...(a.msSsim !== undefined ? [[t.quality.msssim, fmt.three(a.msSsim), t.quality.msssimHint] as [string, string, string]] : []),
    [t.quality.mse, fmt.two(e.mse), t.quality.mseHint],
    [t.quality.maxError, `${e.maxError} / 255`, t.quality.maxErrorHint],
    [t.quality.changed, formatPercent(e.changedRatio), t.quality.changedHint],
    [t.quality.visible, formatPercent(e.visibleChangeRatio, 2), t.quality.visibleHint],
    [t.quality.deltaE, fmt.two(a.color.meanDeltaE), t.quality.deltaEHint],
    [t.quality.deltaE95, fmt.two(a.color.p95DeltaE), t.quality.deltaE95Hint],
  ]

  const channels: [string, number, string][] = [
    [t.quality.red, e.psnrR, '#c22f3a'],
    [t.quality.green, e.psnrG, '#17806a'],
    [t.quality.blue, e.psnrB, '#2f5fcc'],
  ]

  return (
    <Section id="quality" title={t.quality.title} intro={t.quality.intro}>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <p className="text-sm text-faint">{t.quality.ssim}</p>
          <p className="num font-display text-[4rem] font-semibold leading-none tracking-tight" style={{ color: tone }}>
            {fmt.three(a.ssim)}
          </p>
          <p className="mt-4 text-xl font-semibold" style={{ color: tone }}>
            {t.quality.verdicts[v].title}
          </p>
          <p className="mt-1 text-muted">{t.quality.verdicts[v].body}</p>
          <SsimScale value={a.ssim} />

          <h3 className="mt-10 font-semibold">{t.quality.perChannel}</h3>
          <ul className="mt-3 flex flex-col gap-2">
            {channels.map(([label, value, color]) => {
              const pct = Number.isFinite(value) ? Math.min(100, (value / 60) * 100) : 100
              return (
                <li key={label} className="grid grid-cols-[4.5rem_1fr_5.5rem] items-center gap-3 text-sm">
                  <span className="text-muted">{label}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-raised" dir="ltr">
                    <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
                  </span>
                  <span className="num ltr text-end font-medium">{formatDb(value)}</span>
                </li>
              )
            })}
          </ul>

          <div className="mt-8 flex flex-col gap-2">
            <Notice>{t.quality.noGain}</Notice>
            <Notice>{t.quality.measuredAgainst}</Notice>
            {a.ssimDownsample > 1 && <Notice>{tpl(t.quality.downsampled, { f: a.ssimDownsample })}</Notice>}
          </div>
        </div>

        <div className="relative min-w-0 overflow-x-auto">
          <table className="w-full min-w-[30rem] text-sm">
            <thead>
              <tr className="border-b border-line text-start text-xs text-faint">
                <th scope="col" className="py-2 pe-4 text-start font-medium">{t.quality.metric}</th>
                <th scope="col" className="py-2 pe-4 text-end font-medium">{t.quality.value}</th>
                <th scope="col" className="py-2 text-start font-medium">{t.quality.meaning}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, value, hint]) => (
                <tr key={label} className="border-b border-line/70 align-top">
                  <th scope="row" className="py-3 pe-4 text-start font-medium">{label}</th>
                  <td className="num ltr whitespace-nowrap py-3 pe-4 text-end font-semibold">{value}</td>
                  <td className="py-3 text-muted">{hint}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Section>
  )
}
