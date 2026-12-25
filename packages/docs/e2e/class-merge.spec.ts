// #825 P6: the docs site's classMerge module: a passed tone-* class replaces the component's own, in the server's HTML.
import { expect, test } from '@playwright/test'

test('#825 P6: a passed tone-accent replaces the chip\'s own tone-plain; a chip passed nothing keeps it', async ({ page }) => {
  await page.goto('/guide/styles')
  const chips = page.locator('#class-merge-demo .tone-chip')
  await expect(chips).toHaveCount(2)
  await expect(chips.nth(0)).toHaveClass(/\btone-plain\b/)
  await expect(chips.nth(1)).toHaveClass(/\btone-accent\b/)
  await expect(chips.nth(1)).not.toHaveClass(/\btone-plain\b/)
})
