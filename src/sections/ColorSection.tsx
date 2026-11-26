import { useState } from 'react'
import { Section, Segmented } from '../components/ui'
import { useI18n } from '../i18n/i18n'
import { FORMATS } from '../lib/formats'
import type { Histogram } from '../lib/metrics'
import type { Conversion } from '../lib/pipeline'

type Channel = 'l' | 'r' | 'g' | 'b'
const W = 512
const H = 180

/**
 * Bins 0 and 255 are excluded from the scale: flat black/white areas create
 * huge spikes there that would squash the rest of the curve.
 */
function paths(a: Uint32Array, b: Uint32Array) {
  let max = 1
  for (let i = 1; i < 255; i++) max = Math.max(max, a[i], b[i])
  const pt = (arr: Uint32Array, i: number) => `${(i / 255) * W},${H - Math.min(1, arr[i] / max) * (H - 4)}`
  const line = (arr: Uint32Array) => Array.from({ length: 256 }, (_, i) => `${i ? 'L' : 'M'}${pt(arr, i)}`).join('')
  return { area: `${line(a)}L${W},${H}L0,${H}Z`, line: line(b) }
}

function Plot({ hist, outHist, channel, outColor }: { hist: Histogram; outHist: Histogram; channel: Channel; outColor: string }) {
  const { t } = useI18n()
  const p = paths(hist[channel], outHist[channel])
  return (
    <figure>
      <div dir="ltr">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" preserveAspectRatio="none" role="img" aria-label={t.color.title}>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1={W * f} x2={W * f} y1={0} y2={H} stroke="var(--color-line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={p.area} fill="var(--color-original)" fillOpacity="0.22" stroke="var(--color-original)" strokeOpacity="0.6" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <path d={p.line} fill="none" stroke={outColor} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="mt-1 flex justify-between text-[11px] text-faint">
          <span className="num">0</span>
          <span className="num">255</span>
        </div>
        {/* Stays inside the left-to-right block so "dark" always sits under 0. */}
        <div className="mt-1 flex justify-between text-xs text-faint">
          <span>{t.color.dark}</span>
          <span>{t.color.light}</span>
        </div>
      </div>
    </figure>
  )
}

export function ColorSection({ conversion }: { conversion: Conversion }) {
  const { t } = useI18n()
  const [channel, setChannel] = useState<Channel>('l')
  const color = FORMATS[conversion.format].color
  const a = conversion.analysis
  return (
    <Section
      id="color"
      title={t.color.title}
      intro={t.color.intro}
      aside={
        <Segmented<Channel>
          label={t.color.title}
          value={channel}
          onChange={setChannel}
          options={[
            { value: 'l', label: t.color.luminance },
            { value: 'r', label: t.color.red },
            { value: 'g', label: t.color.green },
            { value: 'b', label: t.color.blue },
          ]}
        />
      }
    >
      <div className="rounded-2xl bg-panel p-5 ring-1 ring-line">
        <ul className="mb-4 flex flex-wrap gap-5 text-sm">
          <li className="flex items-center gap-2">
            <span aria-hidden className="h-3 w-5 rounded-sm" style={{ background: 'var(--color-original)', opacity: 0.5 }} />
            {t.color.original}
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-5 rounded-full" style={{ background: color }} />
            {t.color.converted}
          </li>
        </ul>
        <Plot hist={a.histRef} outHist={a.histOut} channel={channel} outColor={color} />
      </div>
    </Section>
  )
}
