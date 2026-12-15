// #863 item 3 (WCAG 2.4.3): a dialog opened from a menu item gives focus back to the menu's trigger when it closes (the
// menu closes before (select) runs); a cancelled (select) keeps the menu open on the item.
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/view/test/menu-dialog')
  await expect(page.locator('cl-island:not([data-cl-ready])')).toHaveCount(0)
})

for (const by of ['mouse', 'keyboard'] as const) {
  test(`menu → Rename… (${by}) → Escape: focus is back on the trigger`, async ({ page }) => {
    const trigger = page.getByRole('button', { name: 'Actions' })
    const menu = page.getByRole('menu', { name: 'Actions' })
    if (by === 'mouse') {
      await trigger.click()
      await menu.getByRole('menuitem', { name: 'Rename…' }).click()
    } else {
      await trigger.focus()
      await page.keyboard.press('Enter')
      await expect(menu.getByRole('menuitem', { name: 'Rename…' })).toBeFocused()
      await page.keyboard.press('Enter')
    }
    const dialog = page.getByRole('dialog', { name: 'Rename' })
    await expect(dialog).toBeVisible()
    await expect(menu).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
  })
}

test('menu: a cancelled (select) keeps it open, focus on the item', async ({ page }) => {
  await page.getByRole('button', { name: 'Actions' }).click()
  const menu = page.getByRole('menu', { name: 'Actions' })
  const keep = menu.getByRole('menuitem', { name: 'Keep open' })
  await keep.click()
  await expect(menu).toBeVisible()
  await expect(keep).toBeFocused()
  await page.waitForTimeout(100) // and stays there (the toggle event that follows doesn't move it)
  await expect(keep).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(page.getByRole('button', { name: 'Actions' })).toBeFocused()
})

test('context menu → Rename… → Escape: focus is back where it was; a cancelled (select) keeps it open on the item', async ({ page }) => {
  const file = page.getByLabel(/^report\.pdf/)
  await file.focus()
  await page.keyboard.press('Shift+F10')
  const menu = page.locator('#file-list')
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('menuitem').first()).toBeFocused() // focus moves in on the toggle event, after it shows
  await page.keyboard.press('Enter') // the first item, Rename…
  const dialog = page.getByRole('dialog', { name: 'Rename' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(file).toBeFocused()
  await page.keyboard.press('Shift+F10')
  await expect(menu.getByRole('menuitem', { name: 'Rename…' })).toBeFocused() // open, on its first item
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter') // Keep open
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Keep open' })).toBeFocused()
})

// A menu inside another open popover: the browser doesn't give focus back when it closes (only a popover opened with
// none open does), so the menu does, before (select) runs
test('a menu and a context menu inside another popover: focus is back on the trigger, or where it was, when (select) runs', async ({ page }) => {
  await page.getByRole('button', { name: 'Panel' }).click()
  const where = page.locator('#where')
  const trigger = page.getByRole('button', { name: 'More' })
  await trigger.click()
  await page.getByRole('menu', { name: 'More' }).getByRole('menuitem', { name: 'Copy' }).click()
  await expect(where).toHaveText('copy: more-trigger')
  await expect(trigger).toBeFocused()
  await where.evaluate((el) => { el.textContent = '' })
  const row = page.getByLabel('row.pdf', { exact: true })
  await row.focus()
  await page.keyboard.press('Shift+F10')
  await expect(page.locator('#row-list')).toBeVisible()
  await expect(page.locator('#row-list').getByRole('menuitem').first()).toBeFocused() // focus moves in on the toggle event, after it shows
  await page.keyboard.press('Enter')
  await expect(where).toHaveText('copy: row.pdf')
  await expect(row).toBeFocused()
})
