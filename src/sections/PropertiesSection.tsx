/* oxlint-disable react/jsx-key -- each row is a fixed tuple of table cells, not a rendered list */
import type { ReactNode } from 'react'
import { FormatName, Section } from '../components/ui'
import { tpl, useI18n } from '../i18n/i18n'
import { bitsPerPixel } from '../lib/analysis'
import { FORMATS, formatLabel, type FormatId } from '../lib/formats'
import { fmt, formatBytes, formatMs } from '../lib/format-numbers'
import type { Conversion, SourceImage } from '../lib/pipeline'

export function PropertiesSection({ source, conversion }: { source: SourceImage; conversion: Conversion }) {
  const { t } = useI18n()
  const p = t.properties
  const a = conversion.analysis
  const srcCompression = source.format in FORMATS ? t.compression[FORMATS[source.format as FormatId].compression] : t.common.na
  const outF = FORMATS[conversion.format]
  const transparencyLost = a.refInfo.hasAlpha && !a.outInfo.hasAlpha
  const outCompression =
    outF.supportsLosslessToggle ? (conversion.params.lossless ? t.compression.lossless : t.compression.lossy) : t.compression[outF.compression]

  const rows: [string, ReactNode, ReactNode, boolean?][] = [
    [
      p.format,
      source.format in FORMATS ? <FormatName format={source.format as FormatId} /> : <span className="ltr">{formatLabel(source.format)}</span>,
      <FormatName format={conversion.format} />,
    ],
    [p.compression, srcCompression, outCompression],
    [
      p.dimensions,
      <span className="num ltr">{`${source.width} × ${source.height}`}</span>,
      <span className="num ltr">
        {`${conversion.width} × ${conversion.height}`}
        {conversion.tracedAt && (
          <span className="block text-xs font-normal text-faint" dir="auto">
            {tpl(p.tracedAt, { w: conversion.tracedAt.width, h: conversion.tracedAt.height })}
          </span>
        )}
      </span>,
    ],
    [
      p.megapixels,
      <span className="num">{fmt.two((source.width * source.height) / 1e6)}</span>,
      <span className="num">{fmt.two((conversion.width * conversion.height) / 1e6)}</span>,
    ],
    [p.fileSize, <span className="num ltr">{formatBytes(source.bytes)}</span>, <span className="num ltr">{formatBytes(conversion.bytes)}</span>],
    [
      p.bpp,
      <span className="num">{fmt.two(bitsPerPixel(source.bytes, source.width, source.height))}</span>,
      <span className="num">{fmt.two(bitsPerPixel(conversion.bytes, conversion.width, conversion.height))}</span>,
    ],
    [
      p.transparency,
      a.refInfo.hasAlpha ? p.yes : p.no,
      transparencyLost ? <span className="text-warn">{p.lost}</span> : a.outInfo.hasAlpha ? p.yes : p.no,
      transparencyLost,
    ],
    [
      p.colors,
      <span className="num">{fmt.int(a.refInfo.uniqueColors)}</span>,
      <span className="num">
        {fmt.int(a.outInfo.uniqueColors)}
        {conversion.settings.grayscale && <span className="block text-xs font-normal text-faint">{p.grayscale}</span>}
      </span>,
    ],
    [
      p.metadata,
      source.hasExif ? p.present : p.none,
      source.hasExif ? <span className="text-warn">{p.removed}</span> : p.none,
      source.hasExif,
    ],
    [p.decode, <span className="num ltr">{formatMs(source.decodeMs)}</span>, <span className="num ltr">{formatMs(conversion.timings.decode)}</span>],
    [p.encode, t.common.na, <span className="num ltr">{formatMs(conversion.timings.encode)}</span>],
  ]

  return (
    <Section id="properties" title={p.title} intro={p.intro}>
      <div className="relative overflow-x-auto rounded-xl bg-panel ring-1 ring-line">
        <table className="w-full min-w-[28rem] text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-faint">
              <th scope="col" className="px-5 py-3 text-start font-medium">{p.property}</th>
              <th scope="col" className="px-5 py-3 text-start font-medium">{p.original}</th>
              <th scope="col" className="px-5 py-3 text-start font-medium">{p.converted}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, before, after, highlight]) => (
              <tr key={label} className="border-b border-line/60 last:border-0" style={highlight ? { background: 'color-mix(in srgb, var(--color-warn) 6%, transparent)' } : undefined}>
                <th scope="row" className="px-5 py-3 text-start font-medium text-muted">{label}</th>
                <td className="px-5 py-3">{before}</td>
                <td className="px-5 py-3 font-medium">{after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  )
}
