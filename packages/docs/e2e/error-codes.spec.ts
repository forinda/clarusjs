import { expect, test } from '@playwright/test'

// #2076: each error code has its page, read from the clarusjs package (#2087), reached from the index, with the
// wrong and right examples highlighted.
test('the error codes index links a code to its page', async ({ page }) => {
  await page.goto('/errors')
  await expect(page.locator('main h1')).toHaveText('Error codes')
  await page.locator('main a[href="/errors/CL0019"]').click()
  await expect(page).toHaveURL(/\/errors\/CL0019$/)
  await expect(page.locator('main h1')).toHaveText("CL0019: Something isn't closed")
  await expect(page.locator('main h2')).toHaveText(['Why', 'Wrong', 'Right', 'See also'])
  await expect(page.locator('main pre')).toHaveCount(2)
})

// #2142: a code's page isn't listed in the sidebar (the index is), but sits under that item's path: it has the
// Reference sidebar, as the index does
test('a code page has the Reference sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/errors/CL0019')
  const sidebar = page.locator('#td_sidebar')
  await expect(sidebar).toBeVisible()
  await expect(sidebar.locator('a[href="/errors"]').first()).toHaveText('Error codes')
  await expect(sidebar.locator('a[href="/reference/template-syntax"]').first()).toBeVisible()
})
