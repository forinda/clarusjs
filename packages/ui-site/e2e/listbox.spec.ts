// Listbox (#1213): ui-primitives' listbox, driven from a search input (a command palette) or on its own.
import { expect, test } from '@playwright/test'
import { axeViolations, modes, pageIn } from './helpers.ts'

async function open(page: import('@playwright/test').Page) {
  await page.goto('/components/listbox')
  await page.locator('.demo cl-island[c="listbox"][data-cl-ready]').nth(1).waitFor({ state: 'attached' })
  const demo = page.locator('.demo:not(.example)')
  return { demo, search: demo.getByRole('searchbox', { name: 'Search commands' }), commands: demo.getByRole('listbox', { name: 'Commands' }), toppings: demo.getByRole('listbox', { name: 'Toppings' }) }
}

test('from a search field: typing filters (descriptions too), the keys move past disabled options, Enter runs one', async ({ page }) => {
  const { demo, search, commands } = await open(page)
  await search.focus()
  await expect(search).toHaveAttribute('aria-activedescendant', 'demo-cmd-new')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown') // past "Share" (disabled)
  await expect(search).toHaveAttribute('aria-activedescendant', 'demo-cmd-find')
  await expect(commands.getByRole('option', { name: 'Find' })).toHaveAttribute('data-highlighted', '')
  await search.fill('dark') // only in "Toggle theme"'s description
  await expect(commands.getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(demo.locator('.out').first()).toHaveText('Dark theme') // #1197: it did, to the palette
  await expect(demo.locator('.out').first()).toHaveAttribute('data-theme', 'dark')
  await expect(search).toBeFocused()
  await search.fill('zzz')
  await expect(demo.getByRole('status').first()).toHaveText('No command matches')
})

test('on its own: one Tab stop; Space toggles in a multiple list; typeahead; a click on a disabled option does nothing', async ({ page }) => {
  const { demo, toppings } = await open(page)
  await toppings.focus()
  await expect(toppings).toHaveAttribute('aria-activedescendant', 'demo-toppings-cheese')
  await page.keyboard.press('p')
  await expect(toppings).toHaveAttribute('aria-activedescendant', 'demo-toppings-peppers')
  await page.keyboard.press(' ')
  await expect(demo.locator('.out').nth(1)).toHaveText('Pizza with cheese, peppers: $9.75')
  await toppings.getByRole('option', { name: 'Olives' }).click({ force: true }) // aria-disabled: Playwright won't click it unforced
  await expect(demo.locator('.out').nth(1)).toHaveText('Pizza with cheese, peppers: $9.75')
  await toppings.getByRole('option', { name: 'Ham' }).click()
  await expect(demo.locator('.out').nth(1)).toHaveText('Pizza with cheese, peppers, ham: $11.25')
})

for (const mode of modes) {
  test(`/components/listbox passes axe (${mode.label})`, async ({ browser }) => {
    const page = await pageIn(browser, mode)
    await open(page)
    expect(await axeViolations(page)).toEqual([])
  })
}
