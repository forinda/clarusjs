// #1651–#1654: the toggle, the picker and the panel's tabs, in a real page under vite dev. The panel is a same-origin
// iframe (built into dist/panel before the server starts: playwright.config.ts).
import { expect, test, type Page } from '@playwright/test'

const panelOf = (page: Page) => page.frameLocator('iframe[title="clarusjs devtools panel"]')
const open = async (page: Page, path = '/') => {
  await page.goto(path)
  if (path === '/') await expect(page.locator('cl-island[c="list"][data-cl-ready]')).toBeAttached() // islands attached: live state is there
  await page.getByRole('button', { name: 'clarusjs devtools' }).click()
  const panel = panelOf(page)
  await expect(panel.getByRole('tab', { name: 'Page' })).toBeVisible()
  // The tabs answer clicks once their island has attached: a click before that is lost (a CI run under load).
  await expect(panel.locator('cl-island[c="tabs"][data-cl-ready]').first()).toBeAttached()
  return panel
}
const tree = (page: Page) => panelOf(page).getByRole('list', { name: 'Components' })
const details = (page: Page) => panelOf(page).getByRole('region', { name: 'Selected component' })

test('#1651: the toggle button opens the panel, and the shortcut toggles it', async ({ page }) => {
  await open(page)
  const drawer = page.getByRole('complementary', { name: 'clarusjs devtools' })
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Alt+Shift+D')
  await expect(drawer).toBeHidden()
  await page.keyboard.press('Alt+Shift+D')
  await expect(drawer).toBeVisible()
})

test('#1652: the Page tab shows components and islands as nested in the page, with their badges', async ({ page }) => {
  await open(page)
  await expect(tree(page).getByRole('button', { name: /card\.tscl/ })).toContainText('static')
  await expect(tree(page).getByRole('button', { name: /list\.tscl/ })).toContainText('island · load · ready')
  // page order and depth: card, its counter, list, its counter
  await expect(tree(page).locator('li')).toHaveCount(4)
  expect(await tree(page).locator('li').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-depth')} ${e.textContent!.trim().split(' ')[0]}`))).toEqual(['0 card.tscl', '1 counter.tscl', '0 list.tscl', '1 counter.tscl'])
})

test('#1652, #1654: selecting an island shows why it is one, its props, server and live state; the page highlights it', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'count 2' }).click() // n: 2 → 3
  await tree(page).getByRole('button', { name: /counter\.tscl/ }).first().click()
  await expect(details(page)).toContainText('src/components/counter.tscl')
  await expect(details(page).getByTestId('why')).toHaveText(/^because of .+ at src\/components\/counter\.tscl:\d+:\d+$/)
  // its kind, attach mode and status as chips, each named (devtools uplift)
  await expect(details(page).getByRole('list', { name: 'About this component' }).getByRole('listitem')).toHaveText(['island', 'attach: load', 'ready'])
  await expect(details(page).getByTestId('props')).toHaveText('{"start":2}')
  await expect(details(page).getByTestId('state')).toHaveText('{"n":2}')
  await expect(details(page).getByTestId('live')).toHaveText('{"n":3}')
  const box = (await page.getByRole('button', { name: 'count 3' }).boundingBox())!
  const outline = await page.locator('clarusjs-devtools').evaluate((host) => host.shadowRoot!.querySelector<HTMLElement>('.outline')!.getBoundingClientRect().toJSON() as DOMRect)
  expect(outline.width).toBeGreaterThanOrEqual(box.width - 1)
  expect(outline.x).toBeLessThanOrEqual(box.x + 1)
})

test('#1651: the picker names the hovered component, a click selects it in the panel, Escape leaves', async ({ page }) => {
  const panel = await open(page)
  const pick = panel.getByRole('switch', { name: 'Pick an element' })
  const label = page.locator('clarusjs-devtools .label')
  await pick.click()
  await expect(pick).toBeChecked()
  await page.locator('p.slotted').hover() // slot content in a static component: its nearest component
  await expect(label).toHaveText('src/components/card.tscl')
  await page.getByRole('button', { name: 'count 10' }).hover()
  await expect(label).toHaveText('src/components/counter.tscl')
  await page.getByRole('button', { name: 'count 10' }).click()
  await expect(page.getByRole('button', { name: 'count 10' })).toBeVisible() // the click picked, it didn't count
  await expect(details(page).getByTestId('props')).toHaveText('{"start":10}')
  await expect(pick).not.toBeChecked()
  await pick.click()
  await expect(pick).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(pick).not.toBeChecked()
  await expect(label).toBeHidden()
})

test('#1651: Alt-click opens the file in the editor through Vite', async ({ page }) => {
  const asked: string[] = []
  await page.route('**/__open-in-editor?**', (route) => { asked.push(new URL(route.request().url()).searchParams.get('file')!); return route.fulfill({ status: 200 }) })
  const panel = await open(page)
  await panel.getByRole('switch', { name: 'Pick an element' }).click()
  // the picker is on once it names what is hovered
  await page.locator('h2').hover()
  await expect(page.locator('clarusjs-devtools .label')).toHaveText('src/components/card.tscl')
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

test('#1653: the Routes tab lists routes, shows where each part runs, and navigates with suggested params', async ({ page }) => {
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Routes' }).click()
  const list = panel.getByRole('list', { name: 'Routes' })
  await expect(list.getByRole('button', { name: /^\/items\/\[id\]/ })).toContainText('page · static · loader')
  await expect(list.getByRole('button', { name: /^\/api\/ping/ })).toContainText('endpoint · GET')
  await list.getByRole('button', { name: /^\/items\/\[id\]/ }).click()
  const route = panel.getByRole('region', { name: 'Selected route' })
  await expect(route).toContainText('src/pages/items/[id].tscl')
  await expect(route.getByTestId('runs')).toContainText('load() runs once, at build time')
  // A searchable combobox of the paths entries() gives: type to filter, pick one
  const path = route.getByRole('combobox', { name: 'Path' })
  await expect(path).toHaveValue('/items/1')
  await path.click()
  await expect(route.getByRole('option')).not.toHaveCount(0) // entries() loaded before filtering
  await path.fill('2')
  await expect(route.getByRole('option')).toHaveCount(1)
  await route.getByRole('option', { name: '/items/2' }).click()
  await expect(path).toHaveValue('/items/2')
  await route.getByRole('button', { name: 'Go' }).click()
  await expect(page).toHaveURL(/\/items\/2$/)
  await expect(page.getByRole('heading', { name: 'Item 2' })).toBeVisible()
})

test('a wide panel shows a list and the selected item side by side, each scrolling on its own; a narrow one, one then the other', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const panel = await open(page)
  const win = page.getByRole('complementary', { name: 'clarusjs devtools' })
  for (const [tabName, listName, regionName, rowName] of [['Routes', 'Routes', 'Selected route', /^\/items\/\[id\]/], ['Page', 'Components', 'Selected component', /counter\.tscl/]] as const) {
    await panel.getByRole('tab', { name: tabName }).click()
    const list = panel.getByRole('list', { name: listName })
    await list.getByRole('button', { name: rowName }).first().click()
    const region = panel.getByRole('region', { name: regionName })
    // wide (the default window, 760 px): side by side, both in view, at the same height
    await expect.poll(async () => { const l = (await list.boundingBox())!, r = (await region.boundingBox())!; return r.x >= l.x + l.width - 1 && r.y <= l.y + 10 }).toBe(true)
    await expect(region).toBeInViewport()
    await expect(region.getByRole('button', { name: `Back to ${listName.toLowerCase()}` })).toBeHidden()
  }
  // narrow: the list, then the selected item in its place, with a way back to the same row
  await win.evaluate((el) => { el.style.width = '400px' })
  await panel.getByRole('tab', { name: 'Routes' }).click()
  const list = panel.getByRole('list', { name: 'Routes' })
  const region = panel.getByRole('region', { name: 'Selected route' })
  await expect(region).toBeVisible() // still selected
  await expect(list).toBeHidden()
  const back = region.getByRole('button', { name: 'Back to routes' })
  await back.click()
  await expect(list).toBeVisible()
  await expect(region).toBeHidden()
  await expect(list.getByRole('button', { name: /^\/items\/\[id\]/ })).toBeFocused()
  await list.getByRole('button', { name: /^\/api\/ping/ }).click()
  await expect(region).toBeVisible()
  await expect(region.getByRole('heading', { level: 2 })).toBeFocused() // moved there, not left below the list
})

test('a list is one Tab stop: arrow keys, Home and End move between its rows (Routes, Requests, Page)', async ({ page }) => {
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Routes' }).click()
  const rows = panel.getByRole('list', { name: 'Routes' }).getByRole('button')
  await rows.first().focus()
  await page.keyboard.press('ArrowDown')
  await expect(rows.nth(1)).toBeFocused()
  await page.keyboard.press('End')
  await expect(rows.last()).toBeFocused()
  await page.keyboard.press('Home')
  await expect(rows.first()).toBeFocused()
  expect(await rows.evaluateAll((els) => els.filter((e) => e.getAttribute('tabindex') !== '-1').length)).toBe(1)
  await panel.getByRole('tab', { name: 'Page' }).click()
  const parts = panel.getByRole('list', { name: 'Components' }).getByRole('button')
  await parts.first().focus()
  await page.keyboard.press('ArrowDown')
  await expect(parts.nth(1)).toBeFocused()
})

test('a reload keeps the tab shown and the route selected (for this browser tab)', async ({ page }) => {
  let panel = await open(page)
  await panel.getByRole('tab', { name: 'Routes' }).click()
  await panel.getByRole('list', { name: 'Routes' }).getByRole('button', { name: /^\/admin/ }).click()
  await expect(panel.getByRole('region', { name: 'Selected route' })).toContainText('/admin')
  await page.reload()
  await page.getByRole('button', { name: 'clarusjs devtools' }).click()
  panel = panelOf(page)
  await expect(panel.locator('cl-island[c="tabs"][data-cl-ready]').first()).toBeAttached()
  await expect(panel.getByRole('tab', { name: 'Routes' })).toHaveAttribute('aria-selected', 'true')
  await expect(panel.getByRole('region', { name: 'Selected route' })).toContainText('/admin')
})

test('the Routes tab filters to pages or endpoints, with a count each, and the search applies within the filter', async ({ page }) => {
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Routes' }).click()
  const list = panel.getByRole('list', { name: 'Routes' })
  const rows = list.getByRole('listitem')
  const show = panel.getByRole('group', { name: 'Show' })
  await expect(list.getByRole('button', { name: /^\/api\/ping/ })).toBeVisible()
  const total = await rows.count()
  await expect(show.getByRole('radio', { name: `All (${total})` })).toBeChecked()
  await show.getByRole('radio', { name: /^Endpoints \(\d+\)$/ }).check()
  await expect(rows).not.toHaveCount(0)
  for (const text of await rows.allTextContents()) expect(text).toContain('endpoint')
  await show.getByRole('radio', { name: /^Pages \(\d+\)$/ }).check()
  for (const text of await rows.allTextContents()) expect(text).not.toContain('endpoint')
  await expect(list.getByRole('button', { name: /^\/items\/\[id\]/ })).toBeVisible()
  // the search narrows within the filter: an endpoint's name finds nothing among the pages
  await panel.getByRole('searchbox', { name: 'Search routes' }).fill('ping')
  await expect(panel.getByText('No page matches "ping"')).toBeVisible()
  await show.getByRole('radio', { name: /^Endpoints/ }).check()
  await expect(rows).toHaveCount(1)
})

test('#1653: the Diagnostics tab runs clarusjs check, and a finding opens its file at its line', async ({ page }) => {
  const asked: string[] = []
  await page.route('**/__open-in-editor?**', (route) => { asked.push(new URL(route.request().url()).searchParams.get('file')!); return route.fulfill({ status: 200 }) })
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Diagnostics' }).click()
  await panel.getByRole('button', { name: 'Run check' }).click()
  const findings = panel.getByRole('list', { name: 'Diagnostics' })
  // The fixture names components with one word: check's multi-word-name warning
  const first = findings.getByRole('button', { name: /src\/pages\/index\.tscl:1:1/ }).first()
  await expect(first).toContainText('multi-word-name', { timeout: 30_000 })
  await first.click()
  await expect.poll(() => asked).toEqual(['src/pages/index.tscl:1:1'])
})

test('#1651: devtools stay out of the tree, and the app still works', async ({ page }) => {
  await open(page)
  await expect(tree(page).getByRole('button')).toHaveCount(4) // card, counter, list, counter
  await page.getByRole('button', { name: 'count 10' }).click()
  await expect(page.getByRole('button', { name: 'count 11' })).toBeVisible()
})

test('#1653: while the panel is open, the button sits beside it, not under it', async ({ page }) => {
  await open(page)
  const b = (await page.getByRole('button', { name: 'clarusjs devtools' }).boundingBox())!
  const w = (await page.getByRole('complementary', { name: 'clarusjs devtools' }).boundingBox())!
  // #1722: the window opens above the button
  expect(b.x < w.x + w.width && w.x < b.x + b.width && b.y < w.y + w.height && w.y < b.y + b.height).toBe(false)
})

test('#1653: the Components and Routes lists can be searched', async ({ page }) => {
  const panel = await open(page)
  const search = panel.getByRole('searchbox', { name: 'Search components' })
  await search.fill('list')
  await expect(tree(page).getByRole('button')).toHaveText([/^list\.tscl/])
  await search.fill('counter')
  await expect(tree(page).getByRole('button')).toHaveCount(4) // each counter with the component it sits in
  await search.fill('nothing like this')
  await expect(panel.getByText('No component matches "nothing like this"')).toBeVisible()
  await search.fill('')
  await expect(tree(page).getByRole('button')).toHaveCount(4)

  await panel.getByRole('tab', { name: 'Routes' }).click()
  const routes = panel.getByRole('list', { name: 'Routes' })
  await expect(routes.getByRole('button')).toHaveCount(8) // /, /admin, /items/[id], /api/items GET and POST (#1726), /api/ping, /api/sample, /api/upload
  await panel.getByRole('searchbox', { name: 'Search routes' }).fill('ping')
  await expect(routes.getByRole('button')).toHaveText([/^\/api\/ping/])
})

const runner = async (page: Page, pattern: RegExp) => {
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Routes' }).click()
  // After a reload the route selected before is back: in a narrow panel it is shown in the list's place
  const list = panel.getByRole('list', { name: 'Routes' }), back = panel.getByRole('button', { name: 'Back to routes' })
  await expect(list.or(back).first()).toBeVisible()
  if (await back.isVisible()) await back.click()
  await list.getByRole('button', { name: pattern }).click()
  return panel.getByRole('region', { name: 'Run a request' })
}

test('#1656: the endpoint runner sends a typed request: a bad body shows the 400\'s issues, a good one the answer', async ({ page }) => {
  const run = await runner(page, /^\/api\/items endpoint · POST/)
  await expect(run.getByRole('combobox', { name: 'Method' })).toHaveCount(0) // the row is the method (#1726)
  // prefilled from the body schema: qty's default, and a coerced date as the ISO string it's sent as
  const body = run.getByRole('textbox', { name: 'Body (JSON)' })
  const prefilled = JSON.parse(await body.inputValue())
  expect(prefilled).toMatchObject({ name: '', qty: 2 })
  expect(prefilled.due).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
  await run.getByRole('button', { name: 'Run' }).click()
  const answer = run.getByRole('region', { name: 'Response' })
  await expect(answer.getByTestId('status')).toHaveText('400')
  await expect(answer.getByRole('list', { name: 'Issues' })).toContainText('body.name')
  await body.fill('{ "name": "pen", "qty": 2 }')
  await run.getByRole('button', { name: 'Run' }).click()
  await expect(answer.getByTestId('status')).toHaveText('201')
  await expect(answer.getByTestId('body')).toHaveText('{\n  "created": "pen",\n  "qty": 2\n}')
  await expect(answer.getByTestId('answered-by')).toHaveText('endpoint src/pages/api/items.ts')
})

test('#1656: a sent request is kept per endpoint; it shows as fetch() and curl, each copied from its tab', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  let run = await runner(page, /^\/api\/items endpoint · POST/)
  await run.getByRole('textbox', { name: 'Body (JSON)' }).fill('{ "name": "kept", "qty": 5 }')
  await run.getByRole('button', { name: 'Run' }).click()
  await expect(run.getByRole('region', { name: 'Response' }).getByTestId('status')).toHaveText('201')
  const fetchCode = 'await fetch("/api/items", {\n  method: "POST",\n  headers: {"content-type":"application/json"},\n  body: JSON.stringify({ "name": "kept", "qty": 5 }),\n})' // #1723: a JSON body as the object it is
  await expect(run.getByTestId('code-fetch')).toHaveText(fetchCode)
  await run.getByRole('button', { name: 'Copy fetch' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(fetchCode)
  await run.getByRole('tab', { name: 'curl' }).click()
  const origin = new URL(page.url()).origin
  const curl = `curl -X POST '${origin}/api/items' \\\n  -H 'content-type: application/json' \\\n  --data-raw '{ "name": "kept", "qty": 5 }'`
  await expect(run.getByTestId('code-curl')).toHaveText(curl)
  await run.getByRole('button', { name: 'Copy curl' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(curl)
  await page.reload()
  run = await runner(page, /^\/api\/items endpoint · POST/)
  await expect(run.getByRole('textbox', { name: 'Body (JSON)' })).toHaveValue('{ "name": "kept", "qty": 5 }')
})

test('#1857 review: Back in a narrow panel, its row filtered out meanwhile, puts focus on the search field', async ({ page }) => {
  await page.goto('/admin')
  const panel = await open(page)
  await page.getByRole('complementary', { name: 'clarusjs devtools' }).evaluate((el) => { el.style.width = '400px' })
  await panel.getByRole('tab', { name: 'Requests' }).click()
  await panel.getByRole('list', { name: 'Requests' }).getByRole('button', { name: /GET \/admin/ }).first().click()
  const search = panel.getByRole('searchbox', { name: 'Search requests' })
  await search.fill('nothing-matches-this')
  await panel.getByRole('button', { name: 'Back to requests' }).click()
  await expect(search).toBeFocused()
})

test('#1656: the Requests tab lists the last requests and who answered each: a guard\'s redirect names the guard', async ({ page }) => {
  await page.goto('/admin') // signed out: the guard redirects to /
  await expect(page).toHaveURL(/\/$/)
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Requests' }).click()
  const list = panel.getByRole('list', { name: 'Requests' })
  const admin = list.getByRole('button', { name: /GET \/admin/ }).first()
  await expect(admin).toContainText('303')
  await expect(admin).toContainText('guard src/pages/admin/+guard.ts')
  // live: a request made now shows up (tagged: other tests' requests reach the same dev server)
  // (by the query's name: its values aren't sent to the panel, #1996)
  const tag = `probe${Math.random().toString(36).slice(2)}`
  await page.evaluate((q) => fetch(`/api/ping?${q}=1`), tag)
  const ping = list.getByRole('button', { name: `GET /api/ping?${tag}=…` })
  await expect(ping).toContainText('endpoint src/pages/api/ping.ts')
  await admin.click()
  const steps = panel.getByRole('region', { name: 'Selected request' }).getByRole('list', { name: 'Steps' })
  await expect(steps).toContainText('guard')
  await expect(steps).toContainText('src/pages/admin/+guard.ts')
})

test('#1659 review: the bridge carries the app base, so the panel can put it before its base-free paths', async ({ page }) => {
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => (window as unknown as { __clarusjsDevtools?: { base: string } }).__clarusjsDevtools?.base)).toBe('/')
})

test('the runner sends a form body to a handler with files: a file picker per field, the code as FormData, a file over the limit is 413', async ({ page }) => {
  const run = await runner(page, /^\/api\/upload endpoint · POST/)
  await expect(run.getByRole('radio', { name: 'Form' })).toBeChecked() // the handler takes files
  await run.getByRole('textbox', { name: 'title' }).fill('Notes')
  await run.getByLabel('doc').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello world') })
  await expect(run.getByTestId('code-fetch')).toContainText('const form = new FormData()')
  await expect(run.getByTestId('code-fetch')).toContainText('form.append("doc", file) // "notes.txt"')
  await run.getByRole('tab', { name: 'curl' }).click()
  await expect(run.getByTestId('code-curl')).toContainText(`-F 'doc=@"notes.txt"'`)
  await run.getByRole('button', { name: 'Run' }).click()
  const answer = run.getByRole('region', { name: 'Response' })
  await expect(answer.getByTestId('status')).toHaveText('200')
  await expect(answer.getByTestId('body')).toContainText('"filename": "notes.txt"')
  await expect(answer.getByTestId('body')).toContainText('"size": 11')
  await run.getByLabel('doc').setInputFiles({ name: 'big.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(8192) })
  await run.getByRole('button', { name: 'Run' }).click()
  await expect(answer.getByTestId('status')).toHaveText('413')
})

test('review (#1824): an optional field can be left out, and files picked before switching to JSON aren\'t sent after', async ({ page }) => {
  const run = await runner(page, /^\/api\/upload endpoint · POST/)
  const answer = run.getByRole('region', { name: 'Response' })
  await run.getByRole('textbox', { name: 'title' }).fill('Notes')
  // note: optional, min(1): empty it fails, left out it passes, so it starts off; ticked and empty, it's refused
  await expect(run.getByRole('checkbox', { name: 'Send note' })).not.toBeChecked()
  await expect(run.getByRole('textbox', { name: 'note' })).toBeDisabled()
  await run.getByRole('checkbox', { name: 'Send note' }).check()
  await expect(run.getByTestId('code-fetch')).toContainText('form.append("note", "")')
  await run.getByRole('checkbox', { name: 'Send note' }).uncheck()
  await expect(run.getByTestId('code-fetch')).not.toContainText('"note"')
  await run.getByLabel('doc').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await run.getByRole('button', { name: 'Run' }).click()
  await expect(answer.getByTestId('status')).toHaveText('200')
  await expect(answer.getByTestId('body')).toContainText('"note": null')
  // to JSON and back: the picker is empty again, and so is what Run sends
  await run.getByRole('radio', { name: 'JSON' }).check()
  await run.getByRole('radio', { name: 'Form' }).check()
  await expect(run.getByTestId('code-fetch')).not.toContainText('notes.txt')
  await run.getByRole('button', { name: 'Run' }).click()
  await expect(answer.getByTestId('status')).toHaveText('400')
  // kept with the request: still off after a reload
  await page.reload()
  const again = await runner(page, /^\/api\/upload endpoint · POST/)
  await expect(again.getByRole('checkbox', { name: 'Send note' })).not.toBeChecked()
})

test('the runner sends any endpoint a form body on request, and can add a field', async ({ page }) => {
  const run = await runner(page, /^\/api\/items endpoint · POST/)
  await expect(run.getByRole('radio', { name: 'JSON' })).toBeChecked()
  await run.getByRole('radio', { name: 'Form' }).check()
  await expect(run.getByRole('textbox', { name: 'name' })).toBeVisible() // the body schema's fields, as text
  await run.getByRole('button', { name: 'Add a text field' }).click()
  await run.getByRole('textbox', { name: 'Field name' }).last().fill('note')
  await expect(run.getByTestId('code-fetch')).toContainText('form.append("note", "")')
})

test('the runner previews an answer by its type: a JSON tree to fold, HTML with its scripts off, an image, a file to download', async ({ page }) => {
  const run = await runner(page, /^\/api\/sample endpoint · GET/)
  const answer = run.getByRole('region', { name: 'Response' })
  const ask = async (as: string) => {
    await run.getByRole('textbox', { name: 'Query (JSON)' }).fill(JSON.stringify(as ? { as } : {}))
    await run.getByRole('button', { name: 'Run' }).click()
    await expect(answer.getByTestId('status')).toHaveText('200')
  }
  await ask('')
  await answer.getByRole('radio', { name: 'Preview' }).check()
  const tree = answer.getByRole('list', { name: 'JSON' })
  await expect(tree).toContainText('"Ada"')
  await tree.getByRole('button', { name: 'Fold user' }).click()
  await expect(tree).not.toContainText('"Ada"')
  await expect(tree).toContainText('{2}')

  await ask('html')
  const frame = answer.locator('iframe[title="HTML preview"]')
  await expect(frame).toHaveAttribute('sandbox', '')
  await expect(answer.frameLocator('iframe[title="HTML preview"]').getByRole('heading', { name: 'Hi from HTML' })).toBeVisible()
  expect(await page.title()).not.toBe('ran') // its script never ran
  await answer.getByRole('radio', { name: 'Raw' }).check()
  await expect(answer.getByTestId('body')).toContainText('<h1>Hi from HTML</h1>')

  await ask('png')
  await answer.getByRole('radio', { name: 'Preview' }).check()
  await expect(answer.getByRole('img', { name: 'The answer, an image (image/png, 70 B)' })).toBeVisible()

  await ask('bin')
  await expect(answer).toContainText('application/octet-stream, 1.5 KB')
  const download = page.waitForEvent('download')
  await answer.getByRole('button', { name: 'Download' }).click()
  expect((await download).suggestedFilename()).toBe('data.bin')
})

test('the runner\'s shared headers go with every endpoint\'s request (its own headers win), are named under the copy, and are kept', async ({ page }) => {
  let run = await runner(page, /^\/api\/items endpoint · POST/)
  await run.locator('summary', { hasText: 'Shared headers' }).click()
  await run.getByRole('textbox', { name: 'Shared headers (JSON)' }).fill('{ "authorization": "Bearer dev", "x-team": "core" }')
  await run.getByRole('textbox', { name: 'Headers (JSON)', exact: true }).fill('{ "x-team": "mine" }')
  await expect(run.getByTestId('code-fetch')).toContainText('"authorization":"Bearer dev","x-team":"mine"')
  // A copy carries the shared headers too (a token, say): the snippet says so before it's pasted anywhere (review)
  await expect(run.getByTestId('shared-in-copy').first()).toHaveText('Includes the shared header authorization.')
  await page.reload()
  run = await runner(page, /^\/api\/ping/)
  await expect(run.getByTestId('code-fetch')).toContainText('"authorization":"Bearer dev","x-team":"core"')
})

test('the panel: an icon rail of tabs (↑ ↓ move between them), and the header names the tab shown', async ({ page }) => {
  const panel = await open(page)
  const rail = panel.getByRole('tablist', { name: 'clarusjs devtools' })
  await expect(rail).toHaveAttribute('aria-orientation', 'vertical')
  const title = panel.getByRole('heading', { level: 1 })
  await expect(title).toHaveText('Page', { useInnerText: true }) // the other tabs' names are there, hidden
  await panel.getByRole('tab', { name: 'Page' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(panel.getByRole('tab', { name: 'Routes' })).toHaveAttribute('aria-selected', 'true')
  await expect(title).toHaveText('Routes', { useInnerText: true })
  // In the floating window, one bar: the window's title bar names the tab, the panel's header is for screen readers
  const bar = page.getByRole('complementary', { name: 'clarusjs devtools' }).getByTestId('title-bar')
  await expect(bar).toContainText('Routes')
  expect((await panel.locator('header.dt-header').boundingBox())!.height).toBeLessThanOrEqual(1)
  // Each icon's name shows as a tooltip on hover
  await panel.getByRole('tab', { name: 'Requests' }).hover()
  await expect(panel.getByRole('tab', { name: 'Requests' }).getByText('Requests')).toBeVisible()
})

test('the rail shows the error count from the last check on the Diagnostics tab', async ({ page }) => {
  const panel = await open(page)
  const tab = panel.getByRole('tab', { name: /^Diagnostics/ })
  await expect(tab).toHaveAccessibleName('Diagnostics')
  await tab.click()
  await panel.getByRole('button', { name: 'Run check' }).click()
  await expect(tab).toHaveAccessibleName('Diagnostics (1 error)', { timeout: 30_000 })
  await expect(tab.getByText('1', { exact: true })).toBeVisible()
})

test('the Head and SEO tab checks the page head and previews its search result and social card', async ({ page }) => {
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Head and SEO' }).click()
  const tags = panel.getByRole('region', { name: 'Head tags' })
  await expect(tags.getByRole('row', { name: /Title devtools fixture/ })).toBeVisible()
  await expect(tags.getByRole('row', { name: /Description Missing/ })).toBeVisible()
  await expect(tags.getByRole('row', { name: /lang en/ })).toBeVisible()
  await expect(tags.getByText('3 missing')).toBeVisible() // description, canonical, og:image
  const search = panel.getByRole('region', { name: 'Search result preview' })
  await expect(search).toContainText('devtools fixture')
  await expect(search).toContainText('No description')
  await expect(panel.getByRole('region', { name: 'Social card preview' })).toContainText('No og:image')
})

test('the Head tab follows head-only changes, and loads an og:image from another origin only when asked (review)', async ({ page }) => {
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Head and SEO' }).click()
  const tags = panel.getByRole('region', { name: 'Head tags' })
  const card = panel.getByRole('region', { name: 'Social card preview' })
  let requested = 0
  await page.route('https://cdn.example.com/**', (route) => { requested++; return route.fulfill({ status: 404 }) })
  await page.evaluate(() => {
    document.title = 'Updated title'
    document.head.append(Object.assign(document.createElement('meta'), { content: 'https://cdn.example.com/og.png' }))
    document.head.lastElementChild!.setAttribute('property', 'og:image')
  })
  await expect(tags.getByRole('row', { name: /Title Updated title/ })).toBeVisible()
  const load = card.getByRole('button', { name: 'Load image from cdn.example.com' })
  await expect(load).toBeVisible()
  await expect(card.locator('img')).toHaveCount(0)
  expect(requested).toBe(0)
  await load.click()
  await expect.poll(() => requested).toBe(1)
})

test('the Plugins tab lists each plugin: the keys it provides and its env variables set or missing, never a value', async ({ page }) => {
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Plugins' }).click()
  const card = panel.getByRole('article', { name: 'clarusjs-fixture' })
  await expect(card.getByRole('row', { name: /app \(server\)\s+greeting/ })).toBeVisible()
  await expect(card.getByRole('row', { name: /FIXTURE_URL\s+server\s+set/ })).toBeVisible()
  await expect(card.getByRole('row', { name: /FIXTURE_TOKEN\s+server\s+missing/ })).toBeVisible()
  await expect(panel.locator('body')).not.toContainText(/FIXTURE-VALUE|fixture\.test/)
})

test("a plugin's own devtools panel opens from its card on the Plugins tab, in a frame", async ({ page }) => {
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Plugins' }).click()
  const card = panel.getByRole('article', { name: 'clarusjs-fixture' })
  const button = card.getByRole('button', { name: 'Fixture data' })
  await expect(button).toHaveAttribute('aria-expanded', 'false')
  await button.click()
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await expect(card.frameLocator('iframe[title="Fixture data"]').getByRole('heading', { name: 'Fixture panel' })).toBeVisible()
  await button.click()
  await expect(card.locator('iframe')).toHaveCount(0)
})

// #1726: each method an endpoint file exports is its own row, run on its own (not one row with the methods mixed)
test('#1726: an endpoint file\'s methods are rows of their own, each run alone', async ({ page }) => {
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Routes' }).click()
  const routes = panel.getByRole('list', { name: 'Routes' })
  await expect(routes.getByRole('button', { name: /^\/api\/items/ })).toHaveText([/^\/api\/items\s*endpoint · GET$/, /^\/api\/items\s*endpoint · POST$/])
  await routes.getByRole('button', { name: /^\/api\/items endpoint · GET/ }).click()
  const run = panel.getByRole('region', { name: 'Run a request' })
  await expect(run.getByRole('combobox', { name: 'Method' })).toHaveCount(0)
  await expect(run.getByRole('textbox', { name: 'Body (JSON)' })).toHaveCount(0)
  await run.getByRole('button', { name: 'Run' }).click()
  await expect(run.getByRole('region', { name: 'Response' }).getByTestId('status')).toHaveText('200')
})

// #1722: a floating window, as Vite's devtools are, not a drawer taking the page's side: moved by its title bar, resized
// from its corner, both kept; a size setting for its text, small by default; a close button.
test('#1722: the panel floats: dragged by its title bar, kept where it was put, sized S, M or L (S by default)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const panel = await open(page)
  const win = page.getByRole('complementary', { name: 'clarusjs devtools' })
  let box = (await win.boundingBox())!
  expect(box.y).toBeGreaterThan(0) // not pinned to the page's edges
  expect(box.x + box.width).toBeLessThan(1280)
  const bar = win.getByTestId('title-bar')
  const at = (await bar.boundingBox())!
  await page.mouse.move(at.x + 40, at.y + at.height / 2)
  await page.mouse.down()
  await page.mouse.move(at.x - 260, at.y - 100, { steps: 5 })
  await page.mouse.up()
  const moved = (await win.boundingBox())!
  expect(moved.x).toBeLessThan(box.x - 200)
  // the size: S by default (14px), L on choice, kept. Icons, controls and the title bar follow it, not only text.
  const size = (px: string) => expect.poll(() => panel.locator('html').evaluate((el) => getComputedStyle(el).fontSize)).toBe(px)
  const icon = () => panel.getByRole('tab', { name: 'Routes' }).locator('svg').evaluate((el) => el.getBoundingClientRect().width)
  const tab = () => panel.getByRole('tab', { name: 'Routes' }).evaluate((el) => el.getBoundingClientRect().height)
  const close = () => win.getByRole('button', { name: 'Close the devtools' }).evaluate((el) => el.getBoundingClientRect().height)
  await size('14px')
  await expect(win.getByRole('radio', { name: 'Small' })).toBeChecked()
  const small = { icon: await icon(), tab: await tab(), close: await close() }
  expect(small.icon).toBeLessThanOrEqual(16) // small icons, not 19px at every size
  expect(small.tab).toBeGreaterThanOrEqual(24) // still a target (WCAG 2.5.8)
  expect(small.close).toBeGreaterThanOrEqual(24)
  await win.getByRole('radio', { name: 'Large' }).check()
  await size('16px')
  expect(await icon()).toBeGreaterThan(small.icon)
  expect(await tab()).toBeGreaterThan(small.tab)
  expect(await close()).toBeGreaterThan(small.close)
  await page.reload()
  await page.getByRole('button', { name: 'clarusjs devtools' }).click()
  await size('16px')
  box = (await win.boundingBox())!
  expect(Math.abs(box.x - moved.x)).toBeLessThan(2)
  await win.getByRole('button', { name: 'Close the devtools' }).click()
  await expect(win).toBeHidden()
})

test('the runner lays out stacked or side by side, kept; side by side only when the panel is wide enough', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  let run = await runner(page, /^\/api\/ping endpoint · GET/)
  await run.getByRole('button', { name: 'Run' }).click()
  const win = page.getByRole('complementary', { name: 'clarusjs devtools' })
  const form = () => run.locator('form').boundingBox()
  const answer = () => run.getByRole('region', { name: 'Response' }).boundingBox()
  await expect(run.getByRole('radio', { name: 'Stacked' })).toBeChecked()
  expect((await answer())!.y).toBeGreaterThan((await form())!.y + (await form())!.height - 1) // below
  await win.evaluate((el) => { el.style.width = '1200px' })
  await run.getByRole('radio', { name: 'Side by side' }).check()
  await expect.poll(async () => { const f = (await form())!; return (await answer())!.x >= f.x + f.width - 1 }).toBe(true) // beside
  expect(Math.abs((await answer())!.y - (await form())!.y)).toBeLessThan(4) // at the same height
  // narrow: stacked whatever the choice, and it says why
  await win.evaluate((el) => { el.style.width = '480px' })
  await expect.poll(async () => { const f = (await form())!; return (await answer())!.y >= f.y + f.height - 1 }).toBe(true)
  await expect(run.getByText('Side by side when the panel is wider')).toBeVisible()
  // kept
  await page.reload()
  run = await runner(page, /^\/api\/ping endpoint · GET/)
  await expect(run.getByRole('radio', { name: 'Side by side' })).toBeChecked()
})

// #1722: the runner's fields sit apart at the panel's width, none over another
test('#1722: the runner\'s fields don\'t overlap', async ({ page }) => {
  const run = await runner(page, /^\/api\/items endpoint · POST/)
  const boxes = await run.locator('input, textarea, [role="combobox"], button').evaluateAll((els) => els.filter((e) => e.checkVisibility()).map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, n: e.getAttribute('aria-label') ?? e.textContent } }))
  const overlaps = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1).map((b) => `${a.n} / ${b.n}`))
  expect(overlaps).toEqual([])
})

// #1726 review: picking another method's row, Run waits until that method's form is ready; it never sends the last one
test('#1726: Run is off while another method\'s row is being prepared', async ({ page }) => {
  const run = await runner(page, /^\/api\/items endpoint · POST/)
  await expect(run.getByRole('button', { name: 'Run' })).toBeEnabled()
  // hold the panel's next endpoints call
  await page.evaluate(() => {
    const b = (window as unknown as { __clarusjsDevtools: { call: (n: string, ...a: unknown[]) => Promise<unknown>; held?: () => void } }).__clarusjsDevtools
    const call = b.call
    b.call = (n, ...a) => n !== 'endpoints' ? call(n, ...a) : new Promise((done) => { b.held = () => done(call(n, ...a)) })
  })
  await panelOf(page).getByRole('list', { name: 'Routes' }).getByRole('button', { name: /^\/api\/items endpoint · GET/ }).click()
  await expect(run.getByRole('button', { name: 'Run' })).toBeDisabled()
  await page.evaluate(() => (window as unknown as { __clarusjsDevtools: { held: () => void } }).__clarusjsDevtools.held())
  await expect(run.getByRole('button', { name: 'Run' })).toBeEnabled()
  await expect(run.getByRole('textbox', { name: 'Body (JSON)' })).toHaveCount(0) // GET: no body
})

// #1722 review: storage that throws doesn't stop the devtools; a cancelled drag gives the panel the pointer back; on a
// screen narrower than the window's minimum, the window fits it
test('#1722: denied storage, a cancelled drag and a narrow screen leave the window usable', async ({ page }) => {
  await page.addInitScript(() => {
    for (const k of ['getItem', 'setItem'] as const) Storage.prototype[k] = () => { throw new DOMException('denied', 'SecurityError') }
  })
  await page.setViewportSize({ width: 280, height: 600 })
  await page.goto('/')
  await page.keyboard.press('Alt+Shift+D') // registered after the scale's storage read
  const win = page.getByRole('complementary', { name: 'clarusjs devtools' })
  await expect(win).toBeVisible()
  expect((await win.boundingBox())!.width).toBeLessThanOrEqual(280)
  const bar = (await win.getByTestId('title-bar').boundingBox())!
  const moving = () => page.locator('clarusjs-devtools').evaluate((h) => h.shadowRoot!.querySelector('aside')!.classList.contains('moving'))
  await page.mouse.move(bar.x + 20, bar.y + bar.height / 2)
  await page.mouse.down()
  expect(await moving()).toBe(true)
  await win.getByTestId('title-bar').dispatchEvent('pointercancel', { pointerId: 1 })
  expect(await moving()).toBe(false)
  await page.mouse.up()
})

// #1726 review: a request still running when another row is picked is saved under its own method, and its answer
// isn't shown on the other row's form
test('#1726: a request answered after switching rows is kept for its own method', async ({ page }) => {
  const run = await runner(page, /^\/api\/items endpoint · POST/)
  let answer: (() => void) | undefined
  await page.route('**/api/items', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    await new Promise<void>((done) => { answer = done })
    await route.continue()
  })
  const body = run.getByRole('textbox', { name: 'Body (JSON)' })
  await body.fill('{ "name": "kept", "qty": 1 }')
  await run.getByRole('button', { name: 'Run' }).click()
  await expect.poll(() => answer !== undefined).toBe(true)
  const routes = panelOf(page).getByRole('list', { name: 'Routes' })
  await routes.getByRole('button', { name: /^\/api\/items endpoint · GET/ }).click()
  await expect(body).toHaveCount(0)
  answer!()
  await page.waitForTimeout(300)
  await expect(run.getByRole('region', { name: 'Response' })).toHaveCount(0) // POST's answer isn't GET's
  await routes.getByRole('button', { name: /^\/api\/items endpoint · POST/ }).click()
  await expect(body).toHaveValue('{ "name": "kept", "qty": 1 }')
})

// #1722 review: resized from its corner past the page's edge, the window moves back inside it
test('#1722: a window resized past the edge moves back inside the page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page)
  const win = page.getByRole('complementary', { name: 'clarusjs devtools' })
  await page.locator('clarusjs-devtools').evaluate((h) => { const a = h.shadowRoot!.querySelector('aside')!; a.style.width = '700px'; a.style.height = '780px' })
  await expect.poll(async () => { const b = (await win.boundingBox())!; return b.x + b.width <= 1280 && b.y + b.height <= 800 }).toBe(true)
})

// The window stretches from any edge or corner, not only its bottom-right one; the size is kept, inside the page
test('the window stretches from its edges and corners: the opposite side stays, the size is kept', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page)
  const win = page.getByRole('complementary', { name: 'clarusjs devtools' })
  const before = (await win.boundingBox())!
  const drag = async (x: number, y: number, dx: number, dy: number) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx / 2, y + dy / 2)
    await page.mouse.move(x + dx, y + dy)
    await page.mouse.up()
  }
  // the left edge, 120px further left: wider, its right edge where it was
  await drag(before.x + 2, before.y + before.height / 2, -120, 0)
  let after = (await win.boundingBox())!
  expect(Math.round(after.width - before.width)).toBe(120)
  expect(Math.round(after.x + after.width)).toBe(Math.round(before.x + before.width))
  // the top edge, 80px up: taller, its bottom edge where it was
  await drag(after.x + after.width / 2, after.y + 2, 0, -80)
  const top = (await win.boundingBox())!
  expect(Math.round(top.height - after.height)).toBe(80)
  expect(Math.round(top.y + top.height)).toBe(Math.round(after.y + after.height))
  // the top-left corner (grabbed inside its rounding) to the page's own corner, 5px past its edge: stopped at it
  await drag(top.x + 5, top.y + 5, -(top.x + 5), -(top.y + 5))
  after = (await win.boundingBox())!
  expect(after.x).toBe(0)
  expect(after.y).toBe(0)
  expect(Math.round(after.x + after.width)).toBe(Math.round(top.x + top.width))
  // too small: no smaller than its minimum
  await drag(after.x + after.width - 2, after.y + after.height / 2, -(after.width - 10), 0)
  expect(Math.round((await win.boundingBox())!.width)).toBe(320)
  // kept: open again, the same box
  const kept = (await win.boundingBox())!
  await page.reload()
  await page.getByRole('button', { name: 'clarusjs devtools' }).click()
  expect(await win.boundingBox()).toEqual(kept)
})

// #1864 review: one pointer owns a stretch: a second touch on another edge is ignored, and its release doesn't end it
test('a second pointer on another edge neither takes over nor ends a stretch', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page)
  const win = page.getByRole('complementary', { name: 'clarusjs devtools' })
  const before = (await win.boundingBox())!
  await page.locator('clarusjs-devtools').evaluate((host, b) => {
    const edge = (e: string) => host.shadowRoot!.querySelector<HTMLElement>(`.edge[data-edge="${e}"]`)!
    const at = (el: HTMLElement, type: string, id: number, x: number, y: number) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true }))
    const y = b.y + b.height / 2
    at(edge('w'), 'pointerdown', 1, b.x, y) // the first touch: the left edge
    at(edge('e'), 'pointerdown', 2, b.x + b.width, y) // a second: the right edge
    at(edge('e'), 'pointerup', 2, b.x + b.width, y) // the second lets go
    at(edge('w'), 'pointermove', 1, b.x - 100, y) // the first goes on: the left edge 100px out
    at(edge('w'), 'pointerup', 1, b.x - 100, y)
  }, before)
  const after = (await win.boundingBox())!
  expect(Math.round(after.x)).toBe(Math.round(before.x - 100))
  expect(Math.round(after.x + after.width)).toBe(Math.round(before.x + before.width))
})

// Devtools uplift, second pass: a Settings tab (the text size where there's no title bar, as in Vite DevTools' dock),
// a share strip, a status filter, and actions on the selected component
test('the Settings tab sets the text size, in step with the window\'s S, M, L, and turns hover highlighting off', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const panel = await open(page)
  const win = page.getByRole('complementary', { name: 'clarusjs devtools' })
  await panel.getByRole('tab', { name: 'Settings' }).click()
  const settings = panel.getByRole('tabpanel', { name: 'Settings' })
  await settings.getByRole('group', { name: 'Text size' }).getByRole('radio', { name: 'Large' }).check()
  await expect.poll(() => panel.locator('html').evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px')
  await expect(win.getByRole('radio', { name: 'Large' })).toBeChecked()
  // and the other way: the window's S shows here
  await win.getByRole('radio', { name: 'Small' }).check()
  await expect(settings.getByRole('radio', { name: 'Small' })).toBeChecked()
  // hover highlighting off: a row hovered outlines nothing
  await settings.getByRole('switch', { name: 'Highlight components on hover' }).click()
  await panel.getByRole('tab', { name: 'Page' }).click()
  await tree(page).getByRole('button', { name: /card\.tscl/ }).hover()
  const shown = () => page.locator('clarusjs-devtools').evaluate((h) => { const o = h.shadowRoot!.querySelector<HTMLElement>('.outline'); return !!o && !o.hidden && o.getBoundingClientRect().width > 0 })
  expect(await shown()).toBe(false)
})

test('the Page tab shows the islands\' and static components\' share; the selected one can be highlighted and its props copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page)
  const panel = panelOf(page)
  await expect(panel.getByRole('img', { name: '3 islands, 1 static component' })).toBeVisible()
  await tree(page).getByRole('button', { name: /counter\.tscl/ }).first().click()
  await details(page).getByRole('button', { name: 'Copy props' }).click()
  await expect(details(page).getByRole('button', { name: 'Copy props' })).toContainText('Copied')
  expect(await panel.locator('html').evaluate(() => navigator.clipboard.readText())).toBe('{"start":2}')
  await details(page).getByRole('button', { name: 'Highlight on the page' }).click()
  const outline = () => page.locator('clarusjs-devtools').evaluate((h) => h.shadowRoot!.querySelector<HTMLElement>('.outline')?.getBoundingClientRect().width ?? 0)
  await expect.poll(outline).toBeGreaterThan(0)
})

test('the Requests tab filters by status class, with a count each', async ({ page }) => {
  await page.goto('/admin') // signed out: a 303
  const panel = await open(page)
  await page.evaluate(() => fetch('/api/ping'))
  await panel.getByRole('tab', { name: 'Requests' }).click()
  const classes = panel.getByRole('group', { name: 'Status' })
  await expect(classes.getByRole('radio', { name: /^3xx \(\d+\)$/ })).toBeVisible()
  await classes.getByRole('radio', { name: /^3xx/ }).check()
  const list = panel.getByRole('list', { name: 'Requests' })
  await expect(list.getByRole('button').first()).toContainText('303')
  for (const text of await list.getByRole('button').allTextContents()) expect(text).toMatch(/\b3\d\d\b/)
})

// #1986: until the dev server answers, a tab says it's loading (not empty); a failed load says so, with Retry.
// The page's bridge is wrapped before it's set: its answers wait for a gate the test opens, or fail.
const hold = (page: Page, mode: 'wait' | 'fail') => page.addInitScript((mode) => {
  const w = window as unknown as { __gate: Promise<void>; __open: () => void; __opened: boolean; __fail: boolean; __bridge?: object }
  w.__opened = false
  w.__gate = new Promise((resolve) => { w.__open = () => { w.__opened = true; resolve() } })
  w.__fail = mode === 'fail'
  Object.defineProperty(window, '__clarusjsDevtools', {
    configurable: true,
    get: () => w.__bridge,
    set(bridge: { call: (...a: unknown[]) => Promise<unknown>; page: () => Promise<unknown>; on: (event: string, fn: (...a: unknown[]) => void) => unknown }) {
      const later = <T,>(answer: () => Promise<T>) => w.__gate.then(() => (w.__fail ? Promise.reject(new Error('the dev server went away')) : answer()))
      // Live events wait for the gate too: the dev server sends every request to every panel, other tests' included
      const on = (event: string, fn: (...a: unknown[]) => void) => bridge.on(event, (...a: unknown[]) => { if (w.__opened) fn(...a) })
      w.__bridge = { ...bridge, on, call: (...a: unknown[]) => later(() => bridge.call(...a)), page: () => later(() => bridge.page()) }
    },
  })
}, mode)

test('#1986: the window says the devtools are loading until the panel has loaded', async ({ page }) => {
  // The panel's page held back: the window says so meanwhile
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/__clarusjs/devtools/', async (route) => { await held; await route.continue() })
  await page.goto('/')
  await page.getByRole('button', { name: 'clarusjs devtools' }).click()
  const drawer = page.getByRole('complementary', { name: 'clarusjs devtools' })
  await expect(drawer.getByRole('status')).toHaveText('Loading the devtools…')
  release()
  await expect(panelOf(page).getByRole('tab', { name: 'Page' })).toBeVisible()
  await expect(drawer.getByRole('status')).toBeHidden()
})

test('#1986: Page, Routes and Requests say they are loading until the first answer, never "No …"', async ({ page }) => {
  await hold(page, 'wait')
  const panel = await open(page)
  await expect(panel.getByRole('status').filter({ hasText: 'Loading components…' })).toBeVisible()
  await expect(panel.getByText('No components on this page.')).toBeHidden()
  await panel.getByRole('tab', { name: 'Routes' }).click()
  await expect(panel.getByRole('status').filter({ hasText: 'Loading routes…' })).toBeVisible()
  await panel.getByRole('tab', { name: 'Requests' }).click()
  await expect(panel.getByRole('status').filter({ hasText: 'Loading requests…' })).toBeVisible()
  await expect(panel.getByText('No requests yet: load a page or call an endpoint.')).toBeHidden()
  await page.evaluate(() => (window as unknown as { __open: () => void }).__open())
  await expect(panel.getByRole('list', { name: 'Requests' })).toBeVisible()
  await expect(panel.getByText(/Loading requests…/)).toBeHidden()
  await panel.getByRole('tab', { name: 'Routes' }).click()
  await expect(panel.getByRole('list', { name: 'Routes' }).getByRole('button', { name: /^\/api\/ping/ })).toBeVisible()
  await panel.getByRole('tab', { name: 'Page' }).click()
  await expect(tree(page)).toBeVisible()
})

test('#1987 review: a request made after a failed load shows once after Retry', async ({ page }) => {
  await hold(page, 'fail')
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Requests' }).click()
  await page.evaluate(() => (window as unknown as { __open: () => void }).__open())
  const alert = panel.locator('.requests-tab').getByRole('alert')
  await expect(alert).toContainText("Couldn't load the requests")
  // A live request meanwhile: it comes as an event, and it's in the history Retry reads
  // A path no other test (or earlier run) asks for: the dev server sends every request to every panel, and keeps them
  const path = `/nowhere-${Date.now()}-${Math.random().toString(36).slice(2)}`
  await page.evaluate((path) => fetch(path), path)
  const pings = panel.locator('.requests-tab .dt-row').filter({ hasText: `GET ${path}` })
  await expect(pings).toHaveCount(1)
  // Chosen before Retry: still open after the history takes the list's place
  await pings.click()
  const head = panel.locator('.requests-tab .dt-card-head h2')
  await expect(head).toContainText(path)
  await page.evaluate(() => { (window as unknown as { __fail: boolean }).__fail = false })
  await alert.getByRole('button', { name: 'Retry' }).click()
  await expect(alert).toBeHidden()
  await expect.poll(() => panel.locator('.requests-tab .dt-row').count()).toBeGreaterThan(1) // the history arrived: the page's own request too
  await expect(pings).toHaveCount(1)
  await expect(head).toContainText(path)
})

test('#1986: a failed load says what failed, and Retry loads it', async ({ page }) => {
  await hold(page, 'fail')
  const panel = await open(page)
  await panel.getByRole('tab', { name: 'Routes' }).click()
  await page.evaluate(() => (window as unknown as { __open: () => void }).__open())
  const alert = panel.locator('.routes-tab').getByRole('alert')
  await expect(alert).toContainText("Couldn't load the routes: the dev server went away")
  await page.evaluate(() => { (window as unknown as { __fail: boolean }).__fail = false })
  await alert.getByRole('button', { name: 'Retry' }).click()
  await expect(panel.getByRole('list', { name: 'Routes' }).getByRole('button', { name: /^\/api\/ping/ })).toBeVisible()
  await expect(alert).toBeHidden()
  // Page and Requests the same
  await panel.getByRole('tab', { name: 'Requests' }).click()
  const requests = panel.locator('.requests-tab').getByRole('alert')
  await expect(requests).toContainText("Couldn't load the requests: the dev server went away")
  await requests.getByRole('button', { name: 'Retry' }).click()
  await expect(requests).toBeHidden()
  await panel.getByRole('tab', { name: 'Page' }).click()
  const comps = panel.locator('.page-tab').getByRole('alert')
  await expect(comps).toContainText("Couldn't read the page: the dev server went away")
  await comps.getByRole('button', { name: 'Retry' }).click()
  await expect(tree(page)).toBeVisible()
})
