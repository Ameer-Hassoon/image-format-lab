import { useRef, useState, type DragEvent } from 'react'
import { SAMPLES } from '../config'
import { useI18n } from '../i18n/i18n'
import { FORMAT_ORDER, FORMATS } from '../lib/formats'
import { cx, Spinner } from './ui'

const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/svg+xml,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.svg,.gif,.bmp'

async function fetchSample(url: string, name: string): Promise<File> {
  const res = await fetch(url)
  const blob = await res.blob()
  return new File([blob], name, { type: blob.type })
}

function useFileDrop(onFile: (f: File) => void) {
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  return {
    over,
    handlers: {
      onDragEnter: (e: DragEvent) => {
        e.preventDefault()
        depth.current++
        setOver(true)
      },
      onDragOver: (e: DragEvent) => e.preventDefault(),
      onDragLeave: () => {
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setOver(false)
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        depth.current = 0
        setOver(false)
        const f = e.dataTransfer.files?.[0]
        if (f) onFile(f)
      },
    },
  }
}

/** The large drop target shown before any image is loaded. */
export function Dropzone({ onFile, loading }: { onFile: (f: File) => void; loading: boolean }) {
  const { t } = useI18n()
  const input = useRef<HTMLInputElement>(null)
  const { over, handlers } = useFileDrop(onFile)

  return (
    <div
      {...handlers}
      className={cx(
        'relative overflow-hidden rounded-2xl bg-panel ring-1 transition-[box-shadow,background-color]',
        over ? 'bg-raised ring-2 ring-png' : 'ring-line',
      )}
    >
      <div className="grid gap-10 px-6 py-10 md:grid-cols-[1fr_auto] md:items-center md:px-12 md:py-14">
        <div>
          {loading ? (
            <p className="flex items-center gap-3 text-lg font-medium" role="status">
              <Spinner className="text-png" /> {t.drop.reading}
            </p>
          ) : (
            <>
              <p className="text-xl font-semibold">{t.drop.prompt}</p>
              <p className="mt-2 text-muted">
                {t.drop.or}{' '}
                <button
                  type="button"
                  onClick={() => input.current?.click()}
                  className="rounded-md bg-png px-3 py-1 font-semibold text-ink hover:bg-png/90"
                >
                  {t.drop.choose}
                </button>
              </p>
              <p className="mt-6 text-sm text-faint">{t.drop.accepted}</p>
              <p className="text-sm text-faint">{t.drop.paste}</p>
            </>
          )}
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onFile(f)
              e.target.value = ''
            }}
          />
        </div>

        {/* The five formats as file tiles, echoing the presentation. */}
        <ul className="flex flex-wrap gap-3 md:justify-end" aria-label="JPG, PNG, WebP, AVIF, SVG">
          {FORMAT_ORDER.map((id, i) => (
            <li
              key={id}
              className="relative flex h-24 w-[4.5rem] flex-col justify-end rounded-lg bg-raised p-2.5 ring-1 ring-line"
              style={{ transform: `translateY(${i % 2 ? 10 : 0}px)` }}
            >
              <span
                aria-hidden
                className="absolute end-0 top-0 size-5 rounded-es-md rounded-se-lg"
                style={{ background: FORMATS[id].color, opacity: 0.85 }}
              />
              <span className="mb-auto mt-1 block h-1 w-8 rounded-full" style={{ background: FORMATS[id].color }} />
              <span className="ltr text-sm font-semibold" style={{ color: FORMATS[id].color }}>
                {FORMATS[id].label}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line px-6 py-4 text-sm md:px-12">
        <span className="text-muted">{t.drop.samples}</span>
        {(
          [
            ['photo', t.drop.samplePhoto],
            ['logo', t.drop.sampleLogo],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            disabled={loading}
            onClick={async () => onFile(await fetchSample(SAMPLES[key].url, SAMPLES[key].name))}
            className="rounded-md px-3 py-1 font-medium ring-1 ring-line-strong hover:bg-raised disabled:opacity-50"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Compact control to swap the image once one is loaded. Also accepts drops. */
export function ReplaceButton({ onFile, loading }: { onFile: (f: File) => void; loading: boolean }) {
  const { t } = useI18n()
  const input = useRef<HTMLInputElement>(null)
  const { over, handlers } = useFileDrop(onFile)
  return (
    <>
      <button
        type="button"
        {...handlers}
        onClick={() => input.current?.click()}
        className={cx(
          'inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium ring-1 hover:bg-raised',
          over ? 'ring-png' : 'ring-line-strong',
        )}
      >
        {loading && <Spinner className="text-png" />}
        {t.drop.replace}
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
    </>
  )
}
