import { useState } from 'react'
import { tpl, useI18n } from '../i18n/i18n'
import { fmt, formatBytes } from '../lib/format-numbers'
import type { Conversion, SearchTarget } from '../lib/pipeline'
import type { SearchState } from '../lab/useLab'
import { cx, Segmented, Spinner } from './ui'

const SSIM_GOALS = ['0.95', '0.98', '0.99'] as const

/** "Find the smallest file": binary search for the quality that meets a goal. */
export function SearchPanel({
  conversion,
  search,
  onSearch,
  disabled,
}: {
  conversion: Conversion | null
  search: SearchState
  onSearch: (t: SearchTarget) => void
  disabled: boolean
}) {
  const { t } = useI18n()
  const [kind, setKind] = useState<SearchTarget['kind']>('ssim')
  const [ssimGoal, setSsimGoal] = useState<(typeof SSIM_GOALS)[number]>('0.95')
  const [kb, setKb] = useState(() => (conversion ? Math.max(1, Math.round(conversion.bytes / 1024 / 2)) : 100))
  const running = search.status === 'running'
  const last = search.steps[search.steps.length - 1]

  const target: SearchTarget = kind === 'ssim' ? { kind, value: Number(ssimGoal) } : { kind, bytes: Math.max(1, kb) * 1024 }

  return (
    <details className="group rounded-lg ring-1 ring-line-strong [&[open]]:pb-4" open={search.status !== 'idle' || undefined}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <span>{t.settings.findTitle}</span>
        <svg viewBox="0 0 24 24" className="size-4 text-faint transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <div className="flex flex-col gap-3 px-3 pt-1">
        <p className="text-xs text-faint">{t.settings.findHint}</p>
        <Segmented<SearchTarget['kind']>
          label={t.settings.findGoal}
          size="sm"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'ssim', label: 'SSIM' },
            { value: 'size', label: t.settings.findBytes },
          ]}
        />
        {kind === 'ssim' ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-faint">{t.settings.findSsim}</span>
            <Segmented
              label={t.settings.findSsim}
              size="sm"
              value={ssimGoal}
              onChange={setSsimGoal}
              options={SSIM_GOALS.map((v) => ({ value: v, label: <span className="num">{v}</span> }))}
            />
          </div>
        ) : (
          <label className="flex flex-col gap-1.5 text-xs text-faint">
            {t.settings.findSize}
            <input
              type="number"
              min={1}
              value={kb}
              onChange={(e) => setKb(Number(e.target.value))}
              className="num w-32 rounded-md bg-panel px-2.5 py-1.5 text-sm text-text ring-1 ring-line-strong"
            />
          </label>
        )}
        <button
          type="button"
          disabled={disabled || running || !conversion}
          onClick={() => onSearch(target)}
          className="flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-semibold ring-1 ring-line-strong hover:bg-raised disabled:cursor-not-allowed disabled:opacity-50"
        >
          {running && <Spinner className="size-3.5" />}
          {running && last ? tpl(t.settings.findRunning, { q: last.quality }) : t.settings.findRun}
        </button>

        {search.steps.length > 0 && (
          <table className="w-full text-xs" aria-label={t.settings.findTitle}>
            <thead>
              <tr className="border-b border-line text-faint">
                <th scope="col" className="py-1 text-start font-medium">{t.settings.findQuality}</th>
                <th scope="col" className="py-1 text-end font-medium">{t.settings.findBytes}</th>
                <th scope="col" className="py-1 text-end font-medium">SSIM</th>
                <th scope="col" className="py-1 text-end font-medium">{t.settings.findMeets}</th>
              </tr>
            </thead>
            <tbody>
              {search.steps.map((s, i) => (
                <tr key={i} className={cx('border-b border-line/60', s.quality === search.quality && 'font-semibold')}>
                  <td className="num py-1">{s.quality}</td>
                  <td className="num ltr py-1 text-end">{formatBytes(s.bytes)}</td>
                  <td className="num py-1 text-end">{fmt.three(s.ssim)}</td>
                  <td className={cx('py-1 text-end', s.ok ? 'text-great' : 'text-faint')}>{s.ok ? t.settings.findYes : t.settings.findNo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {search.status === 'done' && (
          <p className="text-xs" role="status">
            {search.quality === null
              ? t.settings.findNone
              : tpl(search.target?.kind === 'size' ? t.settings.findFoundSize : t.settings.findFoundSsim, { q: search.quality })}
          </p>
        )}
      </div>
    </details>
  )
}
