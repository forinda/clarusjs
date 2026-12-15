import { expect, test } from '@playwright/test'

// #1530: a catch-all client route ([[...path]]): the router matches the rest of the path, on the first load and on
// client navigations, and the folder itself ('').
test('client catch-all: first load and client navigation, the folder itself included', async ({ page }) => {
  await page.goto('/demos/files/guide')
  await expect(page.locator('h1.files-path')).toHaveText('/guide')
  await expect(page).toHaveTitle(/Files: \/guide/)
  await page.evaluate(() => { (window as { __files?: boolean }).__files = true })

  await page.getByRole('link', { name: 'client routes/' }).click()
  await expect(page).toHaveURL(/\/demos\/files\/guide\/client%20routes$/)
  await expect(page.locator('h1.files-path')).toHaveText('/guide/client routes')

  await page.locator('a.up').click()
  await expect(page.locator('h1.files-path')).toHaveText('/guide')
  await page.locator('a.up').click()
  await expect(page).toHaveURL(/\/demos\/files$/)
  await expect(page.locator('h1.files-path')).toHaveText('/')
  await expect(page.locator('a.up')).toHaveCount(0)

  await page.getByRole('link', { name: 'reference/' }).click()
  await page.getByRole('link', { name: 'navigation/' }).click()
  await expect(page.locator('h1.files-path')).toHaveText('/reference/navigation')
  expect(await page.evaluate(() => (window as { __files?: boolean }).__files)).toBe(true) // never reloaded
})
