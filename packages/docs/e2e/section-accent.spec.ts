// #1707: a section's own accent (sections[].accent in the theme config): the Learn section's links and crumb take its
// colour, light and dark, while the Guide keeps the site's; a fragment navigation between them changes it.
import { expect, test } from '@playwright/test'

// The accent as the page's parts read it: an element coloured var(--td-accent), in the body
const accent = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const probe = document.body.appendChild(Object.assign(document.createElement('span'), { style: 'color: var(--td-accent)' }))
  const color = getComputedStyle(probe).color
  probe.remove()
  return color
})

test('#1707: Learn and Guide pages have their own accents, in light and dark, and a swap between them follows', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/guide/holes')
  await expect(page.locator('body')).toHaveAttribute('data-section', 'guide')
  const guide = await accent(page)
  await page.goto('/learn/first-page')
  await expect(page.locator('body')).toHaveAttribute('data-section', 'learn')
  expect(await accent(page)).toBe('rgb(138, 97, 0)') // #8a6100
  await page.emulateMedia({ colorScheme: 'dark' })
  expect(await accent(page)).toBe('rgb(255, 210, 63)') // #ffd23f
  await page.emulateMedia({ colorScheme: 'light' })
  expect(guide).not.toBe('rgb(138, 97, 0)')
  // a fragment navigation brings the new page's <body>, and its accent with it: from a guide page to a lesson
  await page.goto('/guide/holes')
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => { (window as { __same?: boolean }).__same = true; document.body.append(Object.assign(document.createElement('a'), { href: '/learn/first-page' })); document.querySelector<HTMLAnchorElement>('a[href="/learn/first-page"]:last-child')!.click() })
  await expect(page.locator('body')).toHaveAttribute('data-section', 'learn')
  expect(await page.evaluate(() => (window as { __same?: boolean }).__same)).toBe(true) // swapped, not loaded
  expect(await accent(page)).toBe('rgb(138, 97, 0)')
})
