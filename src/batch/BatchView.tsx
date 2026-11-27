import { zipSync } from 'fflate'
import { FormatPicker } from '../components/FormatPicker'
import { cx, FormatName, Segmented, Spinner, Switch } from '../components/ui'
import { tpl, useI18n } from '../i18n/i18n'
import { savedFraction } from '../lib/analysis'
import { toCsv } from '../lib/csv'
import { FORMATS, formatLabel, outputFileName, RASTER_FORMATS, uniqueNames } from '../lib/formats'
import { fmt, formatBytes, formatMs, formatPercent } from '../lib/format-numbers'
import { downloadBlob } from '../lib/imageio'
import type { Effort } from '../lib/types'
import { MAX_SIDE_OPTIONS, type Batch, type BatchItem } from './useBatch'

async function downloadZip(done: BatchItem[]) {
  const names = uniqueNames(done.map((i) => outputFileName(i.file.name, i.result!.format)))
  const entries: Record<string, Uint8Array> = {}
  for (let k = 0; k < done.length; k++) entries[names[k]] = new Uint8Array(await done[k].result!.blob.arrayBuffer())
  // The images are already compressed, so the zip only stores them (level 0).
  const zip = zipSync(entries, { level: 0 })
  downloadBlob(new Blob([zip as BlobPart], { type: 'application/zip' }), 'converted-images.zip')
}

function downloadCsv(done: BatchItem[]) {
  const csv = toCsv(
    ['file', 'source_format', 'source_bytes', 'source_width', 'source_height', 'format', 'bytes', 'width', 'height', 'saved_percent', 'psnr_db', 'ssim', 'time_ms'],
    done.map(({ file, result: r }) => [
      file.name,
      r!.sourceFormat,
      r!.sourceBytes,
      r!.sourceWidth,
      r!.sourceHeight,
      r!.format,
      r!.bytes,
      r!.width,
      r!.height,
      Number((savedFraction(r!.sourceBytes, r!.bytes) * 100).toFixed(2)),
      Number.isFinite(r!.psnr) ? Number(r!.psnr.toFixed(3)) : Infinity,
      Number(r!.ssim.toFixed(5)),
      Math.round(r!.ms),
    ]),
  )
  downloadBlob(new Blob([csv], { type: 'text/csv' }), 'batch-results.csv')
}

export function BatchView({ batch, onBack }: { batch: Batch; onBack: () => void }) {
  const { t } = useI18n()
  const { items, settings: s, setSettings, running } = batch
  const f = FORMATS[s.format]
  const set = (patch: Partial<typeof s>) => setSettings({ ...s, ...patch })
  const done = items.filter((i) => i.status === 'done' && i.result)
  const finished = items.filter((i) => i.status === 'done' || i.status === 'error').length
  const showQuality = !(f.supportsLosslessToggle && s.lossless) && f.supportsQuality
  const totalIn = done.reduce((a, i) => a + i.result!.sourceBytes, 0)
  const totalOut = done.reduce((a, i) => a + i.result!.bytes, 0)
  const meanSsim = done.length ? done.reduce((a, i) => a + i.result!.ssim, 0) / done.length : 0

  return (
    <div className="pb-10 pt-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{tpl(t.batch.title, { n: items.length })}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">{t.batch.intro}</p>
        </div>
        <button type="button" onClick={onBack} className="rounded-md bg-panel px-3 py-1.5 text-sm font-medium ring-1 ring-line-strong hover:bg-raised">
          {t.batch.back}
        </button>
      </div>

      <section aria-label={t.batch.settings} className="grid gap-x-8 gap-y-5 rounded-xl bg-panel p-5 ring-1 ring-line md:grid-cols-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t.settings.format}</span>
          <FormatPicker value={s.format} onChange={(format) => set({ format })} label={t.settings.format} formats={RASTER_FORMATS} />
          {f.supportsLosslessToggle && <Switch checked={s.lossless} onChange={(v) => set({ lossless: v })} label={t.settings.lossless} />}
        </div>
        <div className="flex flex-col gap-2">
          {showQuality ? (
            <>
              <label htmlFor="batch-quality" className="text-sm font-medium">
                {t.settings.quality}
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="batch-quality"
                  type="range"
                  min={1}
                  max={100}
                  value={s.quality}
                  onChange={(e) => set({ quality: Number(e.target.value) })}
                  className="w-full"
                  style={{ ['--accent' as string]: f.color }}
                />
                <output htmlFor="batch-quality" className="num w-9 text-end font-display text-lg font-semibold">
                  {s.quality}
                </output>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">{s.format === 'png' ? t.settings.pngNote : t.settings.losslessHint}</p>
          )}
          <span className="mt-2 text-sm font-medium">{t.settings.effort}</span>
          <Segmented<Effort>
            label={t.settings.effort}
            size="sm"
            value={s.effort}
            onChange={(v) => set({ effort: v })}
            options={[
              { value: 'fast', label: t.settings.effortFast },
              { value: 'balanced', label: t.settings.effortBalanced },
              { value: 'max', label: t.settings.effortMax },
            ]}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t.batch.maxSide}</span>
          <Segmented<string>
            label={t.batch.maxSide}
            size="sm"
            value={String(s.maxSide)}
            onChange={(v) => set({ maxSide: Number(v) })}
            options={MAX_SIDE_OPTIONS.map((v) => ({ value: String(v), label: v ? <span className="num">{v}</span> : t.batch.keep }))}
          />
          <div className="mt-auto flex flex-col gap-2 pt-3">
            <button
              type="button"
              onClick={running ? batch.stop : () => void batch.run()}
              disabled={!items.length}
              className="flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 font-semibold text-white hover:bg-accent/85 disabled:opacity-40"
            >
              {running && <Spinner className="size-3.5" />}
              {running
                ? tpl(t.batch.running, { done: finished, n: items.length })
                : tpl(done.length ? t.batch.rerun : t.batch.run, { n: items.length })}
            </button>
          </div>
        </div>
      </section>

      <p className="mt-3 min-h-5 text-xs text-faint" role="status">
        {running
          ? tpl(t.batch.workers, { n: batch.workers })
          : batch.elapsed !== null
            ? tpl(t.batch.finished, { n: done.length, time: formatMs(batch.elapsed) })
            : ''}
      </p>

      <div className="mt-3 overflow-x-auto rounded-xl bg-panel ring-1 ring-line">
        <table className="w-full min-w-[48rem] text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-faint">
              <th scope="col" className="px-5 py-3 text-start font-medium">{t.batch.file}</th>
              <th scope="col" className="px-3 py-3 text-end font-medium">{t.batch.original}</th>
              <th scope="col" className="px-3 py-3 text-end font-medium">{t.batch.converted}</th>
              <th scope="col" className="px-3 py-3 text-end font-medium">{t.batch.saved}</th>
              <th scope="col" className="px-3 py-3 text-end font-medium">{t.batch.ssim}</th>
              <th scope="col" className="px-3 py-3 text-end font-medium">{t.batch.time}</th>
              <th scope="col" className="px-5 py-3 text-end font-medium">
                <span className="sr-only">{t.batch.download}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const r = item.result
              const saved = r ? savedFraction(r.sourceBytes, r.bytes) : 0
              return (
                <tr key={item.id} className="border-b border-line/60 last:border-0">
                  <th scope="row" className="max-w-[16rem] px-5 py-3 text-start font-medium">
                    <span className="ltr block truncate" title={item.file.name} dir="auto">
                      {item.file.name}
                    </span>
                    {r && (
                      <span className="num ltr block text-xs font-normal text-faint">
                        {r.sourceWidth} × {r.sourceHeight}
                        {r.width !== r.sourceWidth ? ` → ${r.width} × ${r.height}` : ''}
                      </span>
                    )}
                  </th>
                  <td className="num ltr px-3 py-3 text-end text-muted">
                    {r ? `${formatLabel(r.sourceFormat)} ${formatBytes(r.sourceBytes)}` : formatBytes(item.file.size)}
                  </td>
                  {r ? (
                    <>
                      <td className="num ltr px-3 py-3 text-end font-semibold">
                        <span className="inline-flex items-center gap-2">
                          <FormatName format={r.format} />
                          {formatBytes(r.bytes)}
                        </span>
                      </td>
                      <td className={cx('num ltr px-3 py-3 text-end', saved >= 0 ? 'text-great' : 'text-bad')}>
                        {saved >= 0 ? '−' : '+'}
                        {formatPercent(Math.abs(saved))}
                      </td>
                      <td className="num px-3 py-3 text-end">{fmt.three(r.ssim)}</td>
                      <td className="num ltr px-3 py-3 text-end text-muted">{formatMs(r.ms)}</td>
                      <td className="px-5 py-3 text-end">
                        <button
                          type="button"
                          onClick={() => downloadBlob(r.blob, outputFileName(item.file.name, r.format))}
                          className="rounded-md px-2.5 py-1 text-xs font-medium ring-1 ring-line-strong hover:bg-raised"
                        >
                          {t.batch.download}
                        </button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td colSpan={4} className="px-3 py-3 text-end text-faint">
                        {item.status === 'running' ? (
                          <span className="inline-flex items-center gap-2">
                            <Spinner className="size-3.5" /> {t.batch.working}
                          </span>
                        ) : item.status === 'error' ? (
                          <span className="text-bad">{t.batch.failed}</span>
                        ) : (
                          t.batch.waiting
                        )}
                      </td>
                      <td className="px-5 py-3 text-end">
                        {!running && (
                          <button type="button" onClick={() => batch.remove(item.id)} className="text-xs text-muted underline-offset-4 hover:underline">
                            {t.batch.remove}
                          </button>
                        )}
                      </td>
                    </>
                  )}
                </tr>
              )
            })}
          </tbody>
          {done.length > 0 && (
            <tfoot>
              <tr className="border-t border-line-strong font-semibold">
                <th scope="row" className="px-5 py-3 text-start">{t.batch.total}</th>
                <td className="num ltr px-3 py-3 text-end">{formatBytes(totalIn)}</td>
                <td className="num ltr px-3 py-3 text-end">{formatBytes(totalOut)}</td>
                <td className={cx('num ltr px-3 py-3 text-end', totalOut <= totalIn ? 'text-great' : 'text-bad')}>
                  {totalOut <= totalIn ? '−' : '+'}
                  {formatPercent(Math.abs(savedFraction(totalIn, totalOut)))}
                </td>
                <td className="num px-3 py-3 text-end">{fmt.three(meanSsim)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {done.length > 0 && !running && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => void downloadZip(done)} className="rounded-lg bg-accent px-4 py-2.5 font-semibold text-white hover:bg-accent/85">
            {t.batch.zip}
          </button>
          <button type="button" onClick={() => downloadCsv(done)} className="rounded-lg bg-panel px-4 py-2.5 font-semibold ring-1 ring-line-strong hover:bg-raised">
            {t.batch.csv}
          </button>
        </div>
      )}
    </div>
  )
}
