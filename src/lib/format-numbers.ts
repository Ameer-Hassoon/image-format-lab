// Numbers always use Western digits so tables and charts read the same in both languages.
const nf = (opts: Intl.NumberFormatOptions) => new Intl.NumberFormat('en-US', opts)

const int = nf({ maximumFractionDigits: 0 })
const one = nf({ maximumFractionDigits: 1 })
const two = nf({ maximumFractionDigits: 2, minimumFractionDigits: 2 })
const three = nf({ maximumFractionDigits: 3, minimumFractionDigits: 3 })

export function formatBytes(bytes: number): string {
  const abs = Math.abs(bytes)
  if (abs < 1024) return `${int.format(bytes)} B`
  if (abs < 1024 * 1024) return `${one.format(bytes / 1024)} KB`
  return `${two.format(bytes / (1024 * 1024))} MB`
}

export function formatPercent(fraction: number, digits = 1): string {
  return `${nf({ maximumFractionDigits: digits }).format(fraction * 100)}%`
}

export function formatMs(ms: number): string {
  if (ms < 1000) return `${int.format(ms)} ms`
  return `${two.format(ms / 1000)} s`
}

export function formatDb(db: number): string {
  return Number.isFinite(db) ? `${two.format(db)} dB` : '∞'
}

export const fmt = {
  int: (n: number) => int.format(n),
  one: (n: number) => one.format(n),
  two: (n: number) => two.format(n),
  three: (n: number) => three.format(n),
}
