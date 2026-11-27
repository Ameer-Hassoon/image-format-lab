import { REPO_URL } from '../config'
import { useI18n } from '../i18n/i18n'

/** Five format bars, each smaller than the last: what the lab measures. */
export function LogoMark({ className }: { className?: string }) {
  const bars: [number, number, string][] = [
    [11, 12, '#c4512a'],
    [20, 18, '#17806a'],
    [29, 26, '#2f5fcc'],
    [38, 32, '#7445c0'],
    [47, 38, '#e0a52a'],
  ]
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="12" fill="#17191c" />
      {bars.map(([x, y, fill]) => (
        <rect key={x} x={x} y={y} width="7" height={52 - y} rx="1" fill={fill} />
      ))}
    </svg>
  )
}

export function Header({ onHome, onBenchmark, benchmarkActive }: { onHome?: () => void; onBenchmark: () => void; benchmarkActive: boolean }) {
  const { t, lang, setLang } = useI18n()
  return (
    <header className="border-b border-line bg-panel">
      <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-4 py-3 md:px-8">
      <a
        href="#top"
        onClick={(e) => {
          if (onHome) {
            e.preventDefault()
            onHome()
          }
        }}
        className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight"
      >
        <LogoMark className="size-7" />
        <span>{t.header.brand}</span>
      </a>
      <nav className="flex items-center gap-1 text-sm sm:gap-2">
        <a
          href="?view=benchmark"
          onClick={(e) => {
            e.preventDefault()
            onBenchmark()
          }}
          aria-current={benchmarkActive ? 'page' : undefined}
          className={
            benchmarkActive
              ? 'rounded-md bg-text px-3 py-1.5 font-medium text-white'
              : 'rounded-md px-3 py-1.5 text-muted underline-offset-4 hover:text-text hover:underline'
          }
        >
          {t.bench.nav}
        </a>
        <a
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
          className="hidden rounded-md px-3 py-1.5 text-muted underline-offset-4 hover:text-text hover:underline sm:inline-flex"
        >
          {t.header.source}
        </a>
        <button
          type="button"
          onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
          aria-label={t.meta.otherLanguageLabel}
          lang={lang === 'en' ? 'ar' : 'en'}
          className="rounded-md px-3 py-1.5 font-medium ring-1 ring-line-strong hover:bg-raised"
        >
          {t.meta.otherLanguage}
        </button>
      </nav>
      </div>
    </header>
  )
}
