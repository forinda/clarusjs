import { expect, test, type Page } from '@playwright/test'
import { axe } from './helpers.ts'

// #1984: the search dialog groups results by page, marks the words found, shows its keys, and before typing the pages
// last opened from it (kept in this browser). Full screen on phones, with Cancel.

async function open(page: Page) {
  await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
  await page.keyboard.press('Control+k')
  const dialog = page.locator('dialog.td-search-dialog')
  await expect(dialog).toBeVisible()
  return { dialog, input: dialog.getByRole('combobox', { name: 'Search the docs' }) }
}

test('#1984: results are grouped under their page, each page once, the words found marked, no section twice', async ({ page }) => {
  await page.goto('/guide/holes')
  const { dialog, input } = await open(page)
  await input.fill('fragment navig')
  const options = dialog.getByRole('option')
  await expect(options.first()).toContainText('Fragment navigation')
  // Each option sits in a group named by its page; a page's results are together, in one group
  const groups = await dialog.getByRole('group').evaluateAll((gs) => gs.map((g) => document.getElementById(g.getAttribute('aria-labelledby')!)!.textContent))
  expect(new Set(groups).size).toBe(groups.length)
  expect(groups[0]).toBe('Fragment navigation')
  // Each address once (the build writes every page twice: <path>/index.html and <path>.html)
  const hrefs = await options.evaluateAll((os) => os.map((o) => o.getAttribute('href')))
  expect(new Set(hrefs).size).toBe(hrefs.length)
  // The words typed are marked in the heading
  await expect(options.first().locator('.td-search-heading mark')).toHaveText(['Fragment', 'navigation'])
  // The option ids follow the order shown: ↓ moves to the next one on screen
  const ids = await options.evaluateAll((os) => os.map((o) => o.id))
  expect(ids).toEqual(ids.map((_, i) => `td_search-result-${i}`))
  await input.press('ArrowDown')
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true')
  expect((await (await axe(page)).include('dialog.td-search-dialog').analyze()).violations).toEqual([])
  // ✕ clears the field and keeps focus in it
  await dialog.getByRole('button', { name: 'Clear the search' }).click()
  await expect(input).toHaveValue('')
  await expect(input).toBeFocused()
})

test('#1984: a page opened from search is a recent search next time; Delete or ✕ removes it', async ({ page }) => {
  await page.goto('/guide/holes')
  let { dialog, input } = await open(page)
  await expect(dialog.getByText('Pages you open from here show up here.')).toBeVisible()
  await input.fill('fragment navig')
  await expect(dialog.getByRole('option').first()).toContainText('Fragment navigation')
  await input.press('Enter')
  await expect(page).toHaveURL(/\/guide\/fragment-navigation/)
  await page.reload()
  ;({ dialog, input } = await open(page))
  // (No fill(''): it sends Delete, which removes the selected recent search)
  await expect(input).toHaveValue('')
  const recent = dialog.getByRole('listbox', { name: 'Recent' }).getByRole('option')
  await expect(recent).toHaveCount(1)
  await expect(recent.first()).toContainText('Fragment navigation')
  // Kept small: the address, page and heading only
  const kept = JSON.parse((await page.evaluate(() => localStorage.getItem('td-search-recent')))!)
  expect(Object.keys(kept[0]).sort()).toEqual(['h', 'p', 't', 'u'])
  expect(kept[0].t).toBe('')
  await input.press('Delete')
  await expect(recent).toHaveCount(0)
  await expect(dialog.getByText('Pages you open from here show up here.')).toBeVisible()
  // Another, removed with the pointer: its ✕ removes it without opening it
  await input.fill('island')
  await dialog.getByRole('option').first().click()
  ;({ dialog, input } = await open(page))
  // The search is kept across a page change (the island persists): its last query is still there; ✕ clears it
  await expect(input).toHaveValue('island')
  await dialog.getByRole('button', { name: 'Clear the search' }).click()
  await expect(recent).toHaveCount(1)
  const before = page.url()
  await recent.first().hover()
  await recent.first().locator('[data-forget]').click()
  await expect(recent).toHaveCount(0)
  expect(page.url()).toBe(before)
  await expect(dialog).toBeVisible()
})

test('#1987 review: recent searches can be removed without a keyboard: a named button outside the list clears them', async ({ page }) => {
  await page.goto('/guide/holes')
  let { dialog, input } = await open(page)
  await expect(dialog.getByRole('button', { name: 'Clear recent searches' })).toHaveCount(0) // none yet
  await input.fill('fragment navig')
  // the results come a moment later: Enter before them opens nothing (CI #2942)
  await expect(dialog.getByRole('option').first()).toContainText('Fragment navigation')
  await input.press('Enter')
  await expect(page).toHaveURL(/\/guide\/fragment-navigation/)
  await page.reload()
  ;({ dialog, input } = await open(page))
  const recent = dialog.getByRole('listbox', { name: 'Recent' }).getByRole('option')
  await expect(recent).toHaveCount(1)
  const clear = dialog.getByRole('button', { name: 'Clear recent searches' })
  expect(await clear.evaluate((b) => !!b.closest('[role="listbox"]'))).toBe(false)
  await clear.click()
  await expect(recent).toHaveCount(0)
  await expect(dialog.getByText('Pages you open from here show up here.')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('td-search-recent'))).toBe('[]')
  await expect(input).toBeFocused()
})

test('#1984: no results says so with a hint; the footer shows the keys', async ({ page }) => {
  await page.goto('/guide/holes')
  const { dialog, input } = await open(page)
  await expect(dialog.locator('.td-search-foot')).toContainText('to select')
  await input.fill('zzqqxx')
  await expect(dialog.getByRole('status')).toHaveText('No results for "zzqqxx"')
  await expect(dialog.getByText('Try fewer words, or other ones.')).toBeVisible()
})

test('#1984: on a phone the dialog fills the screen, Cancel closes it, no key hints', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/guide/holes')
  await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
  await page.locator('.td-site-header .td-search-button').click()
  const dialog = page.locator('dialog.td-search-dialog')
  await expect(dialog).toBeVisible()
  // Once its opening animation ends
  await expect.poll(async () => { const b = (await dialog.boundingBox())!; return [b.x, b.y, b.width, b.height].map(Math.round) }).toEqual([0, 0, 390, 800])
  await expect(dialog.locator('.td-search-foot')).toBeHidden()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
})
