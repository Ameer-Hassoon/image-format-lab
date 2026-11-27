import { lazy, Suspense, useCallback, useEffect, useMemo } from 'react'
import { BatchView } from './batch/BatchView'
import { useBatch } from './batch/useBatch'
import { Dropzone, ReplaceButton } from './components/Dropzone'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Header } from './components/Header'
import { SettingsPanel } from './components/SettingsPanel'
import { SectionNav, SummaryStrip } from './components/Summary'
import { Viewer } from './components/Viewer'
import { AUTHOR, REPO_URL } from './config'
import { tpl, useI18n } from './i18n/i18n'
import { useLab } from './lab/useLab'
import { useView } from './lib/view'
import { formatLabel } from './lib/formats'
import { formatBytes } from './lib/format-numbers'
import { hasTransparency } from './lib/metrics'
import { ChangesSection } from './sections/ChangesSection'
import { ColorSection } from './sections/ColorSection'
import { FormatsSection } from './sections/FormatsSection'
import { LearnSection } from './sections/LearnSection'
import { PropertiesSection } from './sections/PropertiesSection'
import { QualitySection } from './sections/QualitySection'
import { SizeSection } from './sections/SizeSection'

// The charting library is only needed far down the page, so load it separately.
const BenchmarkView = lazy(() => import('./benchmark/BenchmarkView'))
const CurveSection = lazy(() => import('./sections/CurveSection').then((m) => ({ default: m.CurveSection })))

export default function App() {
  const { t, lang } = useI18n()
  const lab = useLab()
  const batch = useBatch()
  const { view, go } = useView()
  const { source, conversion, load } = lab
  const inBatch = batch.items.length > 0

  /** One file opens the lab; several open batch mode. */
  const openFiles = useCallback(
    (files: File[]) => {
      go('lab')
      if (files.length > 1) {
        lab.reset()
        batch.start(files)
      } else if (files[0]) {
        batch.clear()
        void load(files[0])
      }
    },
    [batch, go, lab, load],
  )

  // Paste an image from the clipboard anywhere on the page.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'))
      if (file) {
        e.preventDefault()
        openFiles([new File([file], file.name || 'pasted-image.png', { type: file.type })])
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [openFiles])

  const sourceHasAlpha = useMemo(() => (source ? hasTransparency(source.pixels) : false), [source])

  const errorText = lab.error
    ? lab.error.kind === 'convertFailed'
      ? tpl(t.errors.convertFailed, { detail: lab.error.detail })
      : t.errors[lab.error.kind]
    : null

  return (
    <div id="top" className="min-h-screen">
      <Header
        onHome={
          source || inBatch || view !== 'lab'
            ? () => {
                lab.reset()
                batch.clear()
                go('lab')
              }
            : undefined
        }
        onBenchmark={() => go('benchmark')}
        benchmarkActive={view === 'benchmark'}
      />

      <main className="mx-auto max-w-[1240px] px-4 md:px-8">
        {errorText && (
          <div role="alert" className="mt-6 flex items-start justify-between gap-4 rounded-lg border-s-4 border-bad bg-panel px-4 py-3 text-sm ring-1 ring-line">
            <p>{errorText}</p>
            <button type="button" onClick={lab.clearError} className="shrink-0 font-medium text-bad hover:underline">
              {t.errors.dismiss}
            </button>
          </div>
        )}

        {view === 'benchmark' ? (
          <ErrorBoundary>
            <Suspense fallback={<p className="py-20 text-muted">{t.bench.loading}</p>}>
              <BenchmarkView />
            </Suspense>
          </ErrorBoundary>
        ) : inBatch ? (
          <ErrorBoundary>
            <BatchView batch={batch} onBack={batch.clear} />
          </ErrorBoundary>
        ) : !source ? (
          <div className="pb-20 pt-12 md:pt-20">
            <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end">
              <h1 className="text-display font-semibold tracking-[-0.02em] text-balance">{t.hero.title}</h1>
              <div className="max-w-xl lg:pb-2">
                <p className="text-lg text-muted">{t.hero.subtitle}</p>
                <p className="mt-4 flex items-center gap-2 text-sm text-faint">
                  <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <rect x="5" y="11" width="14" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 018 0v4" />
                  </svg>
                  {t.hero.privacy}
                </p>
              </div>
            </div>
            <div className="mt-12">
              <Dropzone onFiles={openFiles} loading={lab.loading} />
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4 pb-5 pt-8">
              <div className="min-w-0">
                <h1 className="ltr truncate text-2xl font-semibold tracking-tight" title={source.name} dir="auto">
                  {source.name}
                </h1>
                <p className="num ltr mt-1 text-sm text-muted" dir="auto">
                  {formatLabel(source.format)}, {source.width} × {source.height}, {formatBytes(source.bytes)}
                </p>
              </div>
              <ReplaceButton onFiles={openFiles} loading={lab.loading} />
            </div>

            <div className="grid overflow-hidden rounded-xl bg-panel ring-1 ring-line lg:grid-cols-[minmax(0,1fr)_21rem]">
              <Viewer source={source} conversion={conversion} busy={lab.converting} />
              <SettingsPanel
                source={source}
                settings={lab.settings}
                onChange={lab.setSettings}
                onConvert={lab.convertNow}
                converting={lab.converting}
                conversion={conversion}
                sourceHasAlpha={sourceHasAlpha}
                search={lab.search}
                onSearch={lab.runSearch}
              />
            </div>

            {conversion && (
              <>
                <SummaryStrip source={source} conversion={conversion} />
                <div className="mt-10">
                  <SectionNav />
                  <ErrorBoundary resetKey={conversion.id}>
                    <SizeSection source={source} conversion={conversion} />
                  </ErrorBoundary>
                  <ErrorBoundary resetKey={conversion.id}>
                    <QualitySection conversion={conversion} />
                  </ErrorBoundary>
                  <ErrorBoundary resetKey={conversion.id}>
                    <ChangesSection conversion={conversion} />
                  </ErrorBoundary>
                  <ErrorBoundary resetKey={conversion.id}>
                    <ColorSection conversion={conversion} />
                  </ErrorBoundary>
                  <ErrorBoundary resetKey={conversion.id}>
                    <PropertiesSection source={source} conversion={conversion} />
                  </ErrorBoundary>
                  <ErrorBoundary resetKey={conversion.id}>
                    <FormatsSection source={source} compare={lab.compare} />
                  </ErrorBoundary>
                  <ErrorBoundary resetKey={conversion.id}>
                    <Suspense fallback={null}>
                      <CurveSection curve={lab.curve} />
                    </Suspense>
                  </ErrorBoundary>
                  <LearnSection />
                </div>
              </>
            )}
          </>
        )}
      </main>

      <footer className="mt-10 border-t border-line bg-panel">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-2 px-4 py-8 text-sm text-faint md:flex-row md:items-start md:justify-between md:px-8">
          <div>
            <p className="text-muted">{tpl(t.footer.project, { name: AUTHOR[lang] })}</p>
            <p>{t.footer.privacy}</p>
          </div>
          <div className="max-w-md md:text-end">
            <p>{t.footer.credits}</p>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="text-muted underline underline-offset-4 hover:text-text">
              {t.header.source}
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
