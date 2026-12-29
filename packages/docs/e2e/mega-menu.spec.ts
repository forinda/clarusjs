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
  expect((await (await axe(page)).include('.td-top-menu [popover]').analyze()).violations).toEqual([])
})

test('#1985: in the panel, arrow keys, Home and End move between its links; Tab out of it closes it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/guide/getting-started')
  await expect(page.locator('.td-top-menu [popover] [data-cl-u]')).toBeAttached()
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
