// #1315: a child imported with ?lazy isn't in its island's chunk: it's requested the first time a branch shows it,
// with the @if's @placeholder shown until it arrives.
import { expect, test } from '@playwright/test'

test('#1315: the lazy child loads when its branch is first picked, with the placeholder until then', async ({ page }) => {
  const chunks: string[] = []
  page.on('request', (r) => { if (/lazy-chart[^/]*\.js$/.test(r.url())) chunks.push(r.url()) })
  let release!: () => void
  const held = new Promise<void>((done) => (release = done))
  await page.route(/lazy-chart[^/]*\.js$/, async (route) => { await held; await route.continue() })
  await page.goto('/guide/lazy-attach')
  const demo = page.locator('#lazy-child-demo')
  await expect(demo.locator('cl-island')).toHaveAttribute('data-cl-ready', '')
  await expect(demo.locator('.lazy-table')).toHaveText('3, 8, 5, 12, 7')
  expect(chunks).toEqual([]) // not loaded with the island
  await demo.getByRole('button', { name: 'Chart' }).click()
  await expect(demo.getByRole('status')).toHaveText('Loading the chart…')
  expect(chunks).toHaveLength(1)
  release()
  await expect(demo.locator('.lazy-chart')).toHaveText('Chart of 5 points, highest 12')
  await expect(demo.getByRole('status')).toHaveCount(0)
  await demo.getByRole('button', { name: 'Table' }).click()
  await expect(demo.locator('.lazy-table')).toBeVisible()
  await demo.getByRole('button', { name: 'Chart' }).click()
  await expect(demo.locator('.lazy-chart')).toBeVisible() // in at once the second time
  expect(chunks).toHaveLength(1)
})
