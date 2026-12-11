// #1299 (#839 C7): lens() gives an island one part of a store; another island reading the whole store follows it.
import { expect, test } from '@playwright/test'

test('a stepper writing one line of a store through a lens updates an island reading the whole store', async ({ page }) => {
  await page.goto('/guide/stores')
  await expect(page.locator('cl-island[c="lens-stepper-demo"]')).toHaveAttribute('data-cl-ready', '')
  await expect(page.locator('cl-island[c="lens-total-demo"]')).toHaveAttribute('data-cl-ready', '')
  const qty = page.locator('.lens-stepper-demo .qty')
  const total = page.locator('.lens-total-demo .total')
  await expect(qty).toHaveText('1')
  await expect(total).toHaveText('3')
  await page.locator('.lens-stepper-demo .more').click()
  await page.locator('.lens-stepper-demo .more').click()
  await expect(qty).toHaveText('3')
  await expect(total).toHaveText('5')
  await page.locator('.lens-stepper-demo .less').click()
  await expect(total).toHaveText('4')
})
