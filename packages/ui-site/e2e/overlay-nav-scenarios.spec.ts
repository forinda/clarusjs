// #1197: the overlay and navigation examples in a real screen: discarding changes and removing a member
// (alert-dialog), mentions and issue links (preview-card), product photos and first-run tips (carousel), order
// tracking and a setup flow (stepper), an app bar and a docs header (navbar).
import { expect, test } from '@playwright/test'

const ready = async (page: import('@playwright/test').Page, path: string, name: string) => {
  await page.goto(path)
  await page.locator(`cl-island[c="${name}-demo"][data-cl-ready]`).waitFor({ state: 'attached' })
  return page.locator(`[class*="${name}-demo"]`).first()
}

test('alert-dialog discard: Discard shows once the reply changed; Keep editing keeps it, Discard puts back the saved text', async ({ page }) => {
  const d = await ready(page, '/components/alert-dialog', 'alert-dialog-discard')
  const reply = d.getByRole('textbox', { name: 'Reply' })
  await expect(d.getByRole('button', { name: 'Discard changes…' })).toHaveCount(0)
  await reply.fill('Draft that should go')
  await d.getByRole('button', { name: 'Discard changes…' }).click()
  const alert = page.getByRole('alertdialog', { name: 'Discard your changes?' })
  await expect(alert).toBeVisible()
  await alert.getByRole('button', { name: 'Keep editing' }).click()
  await expect(alert).toBeHidden()
  await expect(reply).toHaveValue('Draft that should go')
  await d.getByRole('button', { name: 'Discard changes…' }).click()
  await alert.getByRole('button', { name: 'Discard' }).click()
  await expect(reply).toHaveValue('Thanks for the call today. Here are the next steps we agreed on.')
  await expect(d.locator('.out')).toHaveText('Changes discarded.')
  await expect(reply).toBeFocused() // the trigger went with the changes: focus is back on the reply
})

test('alert-dialog member: the alert names the row\'s member, and Remove takes them off the list', async ({ page }) => {
  const d = await ready(page, '/components/alert-dialog', 'alert-dialog-member')
  await expect(d.getByRole('button', { name: /^Remove / })).toHaveCount(2) // the owner can't be removed
  await d.getByRole('button', { name: 'Remove Grace Wanjiku' }).click()
  const alert = page.getByRole('alertdialog', { name: 'Remove Grace Wanjiku?' })
  await expect(alert).toBeVisible()
  await alert.getByRole('button', { name: 'Remove' }).click()
  await expect(alert).toBeHidden()
  await expect(d.locator('li', { hasText: 'Grace Wanjiku' })).toHaveCount(0)
  await expect(d.locator('.out')).toHaveText('Grace Wanjiku was removed from the team.')
})

test('preview-card mention and issue: resting on a link opens its card', async ({ page }) => {
  await page.goto('/components/preview-card')
  const mention = page.locator('[class*="preview-card-mention-demo"]').first()
  await page.locator('cl-island[data-cl-ready]').first().waitFor({ state: 'attached' })
  await mention.getByRole('link', { name: '@Kofi' }).hover()
  await expect(page.getByText('Backend engineer · Accra, 08:14').filter({ visible: true })).toHaveCount(1)
  const issue = page.locator('[class*="preview-card-issue-demo"]').first()
  await issue.getByRole('link', { name: '#398' }).hover()
  await expect(page.getByText('Searching "José" finds nothing', { exact: true }).filter({ visible: true })).toHaveCount(1)
})

test('carousel gallery and onboarding: one dot per slide, each slide named', async ({ page }) => {
  await page.goto('/components/carousel')
  const gallery = page.locator('[class*="carousel-gallery-demo"]').first()
  await expect(gallery.getByRole('img', { name: 'Open: two compartments and a pen loop' })).toBeAttached()
  await expect(gallery.getByRole('button', { name: /^Slide \d$/ })).toHaveCount(4)
  const tips = page.locator('[class*="carousel-onboarding-demo"]').first()
  await expect(tips.getByRole('heading', { name: 'Invite your accountant' })).toBeAttached()
})

test('stepper tracking and setup: the current step is marked; Back and Next move it; Finish completes them all', async ({ page }) => {
  await page.goto('/components/stepper')
  const track = page.locator('[class*="stepper-tracking-demo"]').first()
  await expect(track.locator('[aria-current="step"]')).toContainText('Shipped')
  const d = await ready(page, '/components/stepper', 'stepper-setup')
  await expect(d.getByRole('button', { name: 'Back' })).toBeDisabled()
  await d.getByRole('button', { name: 'Next' }).click()
  await expect(d.locator('[aria-current="step"]')).toContainText('Team')
  await d.getByRole('button', { name: 'Next' }).click()
  await d.getByRole('button', { name: 'Finish' }).click()
  await expect(d.locator('.out')).toHaveText('Your workspace is ready.')
  await expect(d.locator('[aria-current="step"]')).toHaveCount(0)
})

test('navbar app and docs: the current page is marked; on a phone the links are in the menu sheet', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
  await page.goto('/components/navbar')
  const app = page.locator('[class*="navbar-app-demo"]').first()
  await expect(app.getByRole('navigation', { name: 'App' }).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
  const docs = page.locator('[class*="navbar-docs-demo"]').first()
  await expect(docs.getByRole('link', { name: 'Orbit v3.2' })).toBeVisible()
  await page.context().close()
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage()
  await phone.goto('/components/navbar')
  await phone.locator('cl-island[data-cl-ready]').first().waitFor({ state: 'attached' })
  const bar = phone.locator('[class*="navbar-app-demo"]').first()
  await bar.getByRole('button', { name: /menu/i }).click()
  await expect(phone.getByRole('link', { name: 'Your account' })).toBeVisible()
  await phone.context().close()
})
