// #1985 P1: the Docs menu opens as a panel of its sections, each with an icon, its title and one line about it.
import { expect, test } from '@playwright/test'
import { axe } from './helpers.ts'

test('#1985: the Docs menu is a panel: titles and descriptions in columns, inside the window, with no axe violations', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/guide/getting-started')
  await page.getByRole('button', { name: 'Docs' }).click()
  const panel = page.locator('.td-top-menu [popover].td-mega')
  await expect(panel).toBeVisible()
  await expect(panel.locator('.td-mega-title')).toHaveText(['Guide', 'Docs sites', 'Components', 'Reference'])
  await expect(panel.locator('.td-mega-text').first()).toHaveText('Build a site: pages, islands, forms, data and deploys')
  await expect(panel.locator('a > svg')).toHaveCount(4)
  // Two columns, each link a card of its own, the panel inside the window
  const boxes = await panel.locator('a').evaluateAll((as) => as.map((a) => { const r = a.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)] }))
  expect(new Set(boxes.map(([x]) => x)).size).toBe(2)
  const box = (await panel.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(1280)
  // #1987 review: titles and descriptions wrap (the header's row doesn't, and the panel is inside it)
  expect(await panel.locator('.td-mega-text').first().evaluate((e) => getComputedStyle(e).whiteSpace)).toBe('normal')
  expect((await (await axe(page)).include('.td-top-menu [popover]').analyze()).violations).toEqual([])
})

test('#1985: in the panel, arrow keys, Home and End move between its links; Tab out of it closes it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/guide/getting-started')
  // #1987 review: the keys' island attached (data-cl-u is in the server's HTML before it is)
  await expect(page.locator('.td-top-menu [popover].td-mega cl-island:has([data-cl-u])').first()).toHaveAttribute('data-cl-ready', '')
  const docs = page.getByRole('button', { name: 'Docs' })
  await docs.focus()
  await page.keyboard.press('Enter')
  const panel = page.locator('.td-top-menu [popover].td-mega')
  await expect(panel).toBeVisible()
  await page.keyboard.press('Tab')
  const links = panel.getByRole('link')
  await expect(links.nth(0)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(links.nth(1)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(links.nth(2)).toBeFocused()
  await page.keyboard.press('End')
  await expect(links.nth(3)).toBeFocused()
  await page.keyboard.press('ArrowDown') // wraps
  await expect(links.nth(0)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(links.nth(3)).toBeFocused()
  await page.keyboard.press('Home')
  await expect(links.nth(0)).toBeFocused()
  // Tab past the last link: the panel closes
  await page.keyboard.press('End')
  await page.keyboard.press('Tab')
  await expect(panel).toBeHidden()
})

test('#1985 P2: entries that don\'t fit the header row fold into More; the current section stays; room again unfolds them', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/guide/getting-started')
  const nav = page.locator('header nav.td-top-nav')
  const more = nav.locator('.td-top-more')
  await expect(nav.locator('[data-cl-u]').last()).toBeAttached()
  await expect(more).toBeHidden() // it fits: nothing folded
  // A narrow header: the row is squeezed (as a translated site's longer labels would)
  await nav.evaluate((el) => { el.closest('header')!.style.maxWidth = '700px' })
  await expect(more).toBeVisible()
  await expect(nav.getByRole('button', { name: 'Docs' })).toBeVisible() // the current section's entry never folds
  await expect(nav.locator(':scope > a', { hasText: 'Playground' })).toBeHidden()
  // Every shown entry inside the row once folded: nothing to scroll to
  expect(await nav.evaluate((el) => { const b = el.getBoundingClientRect(); return [...el.children].filter((c) => c.getBoundingClientRect().width > 0).every((c) => { const r = c.getBoundingClientRect(); return r.left >= b.left - 0.5 && r.right <= b.right + 0.5 }) })).toBe(true)
  await more.getByRole('button', { name: 'More' }).click()
  const menu = page.locator('#td_top-more')
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Playground' })).toBeVisible()
  // A copy shows exactly while its entry is folded
  for (const name of ['Learn', 'Playground']) expect(await menu.getByRole('link', { name, exact: true }).isVisible()).toBe(await nav.locator(':scope > a', { hasText: name }).isHidden())
  await page.keyboard.press('Escape')
  // Room again: everything is back in the row, More hidden
  await nav.evaluate((el) => { el.closest('header')!.style.maxWidth = '' })
  await expect(more).toBeHidden()
  await expect(nav.locator(':scope > a', { hasText: 'Playground' })).toBeVisible()
})
