// #836 P5: perPage(store) starts again on each page the fragment navigator shows; a plain store lives across them.
import { expect, test } from '@playwright/test'

test('#836 P5: a perPage store is back to its initial value on the next page; a plain store keeps its value', async ({ page }) => {
  await page.goto('/guide/stores')
  const demo = page.locator('.page-store-demo')
  await expect(page.locator('cl-island').filter({ has: demo })).toHaveAttribute('data-cl-ready', '')
  const [kept, mine] = [demo.getByRole('button', { name: 'Count' }).nth(0), demo.getByRole('button', { name: 'Count' }).nth(1)]
  await kept.click(); await kept.click(); await mine.click()
  await expect(demo.locator('[data-store="kept"]')).toHaveText('Kept for the document: 2')
  await expect(demo.locator('[data-store="page"]')).toHaveText('This page only: 1')
  await page.evaluate(() => ((window as unknown as { __same: boolean }).__same = true)) // no full load in between
  await page.locator('main a[href="/guide/fragment-navigation"]').first().click()
  await expect(page).toHaveURL(/\/guide\/fragment-navigation$/)
  // The next page shown, not only its URL (#2081): the URL is in once the page is ready to swap, and a Back before the
  // swap cancels it, so this page, never left, rightly keeps its value.
  await expect(page.locator('main h1')).toHaveText('Fragment navigation')
  await expect(page.locator('.page-store-demo')).toHaveCount(0)
  await page.goBack()
  await expect(page).toHaveURL(/\/guide\/stores$/)
  const back = page.locator('.page-store-demo')
  await expect(page.locator('cl-island').filter({ has: back })).toHaveAttribute('data-cl-ready', '')
  await expect(back.locator('[data-store="kept"]')).toHaveText('Kept for the document: 2')
  await expect(back.locator('[data-store="page"]')).toHaveText('This page only: 0')
  expect(await page.evaluate(() => (window as unknown as { __same?: boolean }).__same)).toBe(true)
})
