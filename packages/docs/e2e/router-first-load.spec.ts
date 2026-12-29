import { expect, test } from '@playwright/test'

// A client route's first render is the page's load, not a navigation (#905): focus stays at the top of the document,
// the title isn't announced again, and a #hash is scrolled to. Navigations after it still move focus and announce.
test('client route: the first render is a page load; later navigations arrive', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 300 })
  await page.goto('/tour/2')
  await expect(page.locator('h1')).toHaveText('The router renders')
  await expect(page.locator('cl-island[c="theme-toggle"]')).toHaveAttribute('data-cl-ready', '')
  await page.waitForTimeout(100) // past the announcement's delay
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
  expect(await page.evaluate(() => document.getElementById('cl-live')?.textContent ?? '')).toBe('')
  // A #hash: scrolled to, as on a server-rendered page (where Chromium also focuses a focusable target).
  await page.goto('about:blank') // a new load, not a #hash change in this page
  await page.goto('/tour/2#td_content')
  await expect(page.locator('h1')).toHaveText('The router renders')
  // Where the browser puts it (the page is short: as far as it scrolls)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
  expect(await page.evaluate(() => {
    const y = scrollY
    scrollTo(0, 0)
    document.getElementById('td_content')!.scrollIntoView()
    return scrollY - y
  })).toBe(0)

  await page.click('nav.tour a.next')
  await expect(page.locator('h1')).toHaveText('No reload')
  await expect(page.locator('h1')).toBeFocused()
  await expect(page.locator('#cl-live')).toHaveText(/Client tour, step 3/)
})
