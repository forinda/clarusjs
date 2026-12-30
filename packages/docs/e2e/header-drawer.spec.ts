import { expect, test } from '@playwright/test'

// #1983: a header with many entries wrapped between 640px and 1024px. Below 1024px its links move into the drawer, every
// header item reachable there; from 1024px the row never wraps. "On this page" is a compact sticky bar below 1280px.

test('#1983: below 1024px the header keeps one row and every header link is in the drawer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/guide/forms')
  // Every address the header links to, its menus' included
  const header = await page.locator('.td-top-nav a').evaluateAll((links) => links.map((a) => a.getAttribute('href')!))
  expect(header).toContain('/repl')
  for (const width of [360, 700, 1000]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(page.locator('.td-site-header .td-top-nav'), `${width}px`).toBeHidden()
    expect((await page.locator('.td-site-header').boundingBox())!.height, `${width}px`).toBeLessThanOrEqual(64)
    await page.getByRole('button', { name: 'Open menu' }).click()
    const drawer = page.getByRole('dialog', { name: 'Menu' })
    await expect(drawer).toBeVisible()
    const inDrawer = await drawer.locator('a').evaluateAll((links) => links.map((a) => a.getAttribute('href')!))
    for (const href of header) expect(inDrawer, `${width}px: ${href}`).toContain(href)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px`).toBe(0)
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
  }
})

test('#1983: a header menu is a group in the drawer, open on a page of its sections', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 800 })
  await page.goto('/reference/template-syntax')
  await page.getByRole('button', { name: 'Open menu' }).click()
  const docs = page.locator('#td_sidebar details.td-sidebar-menu', { hasText: 'Docs' })
  await expect(docs).toHaveAttribute('open', '')
  await expect(docs.getByRole('link', { name: 'Reference' })).toBeVisible()
  await page.goto('/guide/forms')
  await page.getByRole('button', { name: 'Open menu' }).click()
  await expect(page.locator('#td_sidebar details.td-sidebar-menu', { hasText: 'Docs' })).not.toHaveAttribute('open', '')
})

test('#1983: from 1024px, a header with more entries than room keeps one row', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 })
  await page.goto('/guide/forms')
  await page.locator('.td-top-nav').evaluate((nav) => {
    for (const item of [...nav.children]) for (let i = 0; i < 3; i++) nav.append(item.cloneNode(true))
  })
  expect((await page.locator('.td-site-header').boundingBox())!.height).toBeLessThanOrEqual(64)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
})

test('#1983: below 1280px "On this page" stays under the header and closes like a menu', async ({ page }) => {
  // From 1024px: below, this site's tab bar mode puts "On this page" in the section bar instead (#1985)
  await page.setViewportSize({ width: 1100, height: 800 })
  await page.goto('/guide/forms')
  const toc = page.locator('details.td-toc-inline')
  await page.evaluate(() => scrollTo(0, 2000))
  expect((await toc.boundingBox())!.y).toBe(64) // stuck under the header
  await toc.locator('summary').click()
  await expect(toc).toHaveAttribute('open', '')
  await toc.getByRole('link', { name: 'A combobox' }).click()
  await expect(toc).not.toHaveAttribute('open', '')
  await expect(page).toHaveURL(/#a-combobox$/)
  // The heading lands below the bar, not under it
  const heading = (await page.locator('#a-combobox').boundingBox())!
  expect(heading.y).toBeGreaterThanOrEqual(64 + (await toc.boundingBox())!.height)
  // Escape closes it, focus back on its summary; so does a click outside
  await toc.locator('summary').click()
  await page.keyboard.press('Escape')
  await expect(toc).not.toHaveAttribute('open', '')
  await expect(toc.locator('summary')).toBeFocused()
  await toc.locator('summary').click()
  await page.locator('main p').nth(3).click()
  await expect(toc).not.toHaveAttribute('open', '')
})

test('#1983: from 1024px a header row with more than fits stays one line, never wraps (#1985: the rest folds into More)', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 })
  await page.goto('/guide/getting-started')
  const nav = page.locator('header nav.td-top-nav')
  await nav.evaluate((el) => { el.closest('header')!.style.maxWidth = '640px' })
  // One line: the entries' tops differ by less than half an entry (centring), never by a line
  const boxes = await nav.evaluate((el) => [...el.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => [r.top, r.height]))
  const tops = boxes.map(([t]) => t!)
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(Math.min(...boxes.map(([, h]) => h!)) / 2)
  // with JavaScript what doesn't fit folds into More (#1985); the row itself never needs to scroll then
  await expect(nav.locator('.td-top-more')).toBeVisible()
  await expect(page.locator('.td-site-header')).toHaveCSS('height', '64px')
})
