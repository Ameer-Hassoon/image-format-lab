import { useCallback, useEffect, useState } from 'react'

export type View = 'lab' | 'benchmark'

/**
 * The page has two views, chosen by a query parameter (?view=benchmark) so
 * links work on static hosting such as GitHub Pages without server routing.
 */
function readView(): View {
  return new URLSearchParams(window.location.search).get('view') === 'benchmark' ? 'benchmark' : 'lab'
}

export function useView() {
  const [view, setView] = useState<View>(readView)
  useEffect(() => {
    const onPop = () => setView(readView())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const go = useCallback((next: View) => {
    const url = new URL(window.location.href)
    if (next === 'lab') url.searchParams.delete('view')
    else url.searchParams.set('view', next)
    url.hash = ''
    window.history.pushState(null, '', url)
    setView(next)
    window.scrollTo(0, 0)
  }, [])
  return { view, go }
}
