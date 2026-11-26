import { lazy, Suspense, useEffect, useMemo } from 'react'
import { Dropzone, ReplaceButton } from './components/Dropzone'
import { Header } from './components/Header'
import { SettingsPanel } from './components/SettingsPanel'
import { SectionNav, Stepper, SummaryStrip } from './components/Summary'
import { Viewer } from './components/Viewer'
import { AUTHOR, REPO_URL } from './config'
import { tpl, useI18n } from './i18n/i18n'
import { useLab } from './lab/useLab'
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
const CurveSection = lazy(() => import('./sections/CurveSection').then((m) => ({ default: m.CurveSection })))

export default function App() {
  const { t, lang } = useI18n()
  const lab = useLab()
  const { source, conversion, load } = lab

  // Paste an image from the clipboard anywhere on the page.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'))
      if (file) {
        e.preventDefault()
        void load(new File([file], file.name || 'pasted-image.png', { type: file.type }))
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [load])

  const sourceHasAlpha = useMemo(() => (source ? hasTransparency(source.pixels) : false), [source])
  const stage = !source ? 1 : lab.converting && !conversion ? 3 : conversion ? 4 : 2

  const errorText = lab.error
    ? lab.error.kind === 'convertFailed'
      ? tpl(t.errors.convertFailed, { detail: lab.error.detail })
      : t.errors[lab.error.kind]
    : null

  return (
    <div id="top" className="min-h-screen">
      <Header onHome={source ? lab.reset : undefined} />

      <main className="mx-auto max-w-[1240px] px-4 md:px-8">
        {errorText && (
          <div role="alert" className="mb-6 flex items-start justify-between gap-4 rounded-xl bg-bad/10 px-4 py-3 text-sm ring-1 ring-bad/40">
            <p>{errorText}</p>
            <button type="button" onClick={lab.clearError} className="shrink-0 font-medium text-bad hover:underline">
              {t.errors.dismiss}
            </button>
          </div>
        )}

        {!source ? (
          <div className="pb-24 pt-10 md:pt-20">
            <h1 className="max-w-4xl text-display font-semibold tracking-[-0.025em] text-balance">{t.hero.title}</h1>
            <p className="mt-6 max-w-2xl text-lg text-muted">{t.hero.subtitle}</p>
            <p className="mt-3 flex items-center gap-2 text-sm text-faint">
              <svg viewBox="0 0 24 24" className="size-4 text-png" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <rect x="5" y="11" width="14" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 018 0v4" />
              </svg>
              {t.hero.privacy}
            </p>
            <div className="mt-10">
              <Dropzone onFile={lab.load} loading={lab.loading} />
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 pt-4">
              <div className="min-w-0">
                <h1 className="ltr truncate text-xl font-semibold" title={source.name} dir="auto">
                  {source.name}
                </h1>
                <p className="num ltr text-sm text-muted" dir="auto">
                  {formatLabel(source.format)}, {source.width} × {source.height}, {formatBytes(source.bytes)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <Stepper stage={stage} />
                <ReplaceButton onFile={lab.load} loading={lab.loading} />
              </div>
            </div>

            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
              <Viewer source={source} conversion={conversion} busy={lab.converting} />
              <SettingsPanel
                source={source}
                settings={lab.settings}
                onChange={lab.setSettings}
                onConvert={lab.convertNow}
                converting={lab.converting}
                conversion={conversion}
                stale={lab.stale}
                sourceHasAlpha={sourceHasAlpha}
              />
            </div>

            {conversion && (
              <>
                <SummaryStrip source={source} conversion={conversion} />
                <div className="mt-10">
                  <SectionNav />
                  <SizeSection source={source} conversion={conversion} />
                  <QualitySection conversion={conversion} />
                  <ChangesSection conversion={conversion} />
                  <ColorSection conversion={conversion} />
                  <PropertiesSection source={source} conversion={conversion} />
                  <FormatsSection source={source} compare={lab.compare} />
                  <Suspense fallback={null}>
                    <CurveSection curve={lab.curve} />
                  </Suspense>
                  <LearnSection />
                </div>
              </>
            )}
          </>
        )}
      </main>

      <footer className="mt-10 border-t border-line">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-2 px-4 py-8 text-sm text-faint md:flex-row md:items-start md:justify-between md:px-8">
          <div>
            <p className="text-muted">{tpl(t.footer.project, { name: AUTHOR[lang] })}</p>
            <p>{t.footer.privacy}</p>
          </div>
          <div className="max-w-md md:text-end">
            <p>{t.footer.credits}</p>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="text-muted hover:text-text">
              {t.header.source}
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
