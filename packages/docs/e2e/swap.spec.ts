// #883 C2: a destructuring assignment in a handler sets each state it names.
import { expect, test } from '@playwright/test'

test('[left, right] = [right, left] in a handler swaps two states', async ({ page }) => {
  await page.goto('/guide/state')
  const demo = page.locator('.swap-states')
  await expect(page.locator('cl-island[c="swap-states"]')).toHaveAttribute('data-cl-ready', '')
  await expect(demo.locator('.left')).toHaveText('tea')
  await demo.getByRole('button', { name: 'Swap' }).click()
  await expect(demo.locator('.left')).toHaveText('coffee')
  await expect(demo.locator('.right')).toHaveText('tea')
  await demo.getByRole('button', { name: 'Swap' }).click()
  await expect(demo.locator('.left')).toHaveText('tea')
})
