import { REPO_URL } from '../config'
import { useI18n } from '../i18n/i18n'

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="14" fill="#172140" />
      <path d="M14 46V26l10-10 10 10v20L24 36z" fill="#5eead4" />
      <path d="M30 46V28l10-10 10 10v18L40 38z" fill="#a78bfa" />
      <circle cx="46" cy="16" r="5" fill="#fcd68a" />
    </svg>
  )
}

export function Header({ onHome }: { onHome?: () => void }) {
  const { t, lang, setLang } = useI18n()
  return (
    <header className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-4 py-4 md:px-8">
      <a
        href="#top"
        onClick={(e) => {
          if (onHome) {
            e.preventDefault()
            onHome()
          }
        }}
        className="flex items-center gap-3 font-semibold tracking-tight"
      >
        <LogoMark className="size-8" />
        <span>{t.header.brand}</span>
      </a>
      <nav className="flex items-center gap-2 text-sm">
        <a
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
          className="hidden rounded-md px-3 py-1.5 text-muted hover:text-text sm:inline-flex"
        >
          {t.header.source}
        </a>
        <button
          type="button"
          onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
          aria-label={t.meta.otherLanguageLabel}
          lang={lang === 'en' ? 'ar' : 'en'}
          className="rounded-md px-3 py-1.5 font-medium ring-1 ring-line hover:bg-raised"
        >
          {t.meta.otherLanguage}
        </button>
      </nav>
    </header>
  )
}
