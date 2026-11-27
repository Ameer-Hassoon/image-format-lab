import type { ReactElement } from 'react'
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import { FormatName, Section, Spinner } from '../components/ui'
import { tpl, useI18n } from '../i18n/i18n'
import { bdRate, ssimToDb } from '../lib/bd'
import { FORMATS, type FormatId } from '../lib/formats'
import { fmt, formatBytes } from '../lib/format-numbers'
import { CURVE_FORMATS, CURVE_QUALITIES, type CurvePoint } from '../lib/pipeline'
import type { CurveState } from '../lab/useLab'

const TOTAL = CURVE_QUALITIES.length * CURVE_FORMATS.length + 1
const AXIS = { fill: '#6b7078', fontSize: 12 }
const GRID = '#dcddd8'

interface TipProps {
  active?: boolean
  payload?: { payload: CurvePoint }[]
}

function Tip({ active, payload }: TipProps) {
  const { t } = useI18n()
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div className="rounded-lg bg-panel px-3 py-2 text-xs shadow-lg ring-1 ring-line-strong">
      <FormatName format={p.format} />
      <dl className="num mt-1 grid grid-cols-[auto_auto] gap-x-4 text-muted">
        {p.format !== 'png' && (
          <>
            <dt>{t.curve.quality}</dt>
            <dd className="text-end text-text">{p.quality}</dd>
          </>
        )}
        <dt>{t.curve.bpp}</dt>
        <dd className="text-end text-text">{fmt.two(p.bpp)}</dd>
        <dt>SSIM</dt>
        <dd className="text-end text-text">{fmt.three(p.ssim)}</dd>
        <dt>{t.formats.size}</dt>
        <dd className="text-end text-text">{formatBytes(p.bytes)}</dd>
      </dl>
    </div>
  )
}

const BD_PAIRS: [FormatId, FormatId][] = [
  ['webp', 'jpg'],
  ['avif', 'jpg'],
  ['avif', 'webp'],
]

function BdValue({ v }: { v: number | null }) {
  const { t } = useI18n()
  if (v === null) return <span className="text-faint">{t.curve.bdNa}</span>
  const pct = `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt.one(Math.abs(v) * 100)}%`
  return <span className={v < 0 ? 'text-great' : v > 0 ? 'text-bad' : ''}>{pct}</span>
}

/** BD-rate for each pair of lossy formats, from the measured curve points. */
function BdTable({ points, done }: { points: CurvePoint[]; done: boolean }) {
  const { t } = useI18n()
  const of = (f: FormatId, q: (p: CurvePoint) => number) =>
    points.filter((p) => p.format === f).map((p) => ({ rate: p.bpp, quality: q(p) }))
  return (
    <div className="mt-8">
      <h3 className="font-display text-xl font-semibold">{t.curve.bdTitle}</h3>
      <p className="mt-1 max-w-3xl text-sm text-muted">{t.curve.bdIntro}</p>
      {done ? (
        <div className="mt-4 overflow-x-auto rounded-xl bg-panel ring-1 ring-line">
          <table className="w-full min-w-[26rem] text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-faint">
                <th scope="col" className="px-5 py-3 text-start font-medium" />
                <th scope="col" className="px-5 py-3 text-end font-medium">{t.curve.bdPsnr}</th>
                <th scope="col" className="px-5 py-3 text-end font-medium">{t.curve.bdSsim}</th>
              </tr>
            </thead>
            <tbody>
              {BD_PAIRS.map(([test, ref]) => {
                const psnr = bdRate(of(ref, (p) => p.psnr), of(test, (p) => p.psnr))
                const ssim = bdRate(of(ref, (p) => ssimToDb(p.ssim)), of(test, (p) => ssimToDb(p.ssim)))
                return (
                  <tr key={test + ref} className="border-b border-line/60 last:border-0">
                    <th scope="row" className="px-5 py-3 text-start font-medium">
                      <span className="ltr">{tpl(t.curve.bdPair, { test: FORMATS[test].label, ref: FORMATS[ref].label })}</span>
                    </th>
                    <td className="num ltr px-5 py-3 text-end font-semibold">
                      <BdValue v={psnr?.rate ?? null} />
                    </td>
                    <td className="num ltr px-5 py-3 text-end font-semibold">
                      <BdValue v={ssim?.rate ?? null} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-3 text-sm text-faint">{t.curve.bdPending}</p>
      )}
    </div>
  )
}

function ChartFrame({ title, children }: { title: string; children: ReactElement }) {
  return (
    <figure className="rounded-xl bg-panel p-4 ring-1 ring-line md:p-5">
      <figcaption className="mb-3 font-semibold">{title}</figcaption>
      <div className="h-72" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </figure>
  )
}

export function CurveSection({ curve }: { curve: CurveState }) {
  const { t } = useI18n()
  const byFormat = (f: FormatId) => curve.points.filter((p) => p.format === f).sort((a, b) => a.quality - b.quality)
  const png = curve.points.filter((p) => p.format === 'png')
  const lossy = curve.points.filter((p) => p.format !== 'png')
  const minSsim = lossy.length ? Math.min(...lossy.map((p) => p.ssim)) : 0.8
  const yMin = Math.max(0, Math.floor(minSsim * 20) / 20)
  const legend: FormatId[] = [...CURVE_FORMATS, 'png']

  return (
    <Section
      id="curve"
      title={t.curve.title}
      intro={t.curve.intro}
      aside={
        curve.status === 'running' ? (
          <span className="inline-flex items-center gap-2 text-sm text-muted" role="status">
            <Spinner />
            {tpl(t.curve.running, { done: curve.points.length, total: TOTAL })}
          </span>
        ) : null
      }
    >
      <ul className="mb-5 flex flex-wrap gap-5 text-sm">
        {legend.map((f) => (
          <li key={f} className="flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-5 rounded-full" style={{ background: FORMATS[f].color }} />
            <span className="ltr">{f === 'png' ? t.curve.pngPoint : FORMATS[f].label}</span>
          </li>
        ))}
      </ul>
      <div className="grid gap-6 lg:grid-cols-2">
        <ChartFrame title={t.curve.rdTitle}>
          <ComposedChart margin={{ top: 8, right: 12, bottom: 24, left: 4 }}>
            <CartesianGrid stroke={GRID} strokeDasharray="3 4" />
            <XAxis
              type="number"
              dataKey="bpp"
              tick={AXIS}
              stroke={GRID}
              scale="log"
              domain={['auto', 'auto']}
              ticks={[0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8, 16]}
              tickFormatter={(v: number) => (v < 1 ? String(v) : fmt.int(v))}
              label={{ value: t.curve.bppLog, position: 'insideBottom', offset: -14, fill: '#4c5158', fontSize: 12 }}
              allowDuplicatedCategory={false}
            />
            <YAxis
              type="number"
              dataKey="ssim"
              tick={AXIS}
              stroke={GRID}
              domain={[yMin, 1]}
              tickFormatter={(v: number) => v.toFixed(2)}
              width={56}
              label={{ value: t.curve.ssim, angle: -90, position: 'insideLeft', offset: 10, fill: '#4c5158', fontSize: 12, style: { textAnchor: 'middle' } }}
            />
            <Tooltip content={<Tip />} cursor={{ stroke: '#b4b7b0' }} />
            {CURVE_FORMATS.map((f) => (
              <Line
                key={f}
                data={byFormat(f)}
                dataKey="ssim"
                type="monotone"
                stroke={FORMATS[f].color}
                strokeWidth={2}
                dot={{ r: 2.5, fill: FORMATS[f].color, strokeWidth: 0 }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            ))}
            <Scatter data={png} dataKey="ssim" fill={FORMATS.png.color} shape="diamond" isAnimationActive={false} />
          </ComposedChart>
        </ChartFrame>

        <ChartFrame title={t.curve.sizeTitle}>
          <ComposedChart margin={{ top: 8, right: 12, bottom: 24, left: 4 }}>
            <CartesianGrid stroke={GRID} strokeDasharray="3 4" />
            <XAxis
              type="number"
              dataKey="quality"
              domain={[0, 100]}
              ticks={[0, 20, 40, 60, 80, 100]}
              tick={AXIS}
              stroke={GRID}
              label={{ value: t.curve.quality, position: 'insideBottom', offset: -14, fill: '#4c5158', fontSize: 12 }}
              allowDuplicatedCategory={false}
            />
            <YAxis
              type="number"
              dataKey="bytes"
              tick={AXIS}
              stroke={GRID}
              tickFormatter={(v: number) => fmt.int(v / 1024)}
              width={56}
              label={{ value: t.curve.kb, angle: -90, position: 'insideLeft', offset: 10, fill: '#4c5158', fontSize: 12, style: { textAnchor: 'middle' } }}
            />
            <Tooltip content={<Tip />} cursor={{ stroke: '#b4b7b0' }} />
            {CURVE_FORMATS.map((f) => (
              <Line
                key={f}
                data={byFormat(f)}
                dataKey="bytes"
                type="monotone"
                stroke={FORMATS[f].color}
                strokeWidth={2}
                dot={{ r: 2.5, fill: FORMATS[f].color, strokeWidth: 0 }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            ))}
          </ComposedChart>
        </ChartFrame>
      </div>
      {curve.size && (
        <p className="mt-3 text-xs text-faint">{tpl(t.curve.note, { w: curve.size.width, h: curve.size.height })}</p>
      )}
      <BdTable points={curve.points} done={curve.status === 'done'} />
    </Section>
  )
}
