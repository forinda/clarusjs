// #1197 part 8: the Menu group's second scenarios: a player and bulk actions (toolbar), sort and format menus
// (menubar), a menu per row and a board (context menu), mail folders and a folded reader (sidebar), a folder path and
// a product page (breadcrumb). Menu items are chosen with the keyboard (a pointer waits on a list still settling).
import { expect, test } from '@playwright/test'

const ready = async (page: import('@playwright/test').Page, path: string, name: string) => {
  await page.goto(path)
  await page.locator(`cl-island[c="${name}-demo"][data-cl-ready]`).waitFor({ state: 'attached' })
  const d = page.locator(`[class*="${name}-demo"]`).first()
  await d.scrollIntoViewIfNeeded()
  return d
}

test('toolbar player: ← → between the controls; Play toggles; the skips stay within the track', async ({ page }) => {
  const d = await ready(page, '/components/toolbar', 'toolbar-player')
  await expect(d.locator('.out')).toHaveText('Paused at 1:20 of 3:34')
  await d.getByRole('button', { name: 'Back 10 seconds' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(d.getByRole('button', { name: 'Play' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(d.getByRole('button', { name: 'Play' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('ArrowRight')
  for (let i = 0; i < 16; i++) await page.keyboard.press('Enter')
  await expect(d.locator('.out')).toHaveText('Playing at 3:34 of 3:34')
})

test('toolbar bulk: the count follows the picks; the actions wait for one and act on those picked', async ({ page }) => {
  const d = await ready(page, '/components/toolbar', 'toolbar-bulk')
  const archive = d.getByRole('button', { name: 'Archive' })
  await expect(archive).toBeDisabled()
  await d.getByRole('checkbox', { name: 'Grace: Standup notes' }).check()
  await d.getByRole('checkbox', { name: 'Ada: Lunch?' }).check()
  await expect(d.locator('.count')).toHaveText('2 selected')
  await archive.click()
  await expect(d.getByRole('list', { name: 'Inbox' }).getByRole('listitem')).toHaveCount(1)
  await expect(d.locator('.count')).toHaveText('0 selected')
})

test('menubar notes: Sort and Show act on the list and show the choice checked', async ({ page }) => {
  const d = await ready(page, '/components/menubar', 'menubar-notes')
  const notes = d.getByRole('list', { name: 'Notes' }).getByRole('listitem')
  await expect(notes).toHaveText(['Book list ★', 'Trip to Lamu ★', 'Groceries'])
  await d.getByRole('menuitem', { name: 'Sort' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menu')).toHaveCount(1)
  await page.getByRole('menuitemradio', { name: 'Title' }).press('Enter')
  await expect(notes).toHaveText(['Book list ★', 'Groceries', 'Trip to Lamu ★'])
  await expect(page.getByRole('menuitemradio', { name: 'Title' })).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await d.getByRole('menuitem', { name: 'Show' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menu')).toHaveCount(1)
  await page.getByRole('menuitemradio', { name: 'Starred only' }).press('Enter')
  await expect(notes).toHaveText(['Book list ★', 'Trip to Lamu ★'])
})

test('menubar format: Bold, Italic and the alignment apply to the paragraph', async ({ page }) => {
  const d = await ready(page, '/components/menubar', 'menubar-format')
  const text = d.locator('.text')
  await d.getByRole('menuitem', { name: 'Format' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menu')).toHaveCount(1)
  await page.getByRole('menuitemcheckbox', { name: /Bold/ }).press('Enter')
  await expect(text).toHaveCSS('font-weight', '700')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await d.getByRole('menuitem', { name: 'Align' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menu')).toHaveCount(1)
  await page.getByRole('menuitemradio', { name: 'Centre' }).press('Enter')
  await expect(text).toHaveCSS('text-align', 'center')
})

test('context menu rows: each row has its own menu; Archive takes that message out', async ({ page }) => {
  const d = await ready(page, '/components/context-menu', 'context-menu-rows')
  await d.locator('.row', { hasText: 'Linus' }).focus()
  await page.keyboard.press('Shift+F10')
  await expect(page.getByRole('menu')).toHaveCount(1)
  await page.getByRole('menuitem', { name: 'Mark read' }).press('Enter')
  await expect(d.locator('.out')).toHaveText('Marked read: Release 0.37')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await d.locator('.row', { hasText: 'Ada' }).focus()
  await page.keyboard.press('Shift+F10')
  await expect(page.getByRole('menu')).toHaveCount(1)
  await page.getByRole('menuitem', { name: 'Archive' }).press('Enter')
  await expect(d.locator('.out')).toHaveText('Archived Lunch?')
  await expect(d.locator('.row')).toHaveCount(2)
})

test('context menu board: Add a note adds one; Clear waits for a note', async ({ page }) => {
  const d = await ready(page, '/components/context-menu', 'context-menu-board')
  const board = d.locator('.board')
  await board.focus()
  await page.keyboard.press('Shift+F10')
  await expect(page.getByRole('menuitem', { name: 'Clear the board' })).toHaveAttribute('aria-disabled', 'true')
  await page.getByRole('menuitem', { name: 'Add a note' }).press('Enter')
  await expect(d.locator('.note')).toHaveText(['Note 1'])
  await expect(page.getByRole('menu')).toHaveCount(0)
  await board.focus()
  await page.keyboard.press('Shift+F10')
  await expect(page.getByRole('menu')).toHaveCount(1)
  await page.getByRole('menuitem', { name: 'Clear the board' }).press('Enter')
  await expect(d.locator('.out')).toHaveText('0 notes')
})

test('sidebar mail: the folder clicked is the current one and the pane shows it', async ({ page }) => {
  const d = await ready(page, '/components/sidebar', 'sidebar-app')
  const nav = d.getByRole('navigation', { name: 'Mail folders' })
  await expect(nav.getByRole('link', { name: /Inbox/ })).toHaveAttribute('aria-current', 'page')
  await nav.getByRole('link', { name: /Drafts/ }).click()
  await expect(nav.getByRole('link', { name: /Drafts/ })).toHaveAttribute('aria-current', 'page')
  await expect(nav.getByRole('link', { name: /Inbox/ })).not.toHaveAttribute('aria-current', 'page')
  await expect(d.locator('h4')).toHaveText('Drafts')
  await expect(d.locator('.out')).toHaveText('1 unread')
})

test('sidebar collapsed: it starts folded away, and the trigger brings it back', async ({ page }) => {
  await page.goto('/components/sidebar') // no script of its own: nothing to wait for
  const d = page.locator('[class*="sidebar-collapsed-demo"]').first()
  const nav = d.getByRole('navigation', { name: 'Chapters', includeHidden: true })
  await expect(nav).toHaveAttribute('data-state', 'collapsed')
  await expect(nav).toBeHidden()
  await d.getByRole('button', { name: 'Chapters' }).click()
  await expect(nav).toBeVisible()
})

test('breadcrumb: two trails told apart by label; the last item is the current page', async ({ page }) => {
  await page.goto('/components/breadcrumb')
  const files = page.getByRole('navigation', { name: 'Folder path' })
  await expect(files.getByRole('link')).toHaveText(['Documents', 'Finance'])
  await expect(files.locator('[aria-current="page"]')).toHaveText('2026')
  await expect(page.getByRole('navigation', { name: 'Shop categories' }).locator('[aria-current="page"]')).toHaveText('Ridge 2')
})
