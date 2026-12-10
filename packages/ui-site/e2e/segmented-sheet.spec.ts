// #1220 a segmented control on the toggle page and a drawer dragged closed on the sheet page; #1246 an avatar whose
// picture fails shows its initials.
import { expect, test } from '@playwright/test'

test('toggle: the segmented control picks one view, the chosen one pressed; search finds "Segmented control"', async ({ page }) => {
  await page.goto('/components/toggle')
  const demo = page.locator('[class*="toggle-segmented-demo"]')
  await page.locator('cl-island[data-cl-ready]', { has: demo.locator('[data-part="toggle-group"]') }).first().waitFor({ state: 'attached' })
  const group = demo.getByRole('group', { name: 'View' })
  await expect(group).toHaveAttribute('data-variant', 'segmented')
  await group.getByRole('button', { name: 'Month' }).click()
  await expect(group.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true')
  await expect(group.getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'false')
  await expect(demo.locator('output')).toHaveText('Showing: month')
  await expect(page.getByRole('heading', { name: 'Segmented control' })).toBeVisible()
})

test('sheet: the drawer, from the bottom with its handle, closes when dragged down', async ({ page }) => {
  await page.goto('/components/sheet')
  await page.locator('cl-island[data-cl-ready]', { has: page.locator('#sheet-drawer') }).first().waitFor({ state: 'attached' })
  await page.getByRole('button', { name: 'Open the drawer' }).click()
  const sheet = page.locator('#sheet-drawer')
  await expect(sheet).toBeVisible()
  await expect(sheet.locator('[data-part="sheet-handle"]')).toBeVisible()
  await page.waitForTimeout(300) // its opening slide
  const b = (await sheet.locator('p').boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 300, { steps: 10 })
  await page.mouse.up()
  await expect(sheet).toBeHidden()
})

test('avatar: a picture that fails to load gives way to the initials (role="img", named by alt; data-state="error"); a working one shows', async ({ page }) => {
  await page.goto('/components/avatar')
  const demo = page.locator('.demo').first()
  await page.locator('cl-island[c="avatar"][data-cl-ready]').first().waitFor({ state: 'attached' })
  const broken = demo.locator('[data-part="avatar"]').nth(2)
  await expect(broken).toHaveAttribute('data-state', 'error')
  await expect(broken.getByRole('img', { name: 'Grace Hopper' })).toHaveText('GH')
  await expect(broken.locator('img')).toBeHidden()
  const ok = demo.locator('[data-part="avatar"]').first()
  await expect(ok).toHaveAttribute('data-state', 'loaded')
  await expect(ok.getByRole('img', { name: 'clarusjs' })).toBeVisible()
  await expect(demo.locator('[data-part="avatar"]').nth(3).locator('[data-part="avatar-fallback"] svg')).toBeVisible() // the fallback slot's icon
})
