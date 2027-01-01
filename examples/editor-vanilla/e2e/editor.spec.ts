// #2074: the editor runs with no framework. A plain page built by plain Vite (no clarusjs plugin, no islands) makes a
// composer from createEditorCore(), wires markup of its own with toolbar() and suggestion(), and reads state with
// get() and subscribe(): typing, formatting, a mention, sending and the events all work.
import { expect, test } from '@playwright/test'

test('a composer on a plain page: type, format, mention, send', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  expect(await page.locator('cl-island, [data-cl-e]').count()).toBe(0) // nothing of clarusjs's HTML

  const field = page.getByRole('textbox', { name: 'Note' })
  const bold = page.getByRole('button', { name: 'Bold' })
  const send = page.getByRole('button', { name: 'Send' })
  await expect(send).toBeDisabled()

  await field.click()
  await bold.click()
  await expect(bold).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.type('Hello ')
  await expect(field.locator('strong')).toHaveText('Hello')
  await bold.click()
  await expect(bold).toHaveAttribute('aria-pressed', 'false')

  await page.keyboard.type('@gra')
  const option = page.getByRole('option', { name: 'Grace Hopper' })
  await expect(option).toBeVisible()
  await expect(field).toHaveAttribute('aria-activedescendant', /.+/)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('option')).toHaveCount(0)
  await expect(field).toContainText('Grace Hopper')

  await expect(page.locator('.count')).toHaveText(/^\d+ \/ 280$/)
  await expect(page.locator('.count')).not.toHaveText('0 / 280')
  await expect(send).toBeEnabled()
  await page.keyboard.press('Enter') // Enter sends
  const sent = page.locator('.sent li')
  await expect(sent).toHaveCount(1)
  await expect(sent.locator('strong')).toHaveText('Hello')
  await expect(sent).toContainText('Grace Hopper')
  await expect(field).toHaveText('') // cleared after the send
  await expect(page.locator('.count')).toHaveText('0 / 280')
  await expect(send).toBeDisabled()

  const events = await page.evaluate(() => (window as unknown as { events: string[] }).events)
  expect(events).toContain('focus')
  expect(events).toContain('update')
  expect(events).toContain('send')
  // stopping the behaviours and destroying the editor: the editable goes, and the buttons do nothing (and throw nothing)
  await page.evaluate(() => (window as unknown as { stop: () => void }).stop())
  await expect(page.getByRole('textbox', { name: 'Note' })).toHaveCount(0)
  await bold.click()
  expect(errors).toEqual([])
})
