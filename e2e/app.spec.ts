import { expect, test, type Page } from '@playwright/test'

/** The label of the converted image in the viewer, e.g. "WebP 26.9 KB". */
const convertedTag = (page: Page) => page.getByText('Converted', { exact: true }).first().locator('..')
const downloadButton = (page: Page) => page.locator('form').getByRole('button', { name: /^Download / })

async function openSample(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Photo' }).click()
  await expect(downloadButton(page)).toBeEnabled()
  await expect(convertedTag(page)).toContainText('WebP')
}

test('picking a format converts the image to that format', async ({ page }) => {
  await openSample(page)
  for (const format of ['JPG', 'AVIF', 'PNG']) {
    await page.getByRole('radio', { name: format, exact: true }).click()
    await expect(downloadButton(page)).toHaveText(`Download ${format}`)
    await expect(downloadButton(page)).toBeEnabled()
    await expect(convertedTag(page)).toContainText(format)
  }
})

test('when formats are clicked quickly, the last click wins', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'PNG', exact: true }).click()
  await page.getByRole('radio', { name: 'AVIF', exact: true }).click()
  await page.getByRole('radio', { name: 'JPG', exact: true }).click()
  await expect(downloadButton(page)).toBeEnabled()
  await expect(convertedTag(page)).toContainText('JPG')
  // Give any cancelled job time to (wrongly) land, then check again.
  await page.waitForTimeout(3000)
  await expect(convertedTag(page)).toContainText('JPG')
})

test('the format picker works with the keyboard', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'WebP', exact: true }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'AVIF', exact: true })).toBeFocused()
  await expect(page.getByRole('radio', { name: 'AVIF', exact: true })).toHaveAttribute('aria-checked', 'true')
  await expect(downloadButton(page)).toHaveText('Download AVIF')
  await expect(convertedTag(page)).toContainText('AVIF')
  await page.keyboard.press('Home')
  await expect(page.getByRole('radio', { name: 'JPG', exact: true })).toBeFocused()
})

test('the analysis sections and the format comparison fill in', async ({ page }) => {
  await openSample(page)
  await expect(page.locator('#quality')).toContainText('MS-SSIM')
  await expect(page.locator('#formats tbody tr')).toHaveCount(4)
  await expect(page.locator('#curve table')).toContainText('AVIF vs JPG')
})

test('find the smallest file applies the quality it found', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'JPG', exact: true }).click()
  await expect(downloadButton(page)).toHaveText('Download JPG')
  await page.getByText('Find the smallest file').click()
  await page.getByRole('button', { name: 'Find quality' }).click()
  const result = page.getByText(/Quality (\d+) is the lowest setting/)
  await expect(result).toBeVisible({ timeout: 90_000 })
  const found = (await result.innerText()).match(/Quality (\d+)/)![1]
  await expect(page.locator('#quality-input')).toHaveValue(found)
})

test('several files open batch mode and download as a zip', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles(['public/samples/sample-photo.jpg', 'public/samples/sample-logo.svg', 'public/benchmark/kodak/kodim23.png'])
  await expect(page.getByRole('heading', { name: '3 images' })).toBeVisible()
  await page.getByRole('radio', { name: 'JPG', exact: true }).click()
  await page.getByRole('button', { name: 'Convert 3 images' }).click()
  await expect(page.getByText(/Finished 3 images/)).toBeVisible()
  await expect(page.locator('tfoot')).toContainText('Total')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download all (.zip)' }).click()
  expect((await download).suggestedFilename()).toBe('converted-images.zip')
})

test('the benchmark page shows the saved results', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Benchmark' }).click()
  await expect(page).toHaveURL(/view=benchmark/)
  await expect(page.locator('#bench-bd')).toContainText('AVIF vs JPG')
  await expect(page.locator('#bench-images tbody tr')).toHaveCount(24)
})

test('the Arabic interface switches to right-to-left', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Switch to Arabic' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
})
