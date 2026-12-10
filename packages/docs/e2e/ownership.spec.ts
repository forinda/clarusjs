// #1299: an effect a handler starts belongs to the @if branch it was started in, and an effect's re-run undoes what
// its last run created, so nothing piles up.
import { expect, test } from '@playwright/test'

test('watchers started in a branch keep running once each, and end when the branch closes', async ({ page }) => {
  await page.goto('/reference/runtime')
  const demo = page.locator('.owned-effects-demo')
  await expect(page.locator('cl-island[c="owned-effects-demo"]')).toHaveAttribute('data-cl-ready', '')
  const running = demo.locator('.running')
  await demo.locator('.watch').click()
  await demo.locator('.watch').click()
  await expect(running).toHaveText('2')
  for (let i = 0; i < 5; i++) await demo.locator('.tick').click()
  await expect(running).toHaveText('2') // each re-run undoes its last: still two
  await demo.locator('.toggle').click()
  await expect(running).toHaveText('0')
  await demo.locator('.toggle').click()
  await demo.locator('.watch').click()
  await expect(running).toHaveText('1')
})
