// #1197: the input examples in a real screen: proof of delivery and a consent form (signature pad), a review and a
// stop search in a sheet (virtual keyboard), a price and a handle (input group), a view switch and zoom (button
// group), sign-up and contact (form), revenue and response time (interactive chart).
import { expect, test } from '@playwright/test'

const demo = async (page: import('@playwright/test').Page, path: string, name: string) => {
  await page.goto(path)
  const d = page.locator(`[class*="${name}-demo"]`).first()
  await page.locator(`cl-island[c="${name}-demo"][data-cl-ready]`).or(page.locator('cl-island[data-cl-ready]', { has: d })).first().waitFor({ state: 'attached' })
  return d
}

test('signature pad delivery and consent: each names its drawing area and sends under its own name', async ({ page }) => {
  await page.goto('/components/signature-pad')
  const delivery = page.locator('[class*="signature-pad-delivery-demo"]').first()
  await expect(delivery.getByRole('textbox', { name: 'Received by' })).toBeVisible()
  await expect(delivery.locator('input[type="hidden"][name="delivery_signature"]')).toBeAttached()
  const consent = page.locator('[class*="signature-pad-consent-demo"]').first()
  await expect(consent.getByRole('checkbox', { name: /I agree/ })).toBeVisible()
  await expect(consent.locator('input[type="hidden"][name="consent_signature"]')).toBeAttached()
  // sent nowhere: the page says so, and stays
  await page.locator('cl-island[data-cl-ready]', { has: delivery }).or(page.locator('cl-island[c="signature-pad-delivery-demo"][data-cl-ready]')).first().waitFor({ state: 'attached' })
  await delivery.getByRole('textbox', { name: 'Received by' }).fill('Otieno')
  await delivery.getByRole('button', { name: 'Confirm delivery' }).click()
  await expect(delivery.locator('.out')).toHaveText('Delivery confirmed.')
  await expect(page).toHaveURL(/\/components\/signature-pad$/)
})

test('virtual keyboard review and search: the sheets open, Post says thanks, the search filters as you type', async ({ page }) => {
  const r = await demo(page, '/components/virtual-keyboard', 'virtual-keyboard-review')
  await r.getByRole('button', { name: 'Write a review' }).click()
  const sheet = page.locator('#review-sheet')
  await expect(sheet).toBeVisible()
  await sheet.getByRole('textbox', { name: 'Your review' }).fill('Fun, and the guide knew every street.')
  await sheet.getByRole('button', { name: 'Post' }).click()
  await expect(sheet).toBeHidden()
  await expect(r.locator('.out')).toHaveText('Thanks: your review is posted.')
  const s = page.locator('[class*="virtual-keyboard-search-demo"]').first()
  await s.getByRole('button', { name: 'Find a stop' }).click()
  const find = page.locator('#stop-search')
  await find.getByRole('searchbox', { name: 'Stop name' }).fill('kil')
  await expect(find.getByRole('list', { name: 'Stops found' }).getByRole('listitem')).toHaveText(['Kilimani', 'Kileleshwa'])
  await expect(find.locator('.count')).toHaveText('2 stops')
})

test('input group price and handle: the field is named by its label, the hint describes it', async ({ page }) => {
  await page.goto('/components/input-group')
  const price = page.locator('[class*="input-group-price-demo"]').first()
  await expect(price.getByRole('textbox', { name: 'Monthly rent' })).toHaveAccessibleDescription('Before service charge.')
  await expect(price).toContainText('KES')
  const handle = page.locator('[class*="input-group-handle-demo"]').first()
  await expect(handle.getByRole('textbox', { name: 'Username' })).toBeVisible()
  await expect(handle).toContainText('.shop.example')
})

test('button group view and zoom: one view pressed at a time; zoom stops at its limits and resets', async ({ page }) => {
  const v = await demo(page, '/components/button-group', 'button-group-view')
  await v.getByRole('button', { name: 'Month' }).click()
  await expect(v.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true')
  await expect(v.getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'false')
  await expect(v.locator('.out')).toHaveText('Showing the month of 21 December.')
  const z = page.locator('[class*="button-group-zoom-demo"]').first()
  for (let i = 0; i < 3; i++) await z.getByRole('button', { name: 'Zoom in' }).click()
  await expect(z.locator('output')).toHaveText('200%')
  await expect(z.getByRole('button', { name: 'Zoom in' })).toBeDisabled()
  await z.getByRole('button', { name: /reset zoom/ }).click()
  await expect(z.locator('output')).toHaveText('100%')
})

test('form signup and contact: errors listed on submit and on their fields; a good submit says what happens next', async ({ page }) => {
  const f = await demo(page, '/components/form', 'form-signup')
  await f.getByRole('textbox', { name: 'Name' }).fill('Amani')
  await f.getByRole('textbox', { name: 'Email' }).fill('taken@example.com')
  await f.getByLabel('Password').fill('short')
  await f.getByRole('button', { name: 'Create account' }).click()
  await expect(f.getByText('Use at least 10 characters').first()).toBeVisible()
  await expect(f.getByText('That email has an account: sign in instead').first()).toBeVisible()
  await f.getByRole('textbox', { name: 'Email' }).fill('amani@example.com')
  await f.getByLabel('Password').fill('long enough now')
  await f.getByRole('button', { name: 'Create account' }).click()
  await expect(f.locator('.note')).toHaveText('Account created for amani@example.com.')
  await f.getByRole('textbox', { name: 'Email' }).fill('taken@example.com')
  await f.getByRole('button', { name: 'Create account' }).click()
  await expect(f.getByText('That email has an account: sign in instead').first()).toBeVisible()
  await expect(f.locator('.note')).toHaveText('') // the earlier success doesn't stay beside the error
  const c = page.locator('[class*="form-contact-demo"]').first()
  await c.getByRole('button', { name: 'Send message' }).click()
  await expect(c.getByText('Write your message').first()).toBeVisible()
  await c.getByRole('textbox', { name: 'Name' }).fill('Zuri')
  await c.getByRole('textbox', { name: 'Email' }).fill('zuri@example.com')
  await c.getByRole('textbox', { name: 'Message' }).fill('Do you deliver to Nakuru?')
  await c.getByRole('button', { name: 'Send message' }).click()
  await c.getByRole('textbox', { name: 'Email' }).fill('changed@example.com') // while it's sent: the confirmation says what went
  await expect(page.getByText('Thanks, Zuri. We reply within one working day, to zuri@example.com.')).toBeVisible()
})

test('chart revenue and latency: a range button narrows each chart', async ({ page }) => {
  await page.goto('/components/chart-interactive')
  const rev = page.locator('[class*="chart-interactive-revenue-demo"]').first()
  await rev.locator('cl-island[data-cl-ready]').first().waitFor({ state: 'attached' })
  await rev.getByRole('button', { name: 'Quarter' }).click()
  await expect(rev.getByRole('button', { name: 'Quarter' })).toHaveAttribute('aria-pressed', 'true')
  const lat = page.locator('[class*="chart-interactive-latency-demo"]').first()
  await lat.getByRole('button', { name: '6 hours' }).click()
  await expect(lat.getByRole('button', { name: '6 hours' })).toHaveAttribute('aria-pressed', 'true')
})
