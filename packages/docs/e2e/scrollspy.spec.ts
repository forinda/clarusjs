// #916 item 2: "On this page" marks the section being read, with CSS only (scroll-target-group and :target-current,
// Chromium for now); other browsers show the list as before.
import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 1400, height: 900 } })

test('#916: the contents column marks the section in view, and follows the scroll', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'scroll-target-group is Chromium-only so far')
  await page.goto('/guide/getting-started')
  const links = page.locator('.td-toc a')
  expect(await links.count()).toBeGreaterThan(2)
  const current = () => links.evaluateAll((all) => all.findIndex((a) => a.matches(':target-current')))
  const go = async (i: number) => {
    const id = decodeURIComponent((await links.nth(i).getAttribute('href'))!.slice(1))
    await page.evaluate((id) => document.getElementById(id)!.scrollIntoView({ block: 'start' }), id)
    await expect.poll(current).toBe(i)
  }
  await go(2)
  const color = (i: number) => links.nth(i).evaluate((a) => getComputedStyle(a).color)
  expect(await color(2)).not.toBe(await color(0)) // marked, not only matched
  await go(1) // back up: the mark follows
})
