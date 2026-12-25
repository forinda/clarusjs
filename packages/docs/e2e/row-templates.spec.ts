// #1263: a row template in an island. The server renders the fill in each row; rows the browser adds (a cleared
// filter, a new name) render it from the fill's own module, with the component it uses, escaped.
import { expect, test } from '@playwright/test'

test('#1263: rows the island adds render the page\'s fill, like the rows the server sent', async ({ page }) => {
  await page.goto('/guide/slots')
  const demo = page.locator('#row-pick-demo cl-island[c="row-pick"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  expect(JSON.parse((await demo.getAttribute('f'))!)).toEqual({ person: expect.stringMatching(/^\/assets\/.+\.js$/) })
  const rows = demo.locator('li')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(1).locator('strong.who')).toHaveText('Grace Hopper')
  const input = demo.getByLabel('Filter, or name someone new')
  await input.fill('ada')
  await expect(rows).toHaveCount(1)
  await input.fill('')
  await expect(rows).toHaveCount(3) // Grace and Alan again: rendered in the browser, by the fill's module
  await expect(rows.nth(1).locator('strong.who')).toHaveText('Grace Hopper')
  await expect(rows.nth(1).locator('.tone-chip')).toHaveText('Admiral')
  await input.fill('<b>Bo</b>')
  await demo.getByRole('button', { name: 'Add' }).click()
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(3).locator('strong.who')).toHaveText('<b>Bo</b>') // text, not markup
  await expect(rows.nth(3).locator('.tone-chip')).toHaveText('New')
})
