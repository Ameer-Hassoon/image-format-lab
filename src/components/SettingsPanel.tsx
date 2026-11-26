import type { ReactNode } from 'react'
import { useI18n, tpl } from '../i18n/i18n'
import { downloadBlob, MAX_SIDE } from '../lib/imageio'
import { FORMAT_ORDER, FORMATS, outputFileName, type FormatId } from '../lib/formats'
import type { Conversion, SourceImage } from '../lib/pipeline'
import type { ConvertSettings, Effort, SvgDetail } from '../lib/types'
import { cx, Notice, Segmented, Spinner, Switch } from './ui'

interface Props {
  source: SourceImage
  settings: ConvertSettings
  onChange: (s: ConvertSettings) => void
  onConvert: () => void
  converting: boolean
  conversion: Conversion | null
  stale: boolean
  sourceHasAlpha: boolean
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

export function SettingsPanel({ source, settings: s, onChange, onConvert, converting, conversion, stale, sourceHasAlpha }: Props) {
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
      className="flex flex-col gap-5 rounded-2xl bg-panel p-5 ring-1 ring-line lg:sticky lg:top-4"
      aria-label={t.settings.title}
      onSubmit={(e) => {
        e.preventDefault()
        onConvert()
      }}
      style={{ ['--accent' as string]: f.color }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t.settings.format}</legend>
        <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={t.settings.format}>
          {FORMAT_ORDER.map((id: FormatId) => {
            const active = id === s.format
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => set({ format: id })}
                className={cx(
                  'ltr rounded-lg py-2.5 text-sm font-semibold ring-1 transition-colors',
                  active ? 'bg-raised' : 'text-muted ring-line hover:text-text',
                )}
                style={active ? { color: FORMATS[id].color, boxShadow: `inset 0 0 0 1.5px ${FORMATS[id].color}` } : undefined}
              >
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
            <output htmlFor="quality-input" className="num w-9 text-end font-semibold" style={{ color: f.color }}>
              {s.quality}
            </output>
          </div>
        </Field>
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
              <output htmlFor="svg-colors" className="num w-9 text-end font-semibold" style={{ color: f.color }}>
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

      <details className="group rounded-lg ring-1 ring-line [&[open]]:pb-4">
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
                className="num rounded-md bg-ink px-2.5 py-1.5 text-sm text-text ring-1 ring-line focus:ring-line-strong"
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
              className="h-8 w-12 cursor-pointer rounded-md bg-ink ring-1 ring-line"
            />
            <span className="num ltr text-sm text-muted">{s.background}</span>
          </div>
        </Field>
      )}

      <div className="flex flex-col gap-2 border-t border-line pt-5">
        {stale && !converting && <p className="text-xs text-warn">{t.settings.stale}</p>}
        <button
          type="submit"
          disabled={converting}
          className="flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 font-semibold text-ink transition-opacity disabled:opacity-60"
          style={{ background: f.color }}
        >
          {converting && <Spinner />}
          {converting ? t.settings.converting : tpl(t.settings.convert, { format: f.label })}
        </button>
        {conversion && (
          <button
            type="button"
            onClick={() => downloadBlob(conversion.blob, outputFileName(source.name, conversion.format))}
            className="rounded-lg px-4 py-2.5 font-semibold ring-1 ring-line-strong hover:bg-raised"
          >
            {tpl(t.settings.download, { format: FORMATS[conversion.format].label })}
          </button>
        )}
      </div>
    </form>
  )
}
