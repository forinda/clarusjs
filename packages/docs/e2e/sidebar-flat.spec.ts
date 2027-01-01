// #2168: a section with flat: true lists its pages as plain links, with no group heading to open or close
import { expect, test } from '@playwright/test'

test('#2168: the Components sidebar is a flat list of links, the current page marked', async ({ page }) => {
  await page.goto('/components/dialog')
  const sidebar = page.locator('#td_sidebar')
  await expect(sidebar.locator('details[data-group]')).toHaveCount(0)
  await expect(sidebar.locator('ul[data-flat] a[href="/components/dialog"]')).toHaveAttribute('aria-current', 'page')
  expect(await sidebar.locator('ul[data-flat] > li > a').count()).toBeGreaterThan(10)
})

test('#2168: a section without flat keeps its groups', async ({ page }) => {
  await page.goto('/guide/components')
  await expect(page.locator('#td_sidebar details[data-group]').first()).toBeVisible()
})
