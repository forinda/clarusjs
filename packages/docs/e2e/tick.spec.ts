// tick() (#1324): a handler shows a field, awaits tick(), and focuses it; the events guide's demo.
import { expect, test } from '@playwright/test'

test('events guide: Edit shows the field and focus is in it, its text selected (await tick())', async ({ page }) => {
  await page.goto('/guide/events')
  const demo = page.locator('.tick-demo')
  await demo.locator('xpath=ancestor::cl-island[@data-cl-ready]').waitFor({ state: 'attached' })
  await demo.getByRole('button', { name: 'Edit' }).click()
  const field = demo.getByLabel('Name')
  await expect(field).toBeFocused()
  expect(await field.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 'Ada Lovelace'.length])
  await page.keyboard.type('Grace Hopper')
  await page.keyboard.press('Enter')
  await expect(demo.locator('p')).toContainText('Grace Hopper')
  // #909: the branch holding focus went; focus moves to the branch that replaced it, not <body>
  await expect(demo.getByRole('button', { name: 'Edit' })).toBeFocused()
})
