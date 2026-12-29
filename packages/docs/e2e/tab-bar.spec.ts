// #1985 P3: the docs site's phone tab bar (mobileNav: 'tabs'): Learn, Docs, Search, More.
import { expect, test } from '@playwright/test'
import { axe } from './helpers.ts'

test('#1985: on a phone, the tab bar at the bottom: Learn, Docs (current), Search, More; no axe violations', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/guide/getting-started')
  const bar = page.getByRole('navigation', { name: 'Shortcuts' })
  await expect(bar).toBeVisible()
  await expect(bar.locator(':scope > a, :scope > button')).toHaveText(['Learn', 'Docs', 'Search', 'More'])
  await expect(bar.getByRole('link', { name: 'Docs' })).toHaveAttribute('aria-current', 'true')
  const box = (await bar.boundingBox())!
  expect(Math.round(box.y + box.height)).toBe(844) // on the window's bottom edge
  expect(box.height).toBeGreaterThanOrEqual(56)
  for (const tab of await bar.locator(':scope > a, :scope > button').all()) expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44) // tap size
  expect((await (await axe(page)).include('.td-tab-bar').analyze()).violations).toEqual([])
  // Nothing of the page stays under it: scrolled to the end, the footer ends above the bar
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  const footer = (await page.locator('.td-site-footer').boundingBox())!
  expect(footer.y + footer.height).toBeLessThanOrEqual(box.y + 1)
})

test('#1985: Search opens the search dialog; More opens a sheet with the other entries and links', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/guide/getting-started')
  await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
  const bar = page.getByRole('navigation', { name: 'Shortcuts' })
  await bar.getByRole('button', { name: 'Search' }).click()
  await expect(page.locator('dialog.td-search-dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await bar.getByRole('button', { name: 'More' }).click()
  const sheet = page.locator('#td_tab-more')
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('link', { name: 'Playground' })).toBeVisible()
  // P5: the Docs menu's sections as tiles, two a row, the current one marked
  await expect(sheet.locator('.td-tile-title')).toHaveText(['Guide', 'Docs sites', 'Components', 'Reference'])
  await expect(sheet.locator('.td-tiles a[aria-current="true"] .td-tile-title')).toHaveText('Guide')
  const xs = await sheet.locator('.td-tiles a').evaluateAll((as) => as.map((a) => Math.round(a.getBoundingClientRect().x)))
  expect(new Set(xs).size).toBe(2)
  expect((await (await axe(page)).include('#td_tab-more').analyze()).violations).toEqual([])
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
})

test('#1985: at 320px the four tabs fit, none wider than the window; from 1024px there is no tab bar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/guide/getting-started')
  const bar = page.getByRole('navigation', { name: 'Shortcuts' })
  const tabs = await bar.locator(':scope > a, :scope > button').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right] }))
  expect(tabs).toHaveLength(4)
  for (const [l, r] of tabs) { expect(l!).toBeGreaterThanOrEqual(0); expect(r!).toBeLessThanOrEqual(320); expect(r! - l!).toBeGreaterThanOrEqual(72) }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.setViewportSize({ width: 1024, height: 800 })
  await expect(bar).toBeHidden()
})

test('#1985: a lesson keeps its own bar at the bottom, with no tab bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/learn/first-page')
  await expect(page.locator('.td-tab-bar')).toHaveCount(0)
})

test('#1985 P4: scrolling down hides the header and the tab bar; scrolling up brings them back; a text field hides the tab bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/guide/forms')
  await expect(page.locator('cl-island[c="bar-scroll"]')).toHaveAttribute('data-cl-ready', '')
  const header = page.locator('.td-site-header')
  const bar = page.locator('.td-tab-bar')
  const shown = async (el: typeof bar) => el.evaluate((e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight })
  const scroll = (dy: number) => page.evaluate((dy) => new Promise<void>((done) => { scrollBy(0, dy); requestAnimationFrame(() => requestAnimationFrame(() => done())) }), dy)
  await scroll(600)
  await expect(page.locator('html')).toHaveAttribute('data-bars', 'hidden')
  await expect.poll(() => shown(header)).toBe(false)
  await expect.poll(() => shown(bar)).toBe(false)
  await scroll(-40)
  await expect(page.locator('html')).not.toHaveAttribute('data-bars', 'hidden')
  await expect.poll(() => shown(header)).toBe(true)
  await expect.poll(() => shown(bar)).toBe(true)
  // Tabbing into a bar while hidden shows it
  await scroll(600)
  await expect(page.locator('html')).toHaveAttribute('data-bars', 'hidden')
  await bar.getByRole('link', { name: 'Learn' }).focus()
  await expect(page.locator('html')).not.toHaveAttribute('data-bars', 'hidden')
  // A text field: the tab bar steps aside for the keyboard
  await page.evaluate(() => scrollTo(0, 0))
  await page.getByRole('button', { name: 'Search' }).first().click()
  await expect(page.locator('html')).toHaveAttribute('data-typing', '')
  await expect.poll(() => shown(bar)).toBe(false)
})

test('#1985 P4: from 1024px nothing hides on scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/guide/forms')
  await expect(page.locator('cl-island[c="bar-scroll"]')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => scrollBy(0, 800))
  await page.waitForTimeout(100)
  await expect(page.locator('html')).not.toHaveAttribute('data-bars', 'hidden')
})

test('#1985 P6: the section bar under the header: ☰ section · page opens the drawer, "On this page" a sheet that closes on a choice', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/guide/forms')
  await expect(page.locator('cl-island[c="sheet-close"]')).toHaveAttribute('data-cl-ready', '')
  const local = page.locator('.td-local-nav')
  await expect(local).toBeVisible()
  await expect(page.locator('.td-site-header .td-menu-button')).toBeHidden() // its ☰ is the section bar's now
  await expect(page.locator('details.td-toc-inline')).toBeHidden()
  const section = local.getByRole('button', { name: /^Open menu: Guide · / })
  await expect(section).toBeVisible()
  const [h, l] = [(await page.locator('.td-site-header').boundingBox())!, (await local.boundingBox())!]
  expect(Math.round(l.y)).toBe(Math.round(h.y + h.height)) // right under the header
  await section.click()
  await expect(page.locator('#td_sidebar')).toBeVisible()
  await page.keyboard.press('Escape')
  await local.getByRole('button', { name: 'On this page' }).click()
  const sheet = page.locator('#td_toc-sheet')
  await expect(sheet).toBeVisible()
  expect((await (await axe(page)).include('#td_toc-sheet').analyze()).violations).toEqual([])
  const second = sheet.getByRole('link').nth(1)
  const id = (await second.getAttribute('href'))!
  await second.click()
  await expect(sheet).toBeHidden()
  await expect(page).toHaveURL(new RegExp(id + '$'))
  // Scrolled down: the header hides, the section bar sticks at the top
  await page.evaluate(() => scrollBy(0, 400))
  await expect(page.locator('html')).toHaveAttribute('data-bars', 'hidden')
  await expect.poll(async () => Math.round((await local.boundingBox())!.y)).toBe(0)
  // #1987 review: opening a sheet from it brings the bars back, as an open sheet keeps them shown
  await local.getByRole('button', { name: 'On this page' }).click()
  await expect(sheet).toBeVisible()
  await expect(page.locator('html')).not.toHaveAttribute('data-bars', 'hidden')
})
