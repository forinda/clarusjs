// #1544: an async beforeNavigate (the Ask before leaving demo). A link waits in the guarding phase, without fetching
// the next page, until the hook answers: nothing goes on, false stays, a URL goes there instead.
import { expect, test, type Page } from '@playwright/test'

async function ask(page: Page) {
  const fragments: string[] = []
  page.on('request', (r) => r.url().endsWith('index.frag.html') && fragments.push(new URL(r.url()).pathname))
  await page.goto('/demos/before-navigate')
  await expect(page.locator('cl-island[c="ask-before-leaving"]')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => { (window as { __same?: boolean }).__same = true })
  await page.locator('main a[href="/guide/holes"]').click()
  await expect(page.getByRole('alert')).toContainText('Leave for /guide/holes?')
  await expect(page.locator('html')).toHaveAttribute('data-cl-navigating', 'guarding')
  await page.waitForTimeout(200)
  expect(fragments).toEqual([]) // waits before it fetches
  await expect(page).toHaveURL(/\/demos\/before-navigate$/)
  return fragments
}

test('#1544: an async beforeNavigate that answers nothing lets the navigation go on', async ({ page }) => {
  const fragments = await ask(page)
  await page.getByRole('button', { name: 'Go on' }).click()
  await expect(page.locator('h1')).toHaveText('Holes')
  await expect(page).toHaveURL(/\/guide\/holes$/)
  expect(fragments).toEqual(['/guide/holes/index.frag.html'])
  expect(await page.evaluate(() => (window as { __same?: boolean }).__same)).toBe(true) // swapped in, not loaded
  await expect(page.locator('html')).not.toHaveAttribute('data-cl-navigating')
})

test('#1544: an async beforeNavigate answering false cancels: page and URL stay', async ({ page }) => {
  const fragments = await ask(page)
  await page.getByRole('button', { name: 'Stay' }).click()
  await expect(page.locator('html')).not.toHaveAttribute('data-cl-navigating')
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/\/demos\/before-navigate$/)
  await expect(page.locator('h1')).toHaveText('Ask before leaving')
  expect(fragments).toEqual([])
})

test('#1544: an async beforeNavigate answering a URL goes there instead, as a new history entry', async ({ page }) => {
  const fragments = await ask(page)
  await page.getByRole('button', { name: 'Read the State guide instead' }).click()
  await expect(page).toHaveURL(/\/guide\/state$/)
  await expect(page.locator('h1')).toContainText('State')
  expect(fragments).toEqual(['/guide/state/index.frag.html'])
  expect(await page.evaluate(() => (window as { __same?: boolean }).__same)).toBe(true)
  await page.goBack() // the page it left is still in history
  await expect(page).toHaveURL(/\/demos\/before-navigate$/)
})
