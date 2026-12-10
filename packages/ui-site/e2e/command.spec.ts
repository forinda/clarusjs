// Command palette (#1214): a dialog with a search field over ui-primitives' listbox, opened with ⌘K / Ctrl+K.
import { expect, test } from '@playwright/test'
import { axeViolations, modes, pageIn } from './helpers.ts'

const recent = (dialog: import('@playwright/test').Locator) =>
  dialog.getByRole('group', { name: 'Recent' }).getByRole('option').evaluateAll((os) => os.map((o) => o.id.replace(/^.*-recent:/, '')))

async function open(page: import('@playwright/test').Page) {
  await page.goto('/components/command')
  await page.locator('cl-island[c="command"][data-cl-ready]').first().waitFor({ state: 'attached' })
  const demo = page.locator('.demo:not(.example)')
  const dialog = page.getByRole('dialog', { name: 'Run an action' })
  return { demo, dialog, search: dialog.getByRole('combobox', { name: 'Run an action' }), trigger: demo.getByRole('button', { name: 'Run an action…' }) }
}

test('Ctrl+J (this site keeps Ctrl+K for its search) opens it with focus in the search; typing filters, Enter runs one, and focus goes back', async ({ page }) => {
  const { demo, dialog, search, trigger } = await open(page)
  await trigger.focus()
  await page.keyboard.press('Control+j')
  await expect(dialog).toBeVisible()
  await expect(search).toBeFocused()
  expect(await recent(dialog)).toEqual(['assign'])
  await search.fill('dark') // only in "Toggle theme"'s description
  await expect(dialog.getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(demo.locator('.out')).toHaveText('theme')
  await expect(trigger).toBeFocused()
  // Opened again: the search is empty, the command just run is first under Recent
  await trigger.click()
  await expect(search).toHaveValue('')
  await expect(dialog).toBeVisible()
  expect(await recent(dialog)).toEqual(['theme', 'assign'])
})

test('the keys move past disabled commands; Escape closes it; nothing matched says so', async ({ page }) => {
  const { dialog, search, trigger } = await open(page)
  await trigger.click()
  await search.fill('issue')
  await expect(search).toHaveAttribute('aria-activedescendant', /new-issue$/)
  await page.keyboard.press('ArrowDown') // "Close issue" is disabled
  await expect(search).toHaveAttribute('aria-activedescendant', /new-issue$/)
  await search.fill('zzz')
  await expect(dialog.getByRole('status')).toHaveText('No results')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
})

for (const mode of modes) {
  test(`/components/command passes axe, closed and open (${mode.label})`, async ({ browser }) => {
    const page = await pageIn(browser, mode)
    const { trigger } = await open(page)
    expect(await axeViolations(page)).toEqual([])
    await trigger.click()
    expect(await axeViolations(page)).toEqual([])
  })
}
