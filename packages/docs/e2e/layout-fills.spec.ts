// A folder layout fills the layouts around it (#850 P2, #1751): /demos/layouts has a shell layout with a "menu" slot,
// and its section/ folder's layout fills that slot (reading its own path input) while its pages fill the section's
// "crumbs". A page outside the section, or one that doesn't fill a slot, gets the slot's fallback; a page's own fill wins.
import { expect, test } from '@playwright/test'

test('layouts: a section layout fills the shell layout around it, from its path', async ({ page }) => {
  await page.goto('/demos/layouts/section')
  await expect(page.locator('.lf-menu')).toHaveText('Section menu, on /demos/layouts/section')
  await expect(page.locator('.lf-crumbs')).toHaveText('Layouts / Section')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A section page')
})

test("layouts: outside the section the shell's slot falls back; a page's own fill wins over the section's", async ({ page }) => {
  await page.goto('/demos/layouts')
  await expect(page.locator('.lf-side')).toHaveText('No section menu here.')
  await page.goto('/demos/layouts/section/own')
  await expect(page.locator('.lf-side')).toHaveText("This page's own menu.")
  await expect(page.locator('.lf-crumbs')).toHaveText('Section') // the section's own fallback
})
