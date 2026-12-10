// #1241 the menu's other parts: checkbox and radio items keep it open; a submenu opens with → (and a resting pointer),
// closes with ← back on its trigger; arrows pass separators and labels; icons fill the items' slots.
import { expect, test } from '@playwright/test'

async function open(page: import('@playwright/test').Page) {
  await page.goto('/components/menu')
  const demo = page.locator('[class*="menu-app-demo"]')
  await demo.locator('cl-island[c="menu"][data-cl-ready]').waitFor({ state: 'attached' })
  await demo.getByRole('button', { name: 'View' }).click()
  const menu = page.getByRole('menu', { name: 'View' })
  await expect(menu).toBeVisible()
  return { demo, menu }
}

test('menu: a checkbox item toggles and a radio item picks one, the menu staying open; the page sees both', async ({ page }) => {
  const { demo, menu } = await open(page)
  const sidebar = menu.getByRole('menuitemcheckbox', { name: /Show sidebar/ })
  await expect(sidebar).toBeFocused()
  await expect(sidebar).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Enter')
  await expect(sidebar).toHaveAttribute('aria-checked', 'false')
  await expect(menu).toBeVisible()
  await menu.getByRole('menuitemradio', { name: 'Date' }).click()
  await expect(menu.getByRole('menuitemradio', { name: 'Date' })).toHaveAttribute('aria-checked', 'true')
  await expect(menu.getByRole('menuitemradio', { name: 'Name' })).toHaveAttribute('aria-checked', 'false')
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('group', { name: 'Sort by' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(demo.locator('p')).toContainText('Sidebar hidden, sorted by date')
})

test('menu: arrows pass the separator and label; → opens Zoom on its first item, ← closes it back on Zoom; Enter in it chooses and closes all', async ({ page }) => {
  const { demo, menu } = await open(page)
  await page.keyboard.press('ArrowDown') // past the separator and the group's label
  await expect(menu.getByRole('menuitemradio', { name: 'Name' })).toBeFocused()
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowUp')
  const zoom = menu.getByRole('menuitem', { name: 'Zoom', exact: true })
  await expect(zoom).toBeFocused()
  await expect(zoom.locator('[data-part="menu-sub-icon"] svg')).toBeVisible() // the chevron slot's icon
  await page.keyboard.press('ArrowRight')
  const sub = page.getByRole('menu', { name: 'Zoom' })
  await expect(sub).toBeVisible()
  await expect(sub.getByRole('menuitem', { name: /Zoom in/ })).toBeFocused()
  await expect(zoom).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('ArrowLeft')
  await expect(sub).toBeHidden()
  await expect(zoom).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(sub.getByRole('menuitem', { name: /Zoom in/ })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(menu).toBeHidden()
  await expect(demo.locator('p')).toContainText('chose: zoom-out')
})

test('menu: a pointer resting on Zoom opens its submenu; moving to another item closes it', async ({ page }) => {
  const { menu } = await open(page)
  await menu.getByRole('menuitem', { name: 'Zoom', exact: true }).hover()
  const sub = page.getByRole('menu', { name: 'Zoom' })
  await expect(sub).toBeVisible()
  await menu.getByRole('menuitem', { name: 'Full screen' }).hover()
  await expect(sub).toBeHidden()
  await expect(menu).toBeVisible()
})
