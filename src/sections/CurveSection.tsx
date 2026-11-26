import type { ReactElement } from 'react'
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import { FormatName, Section, Spinner } from '../components/ui'
import { tpl, useI18n } from '../i18n/i18n'
import { FORMATS, type FormatId } from '../lib/formats'
import { fmt, formatBytes } from '../lib/format-numbers'
import { CURVE_FORMATS, CURVE_QUALITIES, type CurvePoint } from '../lib/pipeline'
import type { CurveState } from '../lab/useLab'

const TOTAL = CURVE_QUALITIES.length * CURVE_FORMATS.length + 1
const AXIS = { stroke: '#7380a3', fontSize: 12 }
const GRID = '#243052'

interface TipProps {
  active?: boolean
  payload?: { payload: CurvePoint }[]
}

function Tip({ active, payload }: TipProps) {
  const { t } = useI18n()
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div className="rounded-lg bg-ink px-3 py-2 text-xs shadow-xl ring-1 ring-line-strong">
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

function ChartFrame({ title, children }: { title: string; children: ReactElement }) {
  return (
    <figure className="rounded-2xl bg-panel p-4 ring-1 ring-line md:p-5">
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
            <Spinner className="text-png" />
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
              label={{ value: t.curve.bppLog, position: 'insideBottom', offset: -14, fill: '#a3aecb', fontSize: 12 }}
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
              label={{ value: t.curve.ssim, angle: -90, position: 'insideLeft', offset: 10, fill: '#a3aecb', fontSize: 12, style: { textAnchor: 'middle' } }}
            />
            <Tooltip content={<Tip />} cursor={{ stroke: '#34426b' }} />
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
              label={{ value: t.curve.quality, position: 'insideBottom', offset: -14, fill: '#a3aecb', fontSize: 12 }}
              allowDuplicatedCategory={false}
            />
            <YAxis
              type="number"
              dataKey="bytes"
              tick={AXIS}
              stroke={GRID}
              tickFormatter={(v: number) => fmt.int(v / 1024)}
              width={56}
              label={{ value: t.curve.kb, angle: -90, position: 'insideLeft', offset: 10, fill: '#a3aecb', fontSize: 12, style: { textAnchor: 'middle' } }}
            />
            <Tooltip content={<Tip />} cursor={{ stroke: '#34426b' }} />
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
    </Section>
  )
}
