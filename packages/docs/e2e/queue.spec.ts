// #838: action({ concurrency: 'queue' }) sends calls in order, one after another; a failure doesn't stop the queue;
// Cancel stops the running call and the waiting ones. Each save goes into a query()'s cached draft with setIn().
import { expect, test } from '@playwright/test'

test("#838: queued saves arrive in order, survive a failure, and stop on Cancel; setIn() updates the cached draft", async ({ page }) => {
  await page.goto('/guide/fetching')
  const demo = page.locator('.queue-demo')
  await expect(page.locator('cl-island').filter({ has: demo })).toHaveAttribute('data-cl-ready', '')
  await expect(demo.locator('[data-part="title"]')).toHaveText('Title: Untitled')
  const save = (t: string) => demo.getByRole('button', { name: `Save “${t}”` })
  // Three quick saves: one at a time, in the order clicked
  await save('Third').click(); await save('First').click(); await save('Second').click()
  await expect(demo.locator('[data-part="sent"] li')).toHaveText(['Third', 'First', 'Second'])
  await expect(demo.locator('[data-part="title"]')).toHaveText('Title: Second')
  // The next save fails; the one after still goes, and clears the error when it starts
  await demo.getByLabel('Fail the next save').check()
  await save('First').click(); await save('Third').click()
  await expect(demo.locator('[data-part="sent"] li')).toHaveText(['Third', 'First', 'Second', 'Third'])
  await expect(demo.locator('[data-part="error"]')).toHaveCount(0)
  await expect(demo.locator('[data-part="title"]')).toHaveText('Title: Third')
  // Cancel: the running save and the waiting one never arrive
  await save('First').click(); await save('Second').click()
  await demo.getByRole('button', { name: 'Cancel' }).click()
  await page.waitForTimeout(700)
  await expect(demo.locator('[data-part="sent"] li')).toHaveCount(4)
  await expect(demo.getByRole('button', { name: 'Cancel' })).toBeDisabled()
})
