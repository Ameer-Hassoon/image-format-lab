import { FormatName, Section, Spinner, cx } from '../components/ui'
import { tpl, useI18n } from '../i18n/i18n'
import { recommend, RECOMMEND_SSIM, savedFraction } from '../lib/analysis'
import { FORMATS, outputFileName, RASTER_FORMATS, type FormatId } from '../lib/formats'
import { fmt, formatBytes, formatDb, formatMs, formatPercent } from '../lib/format-numbers'
import { downloadBlob } from '../lib/imageio'
import type { SourceImage } from '../lib/pipeline'
import type { CompareState } from '../lab/useLab'

export function FormatsSection({ source, compare }: { source: SourceImage; compare: CompareState }) {
  const { t } = useI18n()
  const rows = compare.rows
  const done = compare.status === 'done'
  const best = done ? recommend(rows) : null
  const maxBytes = Math.max(1, ...rows.map((r) => r.bytes))
  const order: FormatId[] = compare.svgSkipped ? RASTER_FORMATS : [...RASTER_FORMATS, 'svg']
  const pending = order.filter((f) => !rows.some((r) => r.format === f))

  return (
    <Section id="formats" title={t.formats.title} intro={tpl(t.formats.intro, { q: compare.quality || '…' })}>
      {best && (
        <div
          className="mb-6 rounded-2xl p-5 ring-1"
          style={{
            background: `color-mix(in srgb, ${FORMATS[best.pick.format].color} 9%, var(--color-panel))`,
            ['--tw-ring-color' as string]: `color-mix(in srgb, ${FORMATS[best.pick.format].color} 45%, transparent)`,
          }}
        >
          <p className="text-xl font-semibold">
            {tpl(t.formats.best, { format: '' })}
            <span className="ltr" style={{ color: FORMATS[best.pick.format].color }}>
              {FORMATS[best.pick.format].label}
            </span>
          </p>
          <p className="mt-1 max-w-2xl text-sm text-muted">{best.metThreshold ? t.formats.bestMet : t.formats.bestNotMet}</p>
        </div>
      )}

      <div className="relative overflow-x-auto rounded-2xl bg-panel ring-1 ring-line">
        <table className="w-full min-w-[46rem] text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-faint">
              <th scope="col" className="px-5 py-3 text-start font-medium">{t.formats.format}</th>
              <th scope="col" className="px-5 py-3 text-start font-medium">{t.formats.size}</th>
              <th scope="col" className="px-3 py-3 text-end font-medium">{t.formats.vsOriginal}</th>
              <th scope="col" className="px-3 py-3 text-end font-medium">{t.formats.psnr}</th>
              <th scope="col" className="px-3 py-3 text-end font-medium">{t.formats.ssim}</th>
              <th scope="col" className="px-3 py-3 text-end font-medium">{t.formats.time}</th>
              <th scope="col" className="px-5 py-3 text-end font-medium">
                <span className="sr-only">{t.formats.download}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const saved = savedFraction(source.bytes, r.bytes)
              const isBest = best?.pick.format === r.format
              const color = FORMATS[r.format].color
              return (
                <tr key={r.format} className={cx('border-b border-line/60 last:border-0', isBest && 'bg-raised/60')}>
                  <th scope="row" className="px-5 py-3 text-start">
                    <FormatName format={r.format} />
                    {r.format === 'png' && <span className="ms-2 text-xs font-normal text-faint">{t.formats.lossless}</span>}
                  </th>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <span className="num ltr w-20 shrink-0 font-semibold">{formatBytes(r.bytes)}</span>
                      <span className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-ink" dir="ltr">
                        <span className="block h-full rounded-full" style={{ width: `${Math.max(1, (r.bytes / maxBytes) * 100)}%`, background: color }} />
                      </span>
                    </div>
                  </td>
                  <td className={cx('num ltr px-3 py-3 text-end', saved >= 0 ? 'text-great' : 'text-bad')}>
                    {saved >= 0 ? '−' : '+'}
                    {formatPercent(Math.abs(saved))}
                  </td>
                  <td className="num ltr px-3 py-3 text-end">{formatDb(r.psnr)}</td>
                  <td className={cx('num px-3 py-3 text-end font-semibold', r.ssim >= RECOMMEND_SSIM ? 'text-text' : 'text-warn')}>{fmt.three(r.ssim)}</td>
                  <td className="num ltr px-3 py-3 text-end text-muted">{formatMs(r.encodeMs)}</td>
                  <td className="px-5 py-3 text-end">
                    <button
                      type="button"
                      onClick={() => downloadBlob(r.blob, outputFileName(source.name, r.format))}
                      aria-label={tpl(t.formats.downloadAs, { format: FORMATS[r.format].label })}
                      className="rounded-md px-2.5 py-1 text-xs font-medium ring-1 ring-line-strong hover:bg-raised"
                    >
                      {t.formats.download}
                    </button>
                  </td>
                </tr>
              )
            })}
            {compare.status === 'running' &&
              pending.map((f) => (
                <tr key={f} className="border-b border-line/60 text-faint last:border-0">
                  <th scope="row" className="px-5 py-3 text-start font-normal">
                    <FormatName format={f} />
                  </th>
                  <td colSpan={6} className="px-5 py-3">
                    {compare.current === f ? (
                      <span className="inline-flex items-center gap-2">
                        <Spinner className="text-png" />
                        {tpl(t.formats.running, { format: FORMATS[f].label })}
                      </span>
                    ) : (
                      '…'
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {compare.svgSkipped && (
        <p className="mt-3 text-xs text-faint">{tpl(t.formats.svgSkipped, { n: fmt.int(compare.colors) })}</p>
      )}
    </Section>
  )
}
