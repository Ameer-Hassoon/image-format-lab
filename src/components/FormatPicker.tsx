import { FORMAT_ORDER, FORMATS, type FormatId } from '../lib/formats'
import { cx, radioGroupKeys } from './ui'

/** The five output formats as a strip of colour swatches. */
export function FormatPicker({
  value,
  onChange,
  label,
  formats = FORMAT_ORDER,
}: {
  value: FormatId
  onChange: (f: FormatId) => void
  label: string
  formats?: FormatId[]
}) {
  return (
    <div
      className="grid overflow-hidden rounded-lg ring-1 ring-line-strong"
      style={{ gridTemplateColumns: `repeat(${formats.length}, minmax(0, 1fr))` }}
      role="radiogroup"
      aria-label={label}
      onKeyDown={radioGroupKeys(formats, value, onChange)}
    >
      {formats.map((id) => {
        const active = id === value
        const color = FORMATS[id].color
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(id)}
            className={cx(
              'ltr relative px-2 pb-2.5 pt-3.5 text-sm font-semibold transition-colors not-last:border-e not-last:border-line',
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
  )
}
