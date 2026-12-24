// #849 P8: fragment navigation puts the new page's description, canonical link and og:* tags in the head, in place of
// the old page's, as a load of that page would have them; the parser's real <head> handling is the one tested here.
import { expect, test, type Page } from '@playwright/test'

const keyed = (page: Page) => page.evaluate(() =>
  [...document.head.querySelectorAll('meta[name]:not([name=viewport],[name=cl-build]),meta[property],link[rel=canonical]')]
    .map((e) => e.outerHTML).sort())

test('#849 P8: after a fragment swap the head\'s keyed tags are the new page\'s, as a full load has them', async ({ page }) => {
  await page.goto('/guide/holes')
  await page.evaluate(() => { (window as { __same?: boolean }).__same = true })
  const before = await keyed(page)
  const link = page.locator('main a[href^="/guide/"]:not([href^="/guide/holes"]):visible').first()
  const href = (await link.getAttribute('href'))!.split('#')[0]!
  await link.click()
  await expect(page).toHaveURL(new RegExp(`${href}$`))
  await expect.poll(() => keyed(page)).not.toEqual(before)
  const swapped = await keyed(page)
  expect(await page.evaluate(() => (window as { __same?: boolean }).__same)).toBe(true) // swapped in, not loaded
  expect(await page.locator('meta[name="description"]').count()).toBe(1)
  await page.goto(href)
  expect(swapped).toEqual(await keyed(page))
  expect(swapped.some((t) => t.includes('name="description"'))).toBe(true)
})
