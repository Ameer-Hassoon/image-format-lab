import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useI18n } from '../i18n/i18n'

interface Props {
  children: ReactNode
  /** Changing this value clears the error, e.g. when a new conversion arrives. */
  resetKey?: unknown
}

/**
 * Contains a rendering error to one part of the page. Without it, an error in
 * one analysis section would blank the whole application.
 */
export class ErrorBoundary extends Component<Props, { error: Error | null; key: unknown }> {
  state = { error: null as Error | null, key: this.props.resetKey }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  static getDerivedStateFromProps(props: Props, state: { error: Error | null; key: unknown }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }

  render() {
    return this.state.error ? <SectionError onRetry={() => this.setState({ error: null })} /> : this.props.children
  }
}

function SectionError({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <div role="alert" className="my-8 flex flex-wrap items-center justify-between gap-4 rounded-lg border-s-4 border-bad bg-panel px-4 py-3 text-sm ring-1 ring-line">
      <p>{t.errors.section}</p>
      <button type="button" onClick={onRetry} className="font-medium text-bad hover:underline">
        {t.errors.retry}
      </button>
    </div>
  )
}
