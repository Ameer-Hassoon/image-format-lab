import { useEffect, useMemo, useRef, useState } from 'react'
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { cx, FormatName, Section, Segmented, Spinner } from '../components/ui'
import { asset } from '../config'
import { tpl, useI18n } from '../i18n/i18n'
import {
  averageCurves,
  BENCH_FORMATS,
  BENCH_PAIRS,
  KODAK_IMAGES,
  summarisePair,
  type AveragePoint,
  type BenchRun,
  type QualityMetric,
} from '../lib/benchmark'
import { toCsv } from '../lib/csv'
import { FORMATS } from '../lib/formats'
import { fmt, formatBytes, formatDb, formatMs } from '../lib/format-numbers'
import { downloadBlob } from '../lib/imageio'
import { CodecPool, PoolDisposedError } from '../worker/pool'
import { benchJobs, runBenchmark } from './runBenchmark'

const AXIS = { fill: '#6b7078', fontSize: 12 }
const GRID = '#dcddd8'
const LABEL = { fill: '#4c5158', fontSize: 12 }
/** Kodak images are 768 × 512. */
const PIXELS = 768 * 512

function pct(v: number | null) {
  if (v === null) return '–'
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt.one(Math.abs(v) * 100)}%`
}

function Pct({ v }: { v: number | null }) {
  return <span className={cx(v !== null && v < 0 && 'text-great', v !== null && v > 0 && 'text-bad')}>{pct(v)}</span>
}

function browserName(ua: string) {
  const m = /(Firefox|Edg|Chrome|Safari)\/(\d+)/.exec(ua)
  if (!m) return 'a browser'
  const name = m[1] === 'Edg' ? 'Edge' : m[1] === 'Chrome' && /HeadlessChrome/.test(ua) ? 'Chromium' : m[1]
  return `${name} ${m[2]}`
}

function Chart({ title, data, metric }: { title: string; data: AveragePoint[]; metric: QualityMetric }) {
  const { t } = useI18n()
  const lossy = data.filter((p) => p.format !== 'png')
  const ys = lossy.map((p) => (metric === 'psnr' ? p.psnr : p.ssim)).filter(Number.isFinite)
  const lo = ys.length ? Math.min(...ys) : 0
  const domain: [number, number] = metric === 'psnr' ? [Math.floor(lo / 2) * 2, Math.ceil(Math.max(...ys) / 2) * 2] : [Math.floor(lo * 20) / 20, 1]
  return (
    <figure className="rounded-xl bg-panel p-4 ring-1 ring-line md:p-5">
      <figcaption className="mb-3 font-semibold">{title}</figcaption>
      <div className="h-72" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart margin={{ top: 8, right: 12, bottom: 24, left: 4 }}>
            <CartesianGrid stroke={GRID} strokeDasharray="3 4" />
            <XAxis
              type="number"
              dataKey="bpp"
              scale="log"
              domain={['auto', 'auto']}
              ticks={[0.1, 0.25, 0.5, 1, 2, 4, 8]}
              tickFormatter={(v: number) => String(v)}
              tick={AXIS}
              stroke={GRID}
              allowDuplicatedCategory={false}
              label={{ value: t.bench.bpp, position: 'insideBottom', offset: -14, ...LABEL }}
            />
            <YAxis
              type="number"
              dataKey={metric}
              domain={domain}
              tick={AXIS}
              stroke={GRID}
              width={56}
              tickFormatter={(v: number) => (metric === 'psnr' ? String(v) : v.toFixed(2))}
              label={{ value: metric === 'psnr' ? 'PSNR (dB)' : 'SSIM', angle: -90, position: 'insideLeft', offset: 10, ...LABEL, style: { textAnchor: 'middle' } }}
            />
            <Tooltip
              formatter={(v) => (typeof v === 'number' ? (metric === 'psnr' ? `${fmt.two(v)} dB` : fmt.three(v)) : String(v))}
              labelFormatter={(v) => `${fmt.two(Number(v))} bpp`}
            />
            {BENCH_FORMATS.map((f) => (
              <Line
                key={f}
                name={FORMATS[f].label}
                data={lossy.filter((p) => p.format === f)}
                dataKey={metric}
                type="monotone"
                stroke={FORMATS[f].color}
                strokeWidth={2}
                dot={{ r: 2.5, fill: FORMATS[f].color, strokeWidth: 0 }}
                isAnimationActive={false}
              />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </figure>
  )
}

function exportCsv(run: BenchRun) {
  const csv = toCsv(
    ['image', 'format', 'quality', 'bytes', 'bpp', 'psnr_db', 'ssim', 'encode_ms'],
    run.points.map((p) => [p.image, p.format, p.quality, p.bytes, Number(p.bpp.toFixed(5)), Number.isFinite(p.psnr) ? Number(p.psnr.toFixed(3)) : Infinity, Number(p.ssim.toFixed(5)), Math.round(p.encodeMs)]),
  )
  downloadBlob(new Blob([csv], { type: 'text/csv' }), 'benchmark-kodak.csv')
}

/**
 * Optional URL parameters for experiments: ?view=benchmark&workers=1&images=6
 * runs with one worker on the first six images (used to measure the speed-up
 * from parallel workers).
 */
function experimentOptions() {
  const q = new URLSearchParams(window.location.search)
  const workers = Number(q.get('workers')) || undefined
  const count = Number(q.get('images')) || KODAK_IMAGES.length
  return { workers, images: KODAK_IMAGES.slice(0, Math.max(1, Math.min(KODAK_IMAGES.length, count))) }
}

export default function BenchmarkView() {
  const { t } = useI18n()
  const [run, setRun] = useState<BenchRun | null>(null)
  const [status, setStatus] = useState<'loading' | 'idle' | 'running' | 'error'>('loading')
  const [fresh, setFresh] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: benchJobs().length * KODAK_IMAGES.length })
  const [atQuality, setAtQuality] = useState('80')
  const pool = useRef<CodecPool | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(asset('benchmark/results.json'))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: BenchRun | null) => {
        if (cancelled) return
        setRun(data)
        setStatus('idle')
      })
      .catch(() => !cancelled && setStatus('idle'))
    return () => {
      cancelled = true
      pool.current?.dispose()
    }
  }, [])

  const start = async () => {
    pool.current?.dispose()
    const opts = experimentOptions()
    const p = new CodecPool(opts.workers)
    pool.current = p
    setStatus('running')
    setProgress({ done: 0, total: benchJobs().length * opts.images.length })
    try {
      const r = await runBenchmark(p, opts.images, (_pt, done, total) => {
        if (pool.current === p) setProgress({ done, total })
      })
      if (pool.current !== p) return
      setRun(r)
      setFresh(true)
      setStatus('idle')
      ;(window as unknown as { __benchmark?: BenchRun }).__benchmark = r
    } catch (err) {
      if (!(err instanceof PoolDisposedError)) {
        console.error(err)
        setStatus('error')
      }
    } finally {
      if (pool.current === p) {
        p.dispose()
        pool.current = null
      }
    }
  }

  const stop = () => {
    pool.current?.dispose()
    pool.current = null
    setStatus('idle')
  }

  const averages = useMemo(() => (run ? averageCurves(run) : []), [run])
  const pairs = useMemo(
    () => (run ? (['psnr', 'ssim'] as QualityMetric[]).flatMap((m) => BENCH_PAIRS.map(([test, ref]) => summarisePair(run, test, ref, m))) : []),
    [run],
  )
  const perImage = useMemo(() => {
    if (!run) return []
    const webp = summarisePair(run, 'webp', 'jpg', 'ssim')
    const avif = summarisePair(run, 'avif', 'jpg', 'ssim')
    return run.images.map((image) => ({
      image,
      webp: webp.perImage.find((p) => p.image === image)?.rate ?? null,
      avif: avif.perImage.find((p) => p.image === image)?.rate ?? null,
    }))
  }, [run])
  const maxAbs = Math.max(0.01, ...perImage.flatMap((r) => [Math.abs(r.webp ?? 0), Math.abs(r.avif ?? 0)]))
  const q = Number(atQuality)
  const atRows = averages.filter((p) => (p.format === 'png' ? true : p.quality === q))

  return (
    <div className="pb-10 pt-8">
      <div className="grid gap-x-12 gap-y-4 pb-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end">
        <h1 className="text-[clamp(2.25rem,1.4rem+3vw,3.75rem)] font-semibold leading-none tracking-[-0.02em] text-balance">{t.bench.title}</h1>
        <p className="text-muted">{t.bench.intro}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-y border-line py-4">
        <button
          type="button"
          onClick={status === 'running' ? stop : () => void start()}
          className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 font-semibold text-white hover:bg-accent/85"
        >
          {status === 'running' && <Spinner className="size-3.5" />}
          {status === 'running' ? t.bench.stop : t.bench.run}
        </button>
        {run && status !== 'running' && (
          <>
            <button type="button" onClick={() => exportCsv(run)} className="rounded-lg bg-panel px-4 py-2.5 font-semibold ring-1 ring-line-strong hover:bg-raised">
              {t.bench.csv}
            </button>
            <button
              type="button"
              onClick={() => downloadBlob(new Blob([JSON.stringify(run)], { type: 'application/json' }), 'benchmark-kodak.json')}
              className="rounded-lg bg-panel px-4 py-2.5 font-semibold ring-1 ring-line-strong hover:bg-raised"
            >
              {t.bench.json}
            </button>
          </>
        )}
        <p className="text-sm text-faint" role="status">
          {status === 'running' ? (
            <span className="num">{tpl(t.bench.running, { done: progress.done, total: progress.total })}</span>
          ) : status === 'loading' ? (
            t.bench.loading
          ) : run ? (
            <>
              {tpl(t.bench.measured, {
                date: run.date.slice(0, 10),
                browser: browserName(run.userAgent),
                n: fmt.int(run.points.length),
                workers: run.workers,
                time: formatMs(run.totalMs),
              })}{' '}
              {!fresh && t.bench.saved}
            </>
          ) : (
            t.bench.none
          )}
        </p>
      </div>
      {status === 'running' && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-raised" dir="ltr">
          <div className="h-full rounded-full bg-text transition-[width]" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
        </div>
      )}

      {run && (
        <>
          <Section id="bench-bd" title={t.bench.bdTitle} intro={t.bench.bdIntro}>
            <div className="grid gap-6 lg:grid-cols-2">
              {(['psnr', 'ssim'] as QualityMetric[]).map((metric) => (
                <div key={metric} className="overflow-x-auto rounded-xl bg-panel ring-1 ring-line">
                  <table className="w-full min-w-[28rem] text-sm">
                    <caption className="border-b border-line px-5 py-3 text-start font-semibold">{metric === 'psnr' ? t.bench.metricPsnr : t.bench.metricSsim}</caption>
                    <thead>
                      <tr className="border-b border-line text-xs text-faint">
                        <th scope="col" className="px-5 py-2.5 text-start font-medium">{t.bench.pair}</th>
                        <th scope="col" className="px-3 py-2.5 text-end font-medium">{t.bench.mean}</th>
                        <th scope="col" className="px-3 py-2.5 text-end font-medium">{t.bench.median}</th>
                        <th scope="col" className="px-5 py-2.5 text-end font-medium">{t.bench.wins}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pairs
                        .filter((p) => p.metric === metric)
                        .map((p) => (
                          <tr key={p.test + p.ref} className="border-b border-line/60 last:border-0">
                            <th scope="row" className="px-5 py-3 text-start font-medium">
                              <span className="ltr">{tpl(t.bench.pairValue, { test: FORMATS[p.test].label, ref: FORMATS[p.ref].label })}</span>
                            </th>
                            <td className="num ltr px-3 py-3 text-end font-display text-lg font-semibold">
                              <Pct v={p.mean} />
                            </td>
                            <td className="num ltr px-3 py-3 text-end">
                              <Pct v={p.median} />
                            </td>
                            <td className="num px-5 py-3 text-end text-muted">{tpl(t.bench.winsValue, { n: p.wins, total: p.perImage.length })}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          </Section>

          <Section id="bench-curves" title={t.bench.curvesTitle} intro={t.bench.curvesIntro}>
            <ul className="mb-5 flex flex-wrap gap-5 text-sm">
              {BENCH_FORMATS.map((f) => (
                <li key={f} className="flex items-center gap-2">
                  <span aria-hidden className="h-0.5 w-5 rounded-full" style={{ background: FORMATS[f].color }} />
                  <span className="ltr">{FORMATS[f].label}</span>
                </li>
              ))}
            </ul>
            <div className="grid gap-6 lg:grid-cols-2">
              <Chart title={t.bench.psnrChart} data={averages} metric="psnr" />
              <Chart title={t.bench.ssimChart} data={averages} metric="ssim" />
            </div>
          </Section>

          <Section
            id="bench-at"
            title={tpl(t.bench.atTitle, { q })}
            intro={t.bench.atIntro}
            aside={
              <Segmented
                label="Quality"
                value={atQuality}
                onChange={setAtQuality}
                options={['50', '70', '80', '90'].map((v) => ({ value: v, label: <span className="num">{v}</span> }))}
              />
            }
          >
            <div className="overflow-x-auto rounded-xl bg-panel ring-1 ring-line">
              <table className="w-full min-w-[36rem] text-sm">
                <thead>
                  <tr className="border-b border-line text-xs text-faint">
                    <th scope="col" className="px-5 py-3 text-start font-medium">{t.bench.format}</th>
                    <th scope="col" className="px-3 py-3 text-end font-medium">{t.bench.size}</th>
                    <th scope="col" className="px-3 py-3 text-end font-medium">{t.bench.bpp}</th>
                    <th scope="col" className="px-3 py-3 text-end font-medium">{t.bench.psnr}</th>
                    <th scope="col" className="px-3 py-3 text-end font-medium">{t.bench.ssim}</th>
                    <th scope="col" className="px-5 py-3 text-end font-medium">{t.bench.encode}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...BENCH_FORMATS, 'png' as const].map((f) => {
                    const p = atRows.find((r) => r.format === f)
                    if (!p) return null
                    return (
                      <tr key={f} className="border-b border-line/60 last:border-0">
                        <th scope="row" className="px-5 py-3 text-start">
                          {f === 'png' ? <span className="ltr">{t.bench.pngRow}</span> : <FormatName format={f} />}
                        </th>
                        <td className="num ltr px-3 py-3 text-end font-semibold">{formatBytes((p.bpp * PIXELS) / 8)}</td>
                        <td className="num px-3 py-3 text-end">{fmt.two(p.bpp)}</td>
                        <td className="num ltr px-3 py-3 text-end">{formatDb(p.psnr)}</td>
                        <td className="num px-3 py-3 text-end">{fmt.three(p.ssim)}</td>
                        <td className="num ltr px-5 py-3 text-end text-muted">{formatMs(p.encodeMs)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Section>

          <Section id="bench-images" title={t.bench.perImageTitle} intro={t.bench.perImageIntro}>
            <div className="overflow-x-auto rounded-xl bg-panel ring-1 ring-line">
              <table className="w-full min-w-[36rem] text-sm">
                <thead>
                  <tr className="border-b border-line text-xs text-faint">
                    <th scope="col" className="px-5 py-3 text-start font-medium">{t.bench.image}</th>
                    {(['webp', 'avif'] as const).map((f) => (
                      <th key={f} scope="col" className="px-5 py-3 text-start font-medium">
                        <span className="ltr">{tpl(t.bench.pairValue, { test: FORMATS[f].label, ref: 'JPG' })}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {perImage.map((r) => (
                    <tr key={r.image} className="border-b border-line/60 last:border-0">
                      <th scope="row" className="ltr px-5 py-2 text-start font-medium">
                        {r.image.replace('.png', '')}
                      </th>
                      {(['webp', 'avif'] as const).map((f) => {
                        const v = r[f]
                        return (
                          <td key={f} className="px-5 py-2">
                            <div className="flex items-center gap-3" dir="ltr">
                              <span className="num w-16 shrink-0 text-end">
                                <Pct v={v} />
                              </span>
                              <span className="relative h-2 flex-1 rounded-full bg-raised">
                                <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
                                {v !== null && (
                                  <span
                                    aria-hidden
                                    className="absolute inset-y-0 rounded-full"
                                    style={{
                                      background: FORMATS[f].color,
                                      width: `${(Math.abs(v) / maxAbs) * 50}%`,
                                      [v < 0 ? 'right' : 'left']: '50%',
                                    }}
                                  />
                                )}
                              </span>
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      )}

      <Section id="bench-method" title={t.bench.methodTitle}>
        <ol className="flex max-w-3xl list-decimal flex-col gap-3 ps-5 text-muted marker:text-faint">
          <li>{t.bench.method1}</li>
          <li>{t.bench.method2}</li>
          <li>{t.bench.method3}</li>
          <li>{t.bench.method4}</li>
        </ol>
        <p className="mt-6 text-sm text-faint">{t.bench.dataset}</p>
      </Section>
    </div>
  )
}

