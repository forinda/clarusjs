// #1197: the list and drag examples in a real screen: ranking features and a play queue (sortable list), a shift rota
// and sprint planning (drag and drop), notifications and tasks (swipe), an address book and a build log (virtual
// list), stock and exchange rates (virtual grid).
import { expect, test } from '@playwright/test'

const demo = async (page: import('@playwright/test').Page, path: string, name: string) => {
  await page.goto(path)
  const d = page.locator(`[class*="${name}-demo"]`).first()
  await page.locator('cl-island[data-cl-ready]', { has: d }).or(page.locator(`cl-island[c="${name}-demo"][data-cl-ready]`)).first().waitFor({ state: 'attached' })
  return d
}
const drag = async (page: import('@playwright/test').Page, from: { x: number; y: number }, dx: number) => {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + dx, from.y, { steps: 10 })
  await page.mouse.up()
}

test('sortable priorities and playlist: a row moved with the keyboard changes the top pick and what plays next', async ({ page }) => {
  const d = await demo(page, '/components/sortable-list', 'sortable-list-priorities')
  await d.locator('[data-drag="offline"]').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Space')
  await expect(d.locator('.pick output')).toHaveText('Works offline')
  const q = page.locator('[class*="sortable-list-playlist-demo"]').first()
  await expect(q.locator('.next output')).toHaveText('Harbour Lights')
  await q.locator('[data-drag="rain"]').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Space')
  await expect(q.locator('.next output')).toHaveText('Rain on Tin')
  await expect(q.locator('.next')).toContainText('13:46 in all')
})

test('drag-drop shifts and sprint: a person picked up with Space covers a shift; a story dragged into the sprint adds its points', async ({ page }) => {
  const d = await demo(page, '/components/drag-drop', 'drag-drop-shifts')
  const shift = (name: string) => d.locator('section', { has: page.locator(`[aria-label="${name}"]`) })
  await expect(shift('Evening shift').locator('.need')).toHaveText('Needs 1 more')
  await d.locator('[data-drag="Achieng"]').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(shift('Evening shift').locator('[data-drag]')).toContainText(['Achieng'])
  await expect(shift('Evening shift').locator('.need')).toHaveText('Covered')
  const s = page.locator('[class*="drag-drop-sprint-demo"]').first()
  await expect(s.locator('.out')).toHaveText('3 of 13 points')
  const card = s.locator('[data-drag="Search filters"]')
  await s.scrollIntoViewIfNeeded() // measured where it'll be dragged
  const into = (await s.locator('[data-drop="sprint"]').boundingBox())!
  await card.hover()
  await page.mouse.down()
  await page.mouse.move(into.x + 20, into.y + into.height - 10, { steps: 8 })
  await page.mouse.up()
  await expect(s.locator('.out')).toHaveText('11 of 13 points')
  await s.locator('[data-drag="Invoice PDF"]').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(s.locator('.out')).toHaveText('16 of 13 points: over capacity')
})

test('swipe notifications and tasks: swiped left, a row\'s action works; Tab reaches the actions too', async ({ page }) => {
  const d = await demo(page, '/components/swipe', 'swipe-notifications')
  const first = d.locator('.note').first()
  await first.scrollIntoViewIfNeeded()
  const box = (await first.locator('.content').boundingBox())!
  await drag(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, -200)
  await expect(first).toHaveAttribute('data-open', '')
  await first.getByRole('button', { name: /^Dismiss/ }).click()
  await expect(d.locator('.note')).toHaveCount(2)
  await expect(d.getByRole('button', { name: /^Dismiss: New sign-in/ })).toBeFocused() // the next row's, not nothing
  await page.keyboard.press('Enter')
  await expect(d.getByRole('button', { name: /^Dismiss: Halima/ })).toBeFocused() // focus moves in a frame: wait for it
  await page.keyboard.press('Enter')
  await expect(d.locator('.done')).toHaveText('No notifications.')
  await expect(d.getByRole('list', { name: 'Notifications' })).toBeFocused()
  const t = page.locator('[class*="swipe-tasks-demo"]').first()
  await t.getByRole('button', { name: 'Snooze Call the landlord to tomorrow' }).focus()
  await page.keyboard.press('Enter')
  await expect(t.locator('.out')).toHaveText('Tomorrow: Call the landlord')
  await expect(t.getByRole('button', { name: 'Snooze Renew the car insurance to tomorrow' })).toBeFocused() // the same action, next row
  await t.getByRole('button', { name: 'Done: Book the dentist' }).focus()
  await page.keyboard.press('Enter')
  await expect(t.locator('.task')).toHaveCount(1)
  await expect(t.getByRole('button', { name: 'Done: Renew the car insurance' })).toBeFocused() // the last row went: the one before
  await page.keyboard.press('Enter')
  await expect(t.locator('.empty')).toHaveText('Nothing left for today.')
  await expect(t.getByRole('list', { name: 'Today' })).toBeFocused()
})

test('virtual contacts and log: few rows rendered of thousands; End reaches the last one', async ({ page }) => {
  await page.goto('/components/virtual-list')
  const box = page.getByRole('region', { name: 'Contacts' })
  await page.locator('cl-island[data-cl-ready]', { has: box }).first().waitFor({ state: 'attached' })
  expect(await box.locator('[data-index]').count()).toBeLessThan(60)
  await box.locator('[data-index="0"]').click()
  await page.keyboard.press('End')
  await expect(box.locator('[data-index="4999"]')).toBeFocused()
  await expect(box.locator('[data-index="4999"]')).toContainText('Zainab')
  const log = page.getByRole('region', { name: 'Build log' })
  await expect(log.locator('[data-index="0"]')).toContainText('Error:')
  await log.locator('[data-index="1"]').click()
  await page.keyboard.press('End')
  await expect(log.locator('[data-index="19999"]')).toBeFocused()
  expect(await log.locator('[data-index]').count()).toBeLessThan(80)
})

test('virtual stock and rates: Ctrl+End reaches the last cell; the header follows across', async ({ page }) => {
  await page.goto('/components/virtual-grid')
  const stock = page.getByRole('grid', { name: 'Stock by warehouse' })
  await page.locator('cl-island[data-cl-ready]', { has: stock }).first().waitFor({ state: 'attached' })
  await stock.focus()
  await page.keyboard.press('Control+End')
  await expect(stock.locator('[data-row="2999"][data-col="8"]')).toBeFocused()
  await expect(stock.getByRole('columnheader', { name: 'Lagos' })).toBeVisible()
  const rates = page.getByRole('grid', { name: 'Rates against the shilling' })
  await rates.focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Home')
  await expect(rates.locator('[data-row="364"][data-col="0"]')).toHaveText('2026-12-31')
})
