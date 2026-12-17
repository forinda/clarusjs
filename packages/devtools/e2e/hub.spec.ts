// With Vite DevTools (@vitejs/devtools) in the app, clarusjs is an entry in its dock: no button of our own, and the
// panel the entry opens still reaches the page (e2e/hub/vite.config.ts, the "hub" project in playwright.config.ts).
import { expect, test } from '@playwright/test'

test('with Vite DevTools, clarusjs is an entry in its dock and opens the panel; our own button is gone', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('cl-island[c="list"][data-cl-ready]')).toBeAttached()
  await expect(page.locator('devframes-dock-embedded')).toBeAttached()
  await expect(page.getByRole('button', { name: 'clarusjs devtools' })).toHaveCount(0)
  // By its label: the collapsed dock keeps its buttons out of the accessibility tree, and they grow on hover (never
  // "stable" for Playwright), so the pointer goes there first and the click is forced.
  const entry = page.locator('devframes-dock-embedded').locator('button[aria-label="clarusjs"]')
  const opened = () => page.frames().some((f) => f.url().includes('/__clarusjs/devtools/'))
  // The dock opens on hover with a transition: a click during it can miss, so hover and click until the panel loads.
  await expect(async () => {
    if (!opened()) {
      await entry.hover({ force: true })
      await page.waitForTimeout(300)
      await entry.click({ force: true })
    }
    expect(opened()).toBe(true)
  }).toPass({ intervals: [500, 1000, 1000] })
  // The dock's iframe sits in its shadow roots: found by its URL.
  const panel = page.frames().find((f) => f.url().includes('/__clarusjs/devtools/'))!
  await expect(panel.getByRole('tab', { name: 'Page' })).toBeVisible()
  // The panel reaches the page through the bridge: the Page tab lists the page's components.
  await expect(panel.getByRole('list', { name: 'Components' }).getByRole('button', { name: /list\.tscl/ })).toContainText('island')
})

test("Alt+Shift+D doesn't open a drawer of our own while the hub runs", async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('devframes-dock-embedded')).toBeAttached()
  await page.keyboard.press('Alt+Shift+D')
  await expect(page.getByRole('complementary', { name: 'clarusjs devtools' })).toHaveCount(0)
})
