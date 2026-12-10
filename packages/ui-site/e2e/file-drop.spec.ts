// ui-primitives' file-drop (#1244), under the File upload page: Enter or Space on the zone's input browses.
import { expect, test } from '@playwright/test'

for (const key of ['Enter', ' ']) {
  test(`file drop: ${key === ' ' ? 'Space' : key} on the drop zone's input opens the file picker`, async ({ page }) => {
    await page.goto('/components/file-upload')
    await page.locator('cl-island[c="file-drop"][data-cl-ready]').first().waitFor({ state: 'attached' })
    const input = page.locator('.demo:not(.example) input[type="file"]')
    await input.focus()
    const chooser = page.waitForEvent('filechooser')
    await page.keyboard.press(key)
    expect((await chooser).isMultiple()).toBe(true)
  })
}

test('file drop: the icons are the page\'s slot fills, in every listed file; the list keeps them as it changes', async ({ page }) => {
  await page.goto('/components/file-upload')
  await page.locator('cl-island[c="file-drop"][data-cl-ready]').first().waitFor({ state: 'attached' })
  const upload = page.locator('.demo:not(.example) [data-part="file-upload"]')
  const txt = (name: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('x') })
  await upload.locator('input[type="file"]').setInputFiles([txt('a.txt'), txt('b.txt')])
  await expect(upload.locator('[data-part="file-preview"] svg')).toHaveCount(2)
  await expect(upload.locator('[data-part="file-remove"] svg')).toHaveCount(2)
  await upload.getByRole('button', { name: 'Remove a.txt' }).click()
  await expect(upload.locator('[data-part="file-remove"] svg')).toHaveCount(1)
  await expect(upload.getByRole('button', { name: 'Remove b.txt' })).toBeVisible()
})
