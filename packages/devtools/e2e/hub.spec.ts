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

// A dock button: hovered first and clicked with force (see above). Pick is a toggle, so a click is only repeated when
// `done` still fails after a while (the dock opening on hover can swallow one).
async function dock(page: import('@playwright/test').Page, label: string, done: () => Promise<boolean> | boolean) {
  const button = page.locator('devframes-dock-embedded').locator(`button[aria-label="${label}"]`)
  for (let i = 0; i < 4; i++) {
    await button.hover({ force: true })
    await page.waitForTimeout(300)
    await button.click({ force: true })
    try { return void await expect.poll(done, { timeout: 2000 }).toBe(true) } catch {}
  }
  throw new Error(`the dock's ${label} didn't take`)
}

test("the dock's Pick turns the page's picker on; a pick opens the panel on that component, even on another tab", async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('cl-island[c="counter"][data-cl-ready]').first()).toBeAttached()
  const label = page.locator('clarusjs-devtools .label')
  const count = page.getByRole('button', { name: 'count 10' })
  const picking = async () => { await count.hover(); return label.isVisible() }
  // Before the panel has ever loaded
  await dock(page, 'Pick a component', picking)
  await expect(label).toHaveText('src/components/counter.tscl')
  await count.click()
  await expect(count).toBeVisible() // the click picked, it didn't count
  await expect(label).toBeHidden()
  const panelFrame = () => page.frames().find((f) => f.url().includes('/__clarusjs/devtools/'))
  await expect.poll(() => !!panelFrame()).toBe(true)
  const panel = panelFrame()!
  await expect(panel.getByRole('tab', { name: 'Page' })).toHaveAttribute('aria-selected', 'true')
  await expect(panel.getByRole('region', { name: 'Selected component' }).getByTestId('props')).toHaveText('{"start":10}')
  // The dock's panel is wide: the selected component sits beside the list, not under it
  const list = await panel.getByRole('list', { name: 'Components' }).boundingBox()
  const card = await panel.getByRole('region', { name: 'Selected component' }).boundingBox()
  expect(card!.x).toBeGreaterThanOrEqual(list!.x + list!.width)
  // From another tab: the pick brings the Page tab back
  await panel.getByRole('tab', { name: 'Routes' }).click()
  await dock(page, 'Pick a component', picking)
  await count.click()
  await expect(panel.getByRole('tab', { name: 'Page' })).toHaveAttribute('aria-selected', 'true')
  // Picking hides the open panel; Escape stops the picker and releases the dock's button, which brings the panel back
  await dock(page, 'Pick a component', picking)
  await expect(panel.getByRole('tab', { name: 'Page' })).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(label).toBeHidden()
  await expect(panel.getByRole('tab', { name: 'Page' })).toBeVisible()
})
