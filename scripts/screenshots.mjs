/**
 * Regenerates the README screenshots in docs/screenshots.
 *
 *   npm run dev              # in one terminal
 *   npm run screenshots      # in another (optionally: BASE_URL=http://...)
 *
 * Set CHROMIUM_PATH to use a system Chromium instead of Playwright's own.
 */
import { chromium } from '@playwright/test'

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5173/'
const out = (name) => new URL(`../docs/screenshots/${name}`, import.meta.url).pathname
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const jpeg = (name) => ({ path: out(name), type: 'jpeg', quality: 88 })
const ready = () =>
  page.waitForFunction(() => {
    const b = [...document.querySelectorAll('form button')].pop()
    return b && !b.disabled && !document.querySelector('form [role=status] .animate-spin')
  }, null, { timeout: 90_000 })

/** Screenshot one analysis section with a margin, without its top padding. */
async function section(id, name) {
  const el = page.locator('#' + id)
  await el.scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  const r = await el.evaluate((e) => {
    const b = e.getBoundingClientRect()
    return { x: b.left + scrollX, y: b.top + scrollY, width: b.width, height: b.height }
  })
  const clip = { x: r.x - 32, y: r.y + 56, width: r.width + 64, height: r.height - 104 }
  await page.screenshot({ ...(name.endsWith('.jpg') ? jpeg(name) : { path: out(name) }), clip, fullPage: true })
  console.log('saved', name)
}

await page.goto(base)
await page.waitForTimeout(500)
await page.screenshot({ path: out('home.png') })

await page.getByRole('button', { name: 'Photo' }).click()
await page.waitForTimeout(500)
await ready()
await page.mouse.move(0, 0)
await page.screenshot(jpeg('converter.jpg'))

// Wait for the background comparison and the quality curve.
await page.waitForFunction(() => {
  const c = document.getElementById('curve')
  return c && c.querySelector('table') && !document.getElementById('formats').querySelector('.animate-spin')
}, null, { timeout: 180_000 })
await page.addStyleTag({ content: 'nav[aria-label] { position: static !important; }' })
await page.waitForTimeout(600)
for (const [id, name] of [['quality', 'quality.png'], ['formats', 'formats.png'], ['curve', 'curve.png']]) await section(id, name)

// Pixel inspector: JPG at low quality, Cb channel with the block grid.
await page.evaluate(() => window.scrollTo(0, 0))
await page.getByRole('radio', { name: 'JPG', exact: true }).click()
await page.waitForTimeout(400)
await ready()
await page.locator('#quality-input').fill('15')
await page.waitForTimeout(400)
await ready()
await page.getByRole('radio', { name: 'Cb', exact: true }).click()
await page.waitForTimeout(400)
await section('changes', 'changes.jpg')

// Find the smallest file.
await page.evaluate(() => window.scrollTo(0, 0))
await page.getByText('Find the smallest file').click()
await page.getByRole('button', { name: 'Find quality' }).click()
await page.getByText(/is the lowest setting/).waitFor({ timeout: 120_000 })
await page.waitForTimeout(400)
await page.locator('form').screenshot({ path: out('search.png') })
console.log('saved search.png')

// Batch mode.
await page.goto(base)
await page.locator('input[type=file]').first().setInputFiles(
  ['kodim03.png', 'kodim07.png', 'kodim13.png', 'kodim20.png', 'kodim23.png'].map((f) => new URL(`../public/benchmark/kodak/${f}`, import.meta.url).pathname),
)
await page.getByRole('radio', { name: 'AVIF', exact: true }).click()
await page.getByRole('button', { name: /Convert 5 images/ }).click()
await page.getByText(/Finished 5 images/).waitFor({ timeout: 120_000 })
await page.mouse.move(0, 0)
await page.screenshot(jpeg('batch.jpg'))
console.log('saved batch.jpg')

// Benchmark.
await page.goto(new URL('?view=benchmark', base).href)
await page.locator('#bench-bd table').first().waitFor()
await page.waitForTimeout(800)
await page.screenshot({ path: out('benchmark.png'), fullPage: false })
await page.addStyleTag({ content: 'nav[aria-label] { position: static !important; }' })
await section('bench-curves', 'benchmark-curves.png')

// Arabic.
await page.goto(base)
await page.getByRole('button', { name: 'Switch to Arabic' }).click()
await page.getByRole('button', { name: 'صورة فوتوغرافية' }).click()
await page.waitForTimeout(500)
await ready()
await page.mouse.move(0, 0)
await page.screenshot(jpeg('arabic.jpg'))
console.log('done')
await browser.close()
