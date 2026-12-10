// #825: a style passed to an island whose top-level element binds [style.color] is there in the first HTML and stays
// through attach and colour updates.
import { expect, test } from '@playwright/test'

const passed = async (label: import('@playwright/test').Locator) => {
  await expect(label).toHaveCSS('font-style', 'italic')
  await expect(label).toHaveCSS('padding-left', '8px')
}

test('#825: a style passed to an island whose root binds [style.color] is there before attach', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/guide/components')
  const label = page.locator('.tone-label')
  await passed(label)
  const accent = await page.evaluate(() => { const i = document.body.appendChild(document.createElement('i')); i.style.color = 'var(--accent)'; const c = getComputedStyle(i).color; i.remove(); return c })
  await expect(label).toHaveCSS('color', accent)
  await context.close()
})

test('#825: the passed style stays after attach and after the island changes its colour', async ({ page }) => {
  await page.goto('/guide/components')
  const island = page.locator('cl-island[c="tone-label"]')
  await expect(island).toHaveAttribute('data-cl-ready', '')
  const label = island.locator('.tone-label')
  await passed(label)
  const before = await label.evaluate((el) => getComputedStyle(el).color)
  await label.getByRole('button').click()
  await expect.poll(() => label.evaluate((el) => getComputedStyle(el).color)).not.toBe(before)
  await passed(label)
})
