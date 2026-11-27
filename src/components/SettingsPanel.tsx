import type { ReactNode } from 'react'
import { useI18n, tpl } from '../i18n/i18n'
import { downloadBlob, MAX_SIDE } from '../lib/imageio'
import { FORMAT_ORDER, FORMATS, outputFileName, type FormatId } from '../lib/formats'
import type { Conversion, SearchTarget, SourceImage } from '../lib/pipeline'
import type { SearchState } from '../lab/useLab'
import { SearchPanel } from './SearchPanel'
import type { Chroma, ConvertSettings, Effort, SvgDetail } from '../lib/types'
import { cx, Notice, Segmented, Spinner, Switch } from './ui'

interface Props {
  source: SourceImage
  settings: ConvertSettings
  onChange: (s: ConvertSettings) => void
  onConvert: () => void
  converting: boolean
  conversion: Conversion | null
  sourceHasAlpha: boolean
  search: SearchState
  onSearch: (t: SearchTarget) => void
}

function Field({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-faint">{hint}</p>}
    </div>
  )
}

const clampSide = (n: number) => Math.min(MAX_SIDE, Math.max(1, Math.round(n) || 1))

export function SettingsPanel({ source, settings: s, onChange, onConvert, converting, conversion, sourceHasAlpha, search, onSearch }: Props) {
  const { t } = useI18n()
  const f = FORMATS[s.format]
  const set = (patch: Partial<ConvertSettings>) => onChange({ ...s, ...patch })
  const aspect = source.width / source.height
  const showQuality = f.supportsQuality && !(f.supportsLosslessToggle && s.lossless)
  const scalePct = Math.round((s.width / source.width) * 100)

  const setWidth = (w: number) => {
    const width = clampSide(w)
    set({ width, height: s.keepAspect ? clampSide(width / aspect) : s.height })
  }
  const setHeight = (h: number) => {
    const height = clampSide(h)
    set({ height, width: s.keepAspect ? clampSide(height * aspect) : s.width })
  }
  const setScale = (pct: number) => set({ width: clampSide((source.width * pct) / 100), height: clampSide((source.height * pct) / 100) })

  return (
    <form
      className="flex flex-col gap-5 border-line p-5 max-lg:border-t lg:border-s"
      aria-label={t.settings.title}
      onSubmit={(e) => {
        e.preventDefault()
        onConvert()
      }}
      style={{ ['--accent' as string]: f.color }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t.settings.format}</legend>
        <div className="grid grid-cols-5 overflow-hidden rounded-lg ring-1 ring-line-strong" role="radiogroup" aria-label={t.settings.format}>
          {FORMAT_ORDER.map((id: FormatId) => {
            const active = id === s.format
            const color = FORMATS[id].color
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => set({ format: id })}
                className={cx(
                  'ltr relative pb-2.5 pt-3.5 text-sm font-semibold transition-colors not-last:border-e not-last:border-line',
                  active ? 'text-white' : 'bg-panel hover:bg-raised',
                )}
                style={active ? { background: color } : { color }}
              >
                {!active && <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: color }} />}
                {FORMATS[id].label}
              </button>
            )
          })}
        </div>
        <p className="text-xs text-faint">{t.compression[f.compression]}</p>
      </fieldset>

      {f.supportsLosslessToggle && (
        <Switch checked={s.lossless} onChange={(v) => set({ lossless: v })} label={t.settings.lossless} hint={t.settings.losslessHint} />
      )}

      {showQuality && (
        <Field label={t.settings.quality} htmlFor="quality-input" hint={t.settings.qualityHint}>
          <div className="flex items-center gap-3">
            <input
              id="quality-input"
              type="range"
              min={1}
              max={100}
              value={s.quality}
              onChange={(e) => set({ quality: Number(e.target.value) })}
              className="w-full"
            />
            <output htmlFor="quality-input" className="num w-9 text-end font-display text-lg font-semibold">
              {s.quality}
            </output>
          </div>
        </Field>
      )}

      {showQuality && (s.format === 'jpg' || s.format === 'avif') && (
        <Field label={t.settings.chroma} hint={t.settings.chromaHint}>
          <Segmented<Chroma>
            label={t.settings.chroma}
            value={s.chroma}
            onChange={(v) => set({ chroma: v })}
            options={[
              { value: '420', label: <span className="num">{t.settings.chroma420}</span> },
              { value: '444', label: <span className="num">{t.settings.chroma444}</span> },
            ]}
          />
        </Field>
      )}
      {showQuality && s.format === 'webp' && <Notice>{t.settings.chromaWebp}</Notice>}

      {showQuality && s.format !== 'svg' && (
        <SearchPanel key={source.url} conversion={conversion} search={search} onSearch={onSearch} disabled={converting} />
      )}

      {s.format === 'png' && <Notice>{t.settings.pngNote}</Notice>}
      {s.format === 'jpg' && sourceHasAlpha && <Notice tone="warn">{t.settings.jpgAlphaNote}</Notice>}

      {s.format === 'svg' && (
        <>
          <Field label={t.settings.svgColors} htmlFor="svg-colors">
            <div className="flex items-center gap-3">
              <input
                id="svg-colors"
                type="range"
                min={2}
                max={64}
                value={s.svgColors}
                onChange={(e) => set({ svgColors: Number(e.target.value) })}
                className="w-full"
              />
              <output htmlFor="svg-colors" className="num w-9 text-end font-display text-lg font-semibold">
                {s.svgColors}
              </output>
            </div>
          </Field>
          <Field label={t.settings.svgDetail}>
            <Segmented<SvgDetail>
              label={t.settings.svgDetail}
              value={s.svgDetail}
              onChange={(v) => set({ svgDetail: v })}
              options={[
                { value: 'low', label: t.settings.detailLow },
                { value: 'medium', label: t.settings.detailMedium },
                { value: 'high', label: t.settings.detailHigh },
              ]}
            />
          </Field>
          <Notice>{t.settings.svgHint}</Notice>
        </>
      )}

      {s.format !== 'svg' && (
        <Field label={t.settings.effort} hint={t.settings.effortHint}>
          <Segmented<Effort>
            label={t.settings.effort}
            value={s.effort}
            onChange={(v) => set({ effort: v })}
            options={[
              { value: 'fast', label: t.settings.effortFast },
              { value: 'balanced', label: t.settings.effortBalanced },
              { value: 'max', label: t.settings.effortMax },
            ]}
          />
        </Field>
      )}

      <details className="group rounded-lg ring-1 ring-line-strong [&[open]]:pb-4">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
          <span>{t.settings.moreOptions}</span>
          <span className="flex items-center gap-2 text-xs font-normal text-faint">
            <span className="num ltr">
              {s.width} × {s.height}
              {s.grayscale ? ', B/W' : ''}
            </span>
            <svg viewBox="0 0 24 24" className="size-4 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </span>
        </summary>
        <div className="flex flex-col gap-4 px-3 pt-2">
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium">{t.settings.size}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['width', t.settings.width, s.width, setWidth],
              ['height', t.settings.height, s.height, setHeight],
            ] as const
          ).map(([key, label, value, setter]) => (
            <label key={key} className="flex flex-col gap-1 text-xs text-faint">
              {label}
              <input
                type="number"
                min={1}
                max={MAX_SIDE}
                value={value}
                onChange={(e) => setter(Number(e.target.value))}
                className="num rounded-md bg-panel px-2.5 py-1.5 text-sm text-text ring-1 ring-line-strong"
              />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[100, 75, 50, 25].map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => setScale(pct)}
              className={cx(
                'num rounded-md px-2.5 py-1 text-xs font-medium ring-1',
                scalePct === pct ? 'bg-raised text-text ring-line-strong' : 'text-muted ring-line hover:text-text',
              )}
            >
              {pct === 100 ? t.settings.original : `${pct}%`}
            </button>
          ))}
        </div>
        <Switch checked={s.keepAspect} onChange={(v) => set({ keepAspect: v })} label={t.settings.keepAspect} />
      </fieldset>

      <Switch checked={s.grayscale} onChange={(v) => set({ grayscale: v })} label={t.settings.grayscale} />
        </div>
      </details>

      {sourceHasAlpha && (
        <Field label={t.settings.background} htmlFor="bg" hint={t.settings.backgroundHint}>
          <div className="flex items-center gap-2">
            <input
              id="bg"
              type="color"
              value={s.background}
              onChange={(e) => set({ background: e.target.value })}
              className="h-8 w-12 cursor-pointer rounded-md bg-panel ring-1 ring-line-strong"
            />
            <span className="num ltr text-sm text-muted">{s.background}</span>
          </div>
        </Field>
      )}

      <div className="flex flex-col gap-3 border-t border-line pt-5">
        <p className="flex min-h-5 items-center gap-2 text-xs text-faint" role="status">
          {converting ? (
            <>
              <Spinner className="size-3.5" /> {t.settings.converting}
            </>
          ) : (
            t.settings.auto
          )}
        </p>
        <button
          type="button"
          disabled={!conversion || converting}
          onClick={() => conversion && downloadBlob(conversion.blob, outputFileName(source.name, conversion.format))}
          className="flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-3 font-semibold text-white hover:bg-accent/85 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
            <path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14" />
          </svg>
          {tpl(t.settings.download, { format: FORMATS[conversion?.format ?? s.format].label })}
        </button>
      </div>
    </form>
  )
}
