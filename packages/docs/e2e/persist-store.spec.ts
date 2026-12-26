// #836 P4: a store persist() keeps in a cookie: the browser writes it on change, and the server page renders the
// request's cookie value in its HTML (no flash of the initial value), shared() in an island included.
import { expect, test } from '@playwright/test'

test('#836 P4: a cookie-persisted store is written on change and rendered by the server on the next load', async ({ page, context }) => {
  await page.goto('/demos/persist')
  const island = page.locator('cl-island').filter({ has: page.locator('.persist-demo') })
  await expect(island).toHaveAttribute('data-cl-ready', '')
  await expect(page.locator('.persist-demo output')).toHaveText('Counted 0')
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Count', exact: true }).click()
  await expect(page.locator('.persist-demo output')).toHaveText('Counted 3')
  const cookie = (await context.cookies()).find((c) => c.name === 'docs-persist-demo')
  expect(decodeURIComponent(cookie!.value)).toBe('[0,3]')
  expect(cookie!.sameSite).toBe('Lax')
  // The server's HTML, before any script: the saved count
  const html = await (await page.request.get('/demos/persist')).text()
  expect(html).toMatch(/Counted <!--\[\d+-->3<!--\]-->/)
  await page.reload()
  await expect(page.locator('.persist-demo output')).toHaveText('Counted 3')
  // A cookie persist() didn't write renders the initial value
  await context.addCookies([{ name: 'docs-persist-demo', value: encodeURIComponent('{"nope":1}'), url: page.url() }])
  expect(await (await page.request.get('/demos/persist')).text()).toMatch(/Counted <!--\[\d+-->0<!--\]-->/)
  await page.getByRole('button', { name: 'Reset' }).click()
})
