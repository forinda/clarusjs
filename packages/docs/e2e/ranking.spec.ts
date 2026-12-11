// The lists guide's ranking demo (#1301 follow-up): rows reranked by keyboard, typed rank and pointer drag, and
// deleted; every rank follows, focus stays on a moved row.
import { expect, test } from '@playwright/test'

test('lists guide: rerank by keyboard, typed rank and drag; delete', async ({ page }) => {
  await page.goto('/guide/lists')
  const demo = page.locator('.ranking-demo')
  await demo.locator('xpath=ancestor::cl-island[@data-cl-ready]').waitFor({ state: 'attached' })
  const order = () => demo.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => `${tr.querySelector('td')!.textContent}:${tr.getAttribute('data-id')}`))
  await demo.locator('tr[data-id="1"]').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  expect(await order()).toEqual(['1:2', '2:3', '3:1', '4:4'])
  await expect(demo.locator('tr[data-id="1"]')).toBeFocused()
  await expect(demo.getByRole('status')).toContainText(/Dropped/)

  const box = demo.locator('tr[data-id="4"] input')
  await box.fill('1')
  await box.press('Enter')
  expect(await order()).toEqual(['1:4', '2:2', '3:3', '4:1'])

  const from = (await demo.locator('tr[data-id="1"]').boundingBox())!
  const to = (await demo.locator('tbody tr').first().boundingBox())!
  await page.mouse.move(from.x + 30, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + 30, from.y + from.height / 2 - 10, { steps: 3 })
  await page.mouse.move(to.x + 30, to.y + 2, { steps: 8 })
  await page.mouse.up()
  expect(await order()).toEqual(['1:1', '2:4', '3:2', '4:3'])

  await demo.getByRole('button', { name: 'Delete Fix the build' }).click()
  expect(await order()).toEqual(['1:1', '2:4', '3:3'])
})

test('#1331 review: a rank past the end shows the rank it got; Delete moves focus to the next row\'s Delete, then the table', async ({ page }) => {
  await page.goto('/guide/lists')
  const demo = page.locator('.ranking-demo')
  await demo.locator('xpath=ancestor::cl-island[@data-cl-ready]').waitFor({ state: 'attached' })
  const last = demo.locator('tbody tr').last().locator('input')
  await last.fill('99')
  await last.press('Enter')
  await last.blur()
  await expect(demo.locator('tbody tr').last().locator('input')).toHaveValue('4')
  const deletes = demo.locator('[data-delete]')
  await deletes.first().focus()
  const second = await deletes.nth(1).getAttribute('aria-label')
  await page.keyboard.press('Enter')
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', second!)
  for (let left = 3; left > 0; left--) await page.keyboard.press('Enter')
  await expect(demo.locator('table')).toBeFocused() // the list is empty
})
