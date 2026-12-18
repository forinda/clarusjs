// The example plugin end to end: its server value, request value, browser value and env contract in one app.
import { expect, test } from '@playwright/test'

test('the page shows the plugin values: the visitor (a request value) and NOTES_LIMIT parsed by its contract', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'visitor', value: 'ann', url: baseURL! }])
  await page.goto('/')
  await expect(page.getByText('You are ann, with 0 of your own. The store keeps 3.')).toBeVisible()
})

test('an island adds a note through the browser app.notes; the server store (app.notes) keeps it, at most NOTES_LIMIT', async ({ page, context, baseURL }) => {
  // A visitor of this run's own: the store is shared by the whole preview server (retries, other tests).
  const bob = `bob-${test.info().retry}-${Date.now()}`
  await context.addCookies([{ name: 'visitor', value: bob, url: baseURL! }])
  await page.goto('/')
  await expect(page.locator('cl-island[data-cl-ready]')).toBeAttached()
  for (const text of ['one', 'two', 'three', 'four']) {
    await page.getByLabel('Note', { exact: true }).fill(text)
    await page.getByRole('button', { name: 'Add' }).click()
    await expect(page.getByRole('list', { name: 'Added now' }).getByText(`${bob}: ${text}`)).toBeVisible()
  }
  await page.reload()
  await expect(page.getByRole('list', { name: 'Notes' }).getByRole('listitem').filter({ hasText: bob })).toHaveText([`${bob}: two`, `${bob}: three`, `${bob}: four`])
  await expect(page.getByText('with 3 of your own')).toBeVisible()
})

test('the endpoint answers a body that is not a note with a 400, not a 500', async ({ request }) => {
  for (const data of ['null', '{', '{"text":"  "}']) {
    const response = await request.post('/api/notes', { data, headers: { 'content-type': 'application/json' } })
    expect(response.status(), data).toBe(400)
  }
})
