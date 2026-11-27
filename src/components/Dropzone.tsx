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

function useFileDrop(onFiles: (f: File[]) => void) {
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
        const files = Array.from(e.dataTransfer.files ?? [])
        if (files.length) onFiles(files)
      },
    },
  }
}

/** The large drop target shown before any image is loaded. */
export function Dropzone({ onFiles, loading }: { onFiles: (f: File[]) => void; loading: boolean }) {
  const { t } = useI18n()
  const input = useRef<HTMLInputElement>(null)
  const { over, handlers } = useFileDrop(onFiles)

  return (
    <div className="overflow-hidden rounded-xl bg-panel ring-1 ring-line">
      {/* The light table: the same neutral grey the image is shown on later. */}
      <div {...handlers} className="bg-stage p-3 md:p-4">
        <div
          className={cx(
            'flex min-h-72 flex-col items-center justify-center gap-5 rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors',
            over ? 'border-white/70 bg-white/5' : 'border-stage-line',
          )}
        >
          {loading ? (
            <p className="flex items-center gap-3 text-lg font-medium text-white" role="status">
              <Spinner /> {t.drop.reading}
            </p>
          ) : (
            <>
              <p className="font-display text-2xl font-semibold text-white md:text-3xl">{t.drop.prompt}</p>
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="rounded-md bg-white px-5 py-2.5 font-semibold text-text hover:bg-white/90"
              >
                {t.drop.choose}
              </button>
              <div className="text-sm text-white/60">
                <p>{t.drop.accepted}</p>
                <p>{t.drop.paste}</p>
              </div>
            </>
          )}
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            multiple
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? [])
              if (files.length) onFiles(files)
              e.target.value = ''
            }}
          />
        </div>
      </div>

      {/* What each output format is, in the colour it carries through the whole lab. */}
      <ul className="grid grid-cols-2 border-b border-line sm:grid-cols-5">
        {FORMAT_ORDER.map((id) => (
          <li key={id} className="border-line px-4 py-3 not-last:border-e max-sm:border-b max-sm:odd:border-e">
            <span aria-hidden className="mb-2 block h-1 w-full rounded-full" style={{ background: FORMATS[id].color }} />
            <span className="ltr block font-display text-lg font-semibold" style={{ color: FORMATS[id].color }}>
              {FORMATS[id].label}
            </span>
            <span className="text-xs text-muted">{t.compression[FORMATS[id].compression]}</span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm md:px-5">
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
            onClick={async () => onFiles([await fetchSample(SAMPLES[key].url, SAMPLES[key].name)])}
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
export function ReplaceButton({ onFiles, loading }: { onFiles: (f: File[]) => void; loading: boolean }) {
  const { t } = useI18n()
  const input = useRef<HTMLInputElement>(null)
  const { over, handlers } = useFileDrop(onFiles)
  return (
    <>
      <button
        type="button"
        {...handlers}
        onClick={() => input.current?.click()}
        className={cx(
          'inline-flex items-center gap-2 rounded-md bg-panel px-3 py-1.5 text-sm font-medium ring-1 hover:bg-raised',
          over ? 'ring-2 ring-text' : 'ring-line-strong',
        )}
      >
        {loading && <Spinner />}
        {t.drop.replace}
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          if (files.length) onFiles(files)
          e.target.value = ''
        }}
      />
    </>
  )
}
