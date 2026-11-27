/**
 * Runs the in-browser benchmark headlessly and saves the results to
 * public/benchmark/results.json, which the Benchmark page shows by default.
 *
 *   npm run dev            # in one terminal
 *   npm run benchmark      # in another (optionally: BASE_URL=http://...)
 *
 * Set CHROMIUM_PATH to use a system Chromium instead of Playwright's own.
 */
import { writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5173/'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const page = await browser.newPage()
page.on('pageerror', (e) => console.error('page error:', e.message))

await page.goto(new URL('?view=benchmark', base).href)
await page.getByRole('button', { name: 'Run in this browser' }).click()

const started = Date.now()
const timer = setInterval(async () => {
  const status = await page.locator('[role=status]').first().innerText().catch(() => '')
  process.stdout.write(`\r${status.padEnd(40)} ${Math.round((Date.now() - started) / 1000)} s`)
}, 2000)

await page.waitForFunction(() => window.__benchmark, null, { timeout: 30 * 60_000 })
clearInterval(timer)
const run = await page.evaluate(() => window.__benchmark)
await writeFile(new URL('../public/benchmark/results.json', import.meta.url), JSON.stringify(run))
console.log(`\nSaved ${run.points.length} measurements in ${Math.round(run.totalMs / 1000)} s.`)
await browser.close()
