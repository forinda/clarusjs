// {{ value }} prints an object as JSON indented by two, in the server's HTML and after an island changes it.
import { expect, test } from '@playwright/test'

test('an object in a hole prints as JSON on the server and after an island update', async ({ page, browser }) => {
  const off = await browser.newContext({ javaScriptEnabled: false })
  const plain = await off.newPage()
  await plain.goto('/guide/holes')
  await expect(plain.locator('.display-demo pre')).toHaveText('{\n  "name": "Ada",\n  "tags": [\n    "admin"\n  ]\n}')
  await off.close()

  await page.goto('/guide/holes')
  const demo = page.locator('.display-demo')
  await expect(demo.locator('pre')).toHaveText('{\n  "name": "Ada",\n  "tags": [\n    "admin"\n  ]\n}')
  await expect(page.locator('cl-island[c="display-demo"]')).toHaveAttribute('data-cl-ready', '')
  await demo.getByRole('button', { name: 'Add a tag' }).click()
  await expect(demo.locator('pre')).toHaveText('{\n  "name": "Ada",\n  "tags": [\n    "admin",\n    "editor"\n  ]\n}')
})
