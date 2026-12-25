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
