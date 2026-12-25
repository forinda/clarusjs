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
  // #1197: the list follows: no sidebar, rows by date
  await expect(demo.getByRole('list', { name: 'Folders' })).toHaveCount(0)
  await expect(demo.locator('caption')).toHaveText('Files, by date')
  await expect(demo.locator('tbody td:first-child')).toHaveText(['report.pdf', 'budget.xlsx', 'notes.md'])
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
  await expect(demo.locator('.out')).toHaveText('Zoom 90%')
  expect(await demo.locator('#app-view-pane').evaluate((el) => el.style.fontSize)).toBe('90%')
})

test('menu: a pointer resting on Zoom opens its submenu; moving to another item closes it', async ({ page }) => {
  const { menu } = await open(page)
  const sub = page.getByRole('menu', { name: 'Zoom' })
  // The anchored list may still be moving into place as the pointer arrives (it then rests on another item, or none):
  // leave and come back until the rest opens the submenu, as a person's pointer would (a pointer test: no Enter here)
  await expect(async () => {
    await page.mouse.move(0, 0)
    await menu.getByRole('menuitem', { name: 'Zoom', exact: true }).hover()
    await expect(sub).toBeVisible({ timeout: 1000 })
  }).toPass()
  await menu.getByRole('menuitem', { name: 'Full screen' }).hover()
  await expect(sub).toBeHidden()
  await expect(menu).toBeVisible()
})

test('#1197 #1783 row actions: Star, Delete and Duplicate, whose copy goes below its row with a menu that works', async ({ page }) => {
  await page.goto('/components/menu')
  const files = page.getByRole('list', { name: 'Files' })
  await files.locator('xpath=ancestor::cl-island[@data-cl-ready]').first().waitFor({ state: 'attached' })
  // In the middle of the screen: no scrolling to reach an item while its anchored menu moves with the page
  await files.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  // Each choice waits for its menu to finish closing: one still fading out is a second visible menu
  const choose = async (name: string, exact = false) => {
    await expect(page.getByRole('menu')).toHaveCount(1)
    await page.getByRole('menuitem', { name, exact }).press('Enter') // the keys: no wait for an anchored list to settle
    await expect(page.getByRole('menu')).toHaveCount(0)
  }
  await expect(files.getByRole('img', { name: 'Starred' })).toHaveCount(1)
  await files.getByRole('button', { name: 'Actions for report.pdf' }).click()
  await choose('Star', true)
  await expect(files.getByRole('listitem').first().getByRole('img', { name: 'Starred' })).toBeVisible()
  await files.getByRole('button', { name: 'Actions for report.pdf' }).click()
  await expect(page.getByRole('menuitem', { name: 'Unstar' })).toBeVisible()
  await choose('Delete')
  await expect(files.locator('li > span')).toHaveText(['budget.xlsx', 'notes.md'])
  // #1783: a row the browser renders goes where its item is, and its own menu works
  await files.getByRole('button', { name: 'Actions for budget.xlsx' }).click()
  await choose('Duplicate')
  await expect(files.locator('li > span')).toHaveText(['budget.xlsx', 'budget copy.xlsx', 'notes.md'])
  await files.getByRole('button', { name: 'Actions for budget copy.xlsx' }).click()
  await choose('Delete')
  await expect(files.locator('li > span')).toHaveText(['budget.xlsx', 'notes.md'])
})

test('#1197 account menu: Settings shows its page; Sign out swaps the menu for Sign in, with focus on it', async ({ page }) => {
  await page.goto('/components/menu')
  const account = page.getByRole('button', { name: 'Ada Lovelace' })
  await account.locator('xpath=ancestor::cl-island[@data-cl-ready]').first().waitFor({ state: 'attached' })
  await account.evaluate((el) => el.scrollIntoView({ block: 'center' })) // its menu opens below without scrolling the page
  await account.click()
  await page.getByRole('menuitem', { name: 'Settings' }).press('Enter') // the keys: no wait for an anchored list to settle
  await expect(page.locator('.page').filter({ hasText: 'Settings' })).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0) // closed, not still fading out
  await account.click()
  await page.getByRole('menuitem', { name: 'Sign out' }).press('Enter')
  const signIn = page.getByRole('button', { name: 'Sign in' })
  await expect(signIn).toBeFocused()
  await signIn.click()
  await expect(page.getByRole('button', { name: 'Ada Lovelace' })).toBeVisible()
})
