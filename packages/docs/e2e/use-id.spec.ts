// useId() (#1526): the accessibility guide's fields and disclosure. Each label and hint is tied to its own input, ids are
// unique on the page, and the island keeps the id the server made.
import { expect, test } from '@playwright/test'

test('accessibility guide: useId() ties each field to its label and hint, and the island keeps its id', async ({ page }) => {
  await page.goto('/guide/accessibility')
  const demo = page.locator('.id-demo')
  const name = demo.getByLabel('Name')
  const email = demo.getByLabel('Email')
  await expect(name).toHaveAccessibleDescription('As on your passport.')
  await expect(email).toHaveAccessibleDescription('We send the receipt here.')
  expect(await name.getAttribute('id')).toMatch(/^cl-[0-9a-z]+-\d+$/)
  expect(await name.getAttribute('id')).not.toBe(await email.getAttribute('id'))
  const ids = await page.locator('[id^="cl-"]').evaluateAll((els) => els.map((el) => el.id))
  expect(new Set(ids).size).toBe(ids.length)

  const button = page.getByRole('button', { name: 'Shipping details' })
  const panel = await button.getAttribute('aria-controls')
  expect(panel).toMatch(/^cl-[0-9a-z]+-\d+$/)
  await button.locator('xpath=ancestor::cl-island[@data-cl-ready]').waitFor({ state: 'attached' })
  await button.click()
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await expect(button).toHaveAttribute('aria-controls', panel!)
  await expect(page.locator(`[id="${panel}"]`)).toBeVisible()
})
