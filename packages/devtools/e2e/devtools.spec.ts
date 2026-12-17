// #1651, #1652: the toggle, the picker and the tree, in a real page under vite dev.
import { expect, test, type Page } from '@playwright/test'

const open = async (page: Page) => {
  await page.goto('/')
  await expect(page.locator('cl-island[c="list"][data-cl-ready]')).toBeAttached() // islands attached: live state is there
  await page.getByRole('button', { name: 'clarusjs devtools' }).click()
  return page.getByRole('complementary', { name: 'clarusjs devtools' })
}
const tree = (page: Page) => page.getByRole('list', { name: 'Components' })
const details = (page: Page) => page.getByRole('region', { name: 'Selected component' })

test('#1651: the toggle button opens the drawer, and the shortcut toggles it', async ({ page }) => {
  const drawer = await open(page)
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Alt+Shift+D')
  await expect(drawer).toBeHidden()
  await page.keyboard.press('Alt+Shift+D')
  await expect(drawer).toBeVisible()
})

test('#1652: the tree shows components and islands as nested in the page, with their badges', async ({ page }) => {
  await open(page)
  await expect(tree(page).getByRole('button', { name: /card\.tscl/ })).toContainText('static')
  await expect(tree(page).getByRole('button', { name: /list\.tscl/ })).toContainText('island · load · ready')
  // The list's counter is nested under it: the list's own <li> holds a list with one counter
  const list = tree(page).locator('li').filter({ has: page.getByRole('button', { name: /list\.tscl/ }) })
  await expect(list.getByRole('button', { name: /counter\.tscl/ })).toHaveCount(1)
})

test('#1652: selecting an island shows its file, props, server state and live state; the page highlights it', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'count 2' }).click() // n: 2 → 3
  await tree(page).getByRole('button', { name: /counter\.tscl/ }).first().click()
  await expect(details(page)).toContainText('src/components/counter.tscl')
  await expect(details(page).getByTestId('props')).toHaveText('{"start":2}')
  await expect(details(page).getByTestId('state')).toHaveText('{"n":2}')
  await expect(details(page).getByTestId('live')).toHaveText('{"n":3}')
  const box = (await page.getByRole('button', { name: 'count 3' }).boundingBox())!
  const outline = await page.locator('clarusjs-devtools').evaluate((host) => host.shadowRoot!.querySelector<HTMLElement>('.outline')!.getBoundingClientRect().toJSON() as DOMRect)
  // The island's box: <cl-island> and its root button
  expect(outline.width).toBeGreaterThanOrEqual(box.width - 1)
  expect(outline.x).toBeLessThanOrEqual(box.x + 1)
})

test('#1651: the picker names the hovered component, a click selects it, Escape leaves', async ({ page }) => {
  const drawer = await open(page)
  const pick = drawer.getByRole('button', { name: 'Pick' })
  const label = page.locator('clarusjs-devtools .label')
  await pick.click()
  await expect(pick).toHaveAttribute('aria-pressed', 'true')
  await page.locator('p.slotted').hover() // slot content in a static component: its nearest component
  await expect(label).toHaveText('src/components/card.tscl')
  await page.getByRole('button', { name: 'count 10' }).hover()
  await expect(label).toHaveText('src/components/counter.tscl')
  await page.getByRole('button', { name: 'count 10' }).click()
  await expect(page.getByRole('button', { name: 'count 10' })).toBeVisible() // the click picked, it didn't count
  await expect(details(page).getByTestId('props')).toHaveText('{"start":10}')
  await expect(pick).toHaveAttribute('aria-pressed', 'false')
  await pick.click()
  await page.keyboard.press('Escape')
  await expect(pick).toHaveAttribute('aria-pressed', 'false')
  await expect(label).toBeHidden()
})

test('#1651: Alt-click opens the file in the editor through Vite', async ({ page }) => {
  const asked: string[] = []
  await page.route('**/__open-in-editor?**', (route) => { asked.push(new URL(route.request().url()).searchParams.get('file')!); return route.fulfill({ status: 200 }) })
  const drawer = await open(page)
  await drawer.getByRole('button', { name: 'Pick' }).click()
  await page.locator('h2').click({ modifiers: ['Alt'] })
  await expect.poll(() => asked).toEqual(['src/components/card.tscl'])
})

test('#1651: the button can be dragged, and keeps its place after a reload', async ({ page }) => {
  await page.goto('/')
  const button = page.getByRole('button', { name: 'clarusjs devtools' })
  const before = (await button.boundingBox())!
  await page.mouse.move(before.x + 5, before.y + 5)
  await page.mouse.down()
  await page.mouse.move(205, 155, { steps: 5 })
  await page.mouse.up()
  await expect(page.getByRole('complementary', { name: 'clarusjs devtools' })).toBeHidden() // a drag isn't a click
  const moved = (await button.boundingBox())!
  expect(Math.abs(moved.x - 200)).toBeLessThan(3)
  await page.reload()
  const after = (await page.getByRole('button', { name: 'clarusjs devtools' }).boundingBox())!
  expect([Math.round(after.x), Math.round(after.y)]).toEqual([Math.round(moved.x), Math.round(moved.y)])
})

test('#1651: devtools stay out of the tree, and the app still works', async ({ page }) => {
  await open(page)
  await expect(tree(page).getByRole('button')).toHaveCount(4) // card, counter, list, counter
  await page.getByRole('button', { name: 'count 10' }).click()
  await expect(page.getByRole('button', { name: 'count 11' })).toBeVisible()
})
