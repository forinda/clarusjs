// #1243 accordion: alone it ships no JavaScript; inside ui-primitives' accordion root, ↑ ↓ Home End move between
// headers, the disabled one skipped. The icon slot replaces the marker.
import { expect, test } from '@playwright/test'

test('accordion: inside the root, ↓ ↑ move between headers (wrapping, the disabled one skipped), Home and End to the ends', async ({ page }) => {
  await page.goto('/components/accordion')
  const demo = page.locator('[class*="accordion-keys-demo"]')
  await demo.locator('cl-island[c="accordion"][data-cl-ready]').waitFor({ state: 'attached' })
  const header = (name: string) => demo.locator('summary', { hasText: name })
  await header('change plans').focus()
  await page.keyboard.press('ArrowDown')
  await expect(header('free trial')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(header('change plans')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(header('free trial')).toBeFocused()
  await page.keyboard.press('Home')
  await expect(header('change plans')).toBeFocused()
  await page.keyboard.press('End')
  await expect(header('free trial')).toBeFocused()
  await page.keyboard.press('Enter') // Enter stays the browser's
  await expect(header('free trial').locator('..')).toHaveAttribute('open', '')
  await expect(header('free trial').locator('[data-part="accordion-icon"]')).toHaveCSS('rotate', '180deg')
  await expect(header('Team billing')).toHaveAttribute('aria-disabled', 'true')
})

test('accordion: the usage demo, without the root, has no island and keeps the marker (an empty icon slot)', async ({ page }) => {
  await page.goto('/components/accordion')
  const demo = page.locator('.demo').first()
  await expect(demo.locator('cl-island')).toHaveCount(0)
  await expect(demo.locator('[data-part="accordion-icon"]').first()).toBeHidden()
  await expect(demo.locator('summary').first()).toHaveCSS('display', 'list-item')
})
