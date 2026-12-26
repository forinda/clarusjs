// #836 P2, #837 P1, #838 P4: a server page's data block. A sent store (state(v, { key })) and a seeded query are right
// in the first HTML and stay right once islands attach, with no request; two islands given the same members carry
// one copy of them.
import { expect, test } from '@playwright/test'

test('#837 P1: two islands given the same members share one copy, in the page data block', async ({ request }) => {
  const html = await (await request.get('/demos/page-data')).text()
  expect(html).toContain('<script type="application/json" id="cl-data">')
  expect(html.split('Member 40').length - 1).toBe(2) // the table once, and the list the server rendered
})

test('#836 P2, #838 P4: the sent store and the seeded query show from the first HTML, with no request; Refresh asks', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (r) => { if (r.url().includes('/api/demo-team')) asked.push(r.url()) })
  await page.goto('/demos/page-data')
  const card = page.locator('.team-card')
  await expect(page.locator('cl-island').filter({ has: card })).toHaveAttribute('data-cl-ready', '')
  await expect(card.locator('[data-part="user"]')).toHaveText('Signed in as Ada')
  await expect(card.locator('[data-part="team"]')).toHaveText('Team 1')
  // the islands that share the members work from their one copy
  await page.getByRole('button', { name: '40 members' }).click()
  await expect(page.locator('[data-part="roles"]')).toHaveText('· 4 roles')
  // its own island: attached before a choice, which it would otherwise reset as it attaches
  await expect(page.locator('cl-island[c="team-members"]')).toHaveAttribute('data-cl-ready', '')
  await page.getByLabel('Role').selectOption('Design')
  await expect(page.locator('[data-part="members"] li')).toHaveCount(10)
  expect(asked).toEqual([])
  await card.getByRole('button', { name: 'Refresh' }).click()
  await expect(card.locator('[data-part="team"]')).toHaveText('Team 1 (fetched)')
  expect(asked).toHaveLength(1)
})

test('#836 P2: with JavaScript off, the server rendered the sent store', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/demos/page-data')
  await expect(page.locator('.team-card [data-part="user"]')).toHaveText('Signed in as Ada')
  await context.close()
})
