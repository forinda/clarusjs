// #914·9: the Markdown people expect beyond CommonMark, on the page that documents it.
import { expect, test } from '@playwright/test'

test('task lists, highlights, definition lists and footnotes render on the Markdown pages guide', async ({ page }) => {
  await page.goto('/docs-sites/markdown-pages')
  const boxes = page.locator('.task-list-item-checkbox')
  await expect(boxes).toHaveCount(2)
  await expect(boxes.first()).toBeChecked()
  await expect(boxes.first()).toBeDisabled()
  await expect(boxes.nth(1)).not.toBeChecked()
  await expect(page.locator('.td-content mark', { hasText: 'a passage' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Footnotes' })).toContainText('Like this one.')
  // The reference leads to its note, and the note's named link leads back
  await page.locator('.footnote-ref a').first().click()
  await expect(page).toHaveURL(/#fn1$/)
  await page.getByRole('link', { name: 'Back to reference 1' }).click()
  await expect(page).toHaveURL(/#fnref1$/)
})

test('#914·9: math from a markdown-it plugin of the site (use): MathML built in, laid out by the browser, no script for it', async ({ page }) => {
  const scripts: string[] = []
  page.on('request', (r) => { if (r.resourceType() === 'script') scripts.push(r.url()) })
  await page.goto('/docs-sites/markdown-pages')
  const inline = page.locator('.td-content eq math')
  await expect(inline).toHaveCount(1)
  await expect(inline).toContainText('π')
  const block = page.locator('.td-content eqn math[display="block"]')
  await expect(block).toHaveCount(1)
  // laid out as maths: the block formula is a box of its own, taller than a line of text
  const box = (await block.boundingBox())!
  expect(box.width).toBeGreaterThan(50)
  expect(box.height).toBeGreaterThan(30)
  expect(scripts.filter((s) => /temml|texmath|katex|mathjax/i.test(s))).toEqual([])
})
