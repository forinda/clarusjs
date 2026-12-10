// #1299 (#839 C1): a change in place to a state (push, an item's property, a Set's add) updates the page.
import { expect, test } from '@playwright/test'

test('pushing onto a state and changing an item in place update the page; other rows stay as they are', async ({ page }) => {
  await page.goto('/guide/state')
  const demo = page.locator('.path-writes-demo')
  await expect(page.locator('cl-island[c="path-writes-demo"]')).toHaveAttribute('data-cl-ready', '')
  const second = await demo.locator('li').nth(1).elementHandle()
  await demo.locator('input[type="checkbox"]').first().check()
  await expect(demo.locator('.done')).toHaveText('1')
  await expect(demo.locator('.touched')).toHaveText('1')
  await demo.locator('.add').click()
  await expect(demo.locator('.count')).toHaveText('3')
  await expect(demo.locator('li').nth(2)).toContainText('Item 3')
  expect(await second!.evaluate((li) => li.isConnected)).toBe(true) // the second row wasn't replaced
  await demo.locator('input[type="checkbox"]').first().uncheck()
  await expect(demo.locator('.done')).toHaveText('0')
})
