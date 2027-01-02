import { expect, test, type Locator, type Page } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pagesIn, pagesNav } from '@clarusjs/theme-docs/nav.ts'
import { readPages } from '@clarusjs/theme-docs/vite.js'
import { sidebar } from '../src/sidebar.ts'
import AxeBuilder from '@axe-core/playwright'
import { axe, sitemapPaths } from './helpers.ts'

// The site's sidebar, built the way themeDocs() and nav.ts build it, from the pages as read before the run started
// (pages.setup.ts, #1672: hmr.spec edits a page meanwhile); read here when run without the setup.
const read = process.env.DOCS_PAGES ? (JSON.parse(readFileSync(process.env.DOCS_PAGES, 'utf8')) as ReturnType<typeof readPages>) : readPages(resolve(import.meta.dirname, '../src/pages'))
const sections = pagesNav(sidebar, read)

// Docs (Guide, Reference) have the sidebar, edit links and pager; Learn's lessons use the lesson layout, and the
// playground is an app (the theme's `app` layout: no sidebar). Both are still among `pages` below.
const docSections = sections.filter((s) => s.key !== 'learn' && s.key !== 'repl')
const items = (list: typeof sections) => list.flatMap((s) => s.groups.flatMap((g) => pagesIn(g.items).map((i) => ({ path: i.href, title: i.title, section: s.key }))))
// Every docs page in the sidebar, in sidebar order; every page there is, plus the home page.
const docs = items(docSections)
const pages = [{ path: '/', title: 'clarusjs' }, ...items(sections)]
// The playground (/repl) ships its compiler on purpose (e2e/repl.spec.ts checks no other page does).
const guides = docs.filter((d) => d.path !== '/repl')
// axe reads computed colours: let animations (a lesson step fading in) finish first, or it sees them mid-fade. Only
// ones that end: a loop (the home's rockets bobbing) or a scroll-driven one never does.
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Collect console errors and script requests while visiting a page. */
async function visit(page: Page, path: string) {
  const errors: string[] = []
  const scripts: string[] = []
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('request', (req) => { if (req.resourceType() === 'script') scripts.push(req.url()) })
  const response = await page.goto(path)
  await page.waitForLoadState('networkidle')
  return { response, errors, scripts }
}

for (const { path, title } of pages) {
  test(`${path} renders with its own title and no console errors`, async ({ page }) => {
    // The recipes' external API, answered here: this test mustn't depend on the network.
    await page.route('https://jsonplaceholder.typicode.com/**', (route) =>
      route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: route.request().url().includes('/users/') ? { id: 1, name: 'Leanne Graham' } : [] }))
    await page.route('https://api.github.com/**', (route) =>
      route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { full_name: 'forinda/clarusjs', stargazers_count: 1 } }))
    const { response, errors } = await visit(page, path)
    expect(response?.status()).toBe(200)
    await expect(page).toHaveTitle(new RegExp(esc(title)))
    await expect(page).toHaveTitle(/clarusjs/)
    await expect(page.locator('h1')).toHaveCount(1)
    // The Fetching guide's demo and the retry recipe fail one request on purpose; the browser logs that 503.
    expect(errors.filter((e) => !(['/guide/fetching', '/guide/fetching-recipes'].includes(path) && /status of 503/.test(e)))).toEqual([])
  })
}

for (const { path } of guides) {
  test(`${path} loads only the loader and the theme toggle`, async ({ page }) => {
    const { response, scripts } = await visit(page, path)
    expect(response?.status()).toBe(200)
    await expect(page.locator('h1')).toHaveCount(1)
    // The page itself, its layout and its text ship nothing; copy buttons load only when used.
    expect(scripts.every((s) => new URL(s).pathname.startsWith('/assets/'))).toBe(true)
    expect(scripts.some((s) => /cl-loader-.+\.js$/.test(s))).toBe(true)
    expect(scripts.some((s) => /theme-toggle-.+\.js$/.test(s))).toBe(true)
    expect(scripts.some((s) => /\/copy-[^/]+\.js$/.test(s))).toBe(false)
  })
}

test('every header nav link, followed as written, lands on a page', async ({ page }) => {
  await page.goto('/')
  const hrefs = (await page.locator('header nav.td-top-nav a:not(#td_top-more a)').evaluateAll((links) => links.map((a) => a.getAttribute('href')!)))
    .filter((href) => href.startsWith('/')) // the site's own pages; external links are not ours to test
  expect(hrefs).toEqual(sections.map((s) => s.href))
  for (const href of hrefs) {
    const response = await page.goto(href)
    expect(response?.status(), href).toBe(200)
    await expect(page.locator('h1'), href).toHaveCount(1)
  }
})

test('trailing-slash URLs resolve too', async ({ page }) => {
  const response = await page.goto('/guide/islands/')
  expect(response?.status()).toBe(200)
  await expect(page.locator('h1')).toHaveText(/Islands/)
})

test('#917: a missing path, at any depth, gets the 404 page with status 404, its links from the site root', async ({ page }) => {
  const response = await page.goto('/no/such/page')
  expect(response?.status()).toBe(404)
  await expect(page.locator('h1')).toHaveText('Page not found')
  await page.getByRole('link', { name: 'Get started' }).click()
  await expect(page).toHaveURL(/\/guide\/getting-started\/?$/)
})

// The API layer is easy to miss: the home page and the intro both point at it
test('home and intro: API routes have a feature of their own, linking the guide', async ({ page }) => {
  await page.goto('/')
  const row = page.locator('.feature-row', { has: page.getByRole('heading', { name: 'API routes, typed end to end' }) })
  await expect(row.getByRole('link', { name: 'API routes →' })).toHaveAttribute('href', '/guide/api-routes')
  await page.goto('/guide/what-is-clarusjs')
  await expect(page.locator('main').getByRole('link', { name: 'API routes' })).toHaveAttribute('href', '/guide/api-routes')
})

test('home: only the loader and island code load, and the counter island works', async ({ page }) => {
  const { scripts, errors } = await visit(page, '/')
  expect(scripts.some((s) => /cl-loader-.+\.js$/.test(s))).toBe(true)
  expect(scripts.every((s) => /\/assets\//.test(s))).toBe(true)
  const islands = page.locator('cl-island[c="counter"]')
  await expect(islands).toHaveCount(1)
  await expect(islands).toHaveAttribute('s', '{"count":0}') // the state the server rendered with
  await expect(islands).toHaveAttribute('data-cl-ready', '')
  const button = islands.locator('button')
  const before = await page.locator('main').textContent()
  await button.click()
  await expect(button).toContainText('Clicked 1 time')
  const after = await page.locator('main').textContent()
  expect(after?.replace(/Clicked \d+ times? \(double: \d+\)/, '')).toBe(before?.replace(/Clicked \d+ times? \(double: \d+\)/, ''))
  expect(errors).toEqual([])
})

test('code samples show template syntax literally (verbatim)', async ({ page }) => {
  await page.goto('/')
  const sample = page.locator('pre code').first()
  await expect(sample).toContainText('{{ count }}')
  await expect(sample).toContainText('<script>')
  await expect(sample).toContainText('@input start: number = 0')
  await page.goto('/guide/verbatim')
  await expect(page.locator('pre').filter({ hasText: '<code verbatim>' })).toContainText('<p>Hello, {{ name }}!</p>')
})

// One test per section (#585): ~90 pages in one test ran past the 30 s a test gets when the whole suite ran at once.
for (const section of docSections) {
  test(`the sidebar marks the current page and the header its section: ${section.key}`, async ({ page }) => {
    for (const { path } of items([section])) {
      await page.goto(path, { waitUntil: 'domcontentloaded' }) // what it checks is in the server's HTML
      const current = page.locator('.td-sidebar a[aria-current="page"]')
      await expect(current, path).toHaveCount(1)
      await expect(current, path).toHaveAttribute('href', path)
      await expect(page.locator('header nav a[aria-current]'), path).toHaveAttribute('href', section.href)
    }
  })
}

test('each docs page has its own description; the home page has no sidebar and no current section', async ({ page }) => {
  const descriptions = new Set<string>()
  for (const { path } of docs) {
    const html = await (await page.request.get(path)).text() // the HTML only: nothing to render
    descriptions.add(/<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '')
  }
  expect(descriptions.size).toBe(docs.length)
  await page.goto('/')
  await expect(page.locator('header nav a[aria-current]')).toHaveCount(0)
  await expect(page.locator('.td-sidebar')).toHaveCount(0)
})

test('every sidebar link lands on a page, and the edit link points at its source', async ({ page }) => {
  await page.goto('/guide/what-is-clarusjs')
  for (const section of docSections) {
    await page.goto(section.href)
    const hrefs = await page.locator('.td-sidebar :is(details[data-group] ul, ul[data-flat]) a').evaluateAll((links) => links.map((a) => a.getAttribute('href')!))
    expect(hrefs).toEqual(section.groups.flatMap((g) => pagesIn(g.items).map((i) => i.href)))
  }
  await page.goto('/guide/lists')
  await expect(page.locator('a.td-edit')).toHaveAttribute('href', /\/packages\/docs\/src\/pages\/guide\/lists\.md$/) // a Markdown page
  await expect(page.locator('.td-crumb')).toHaveText('Guide › Templates')
})

test('home: the "what ships" island switches @if branches in the browser', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  const chunks: string[] = []
  page.on('request', (req) => { if (/what-ships-.+\.js$/.test(req.url())) chunks.push(req.url()) })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const island = page.locator('cl-island[c="what-ships"]')
  await expect(island).toHaveAttribute('a', 'interaction')
  expect(chunks).toEqual([]) // attach="interaction": no code until it's used
  const toggle = island.locator('button.toggle')
  await expect(island.locator('ul.ships')).toHaveCount(0)
  await toggle.click() // loads the island, and this click is replayed once it attaches
  await expect(island).toHaveAttribute('data-cl-ready', '')
  expect(chunks).toHaveLength(1)
  await expect(island.locator('ul.ships li')).toHaveCount(3)
  await expect(toggle).toHaveText('Hide')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await toggle.click()
  await expect(island.locator('ul.ships')).toHaveCount(0)
  await expect(toggle).toHaveText('What ships to the browser?')
  expect(errors).toEqual([])
})

test('a server-side @if in the layout: docs pages get the sidebar and breadcrumb, home does not', async ({ page }) => {
  await page.goto('/guide/islands')
  await expect(page.locator('.td-crumb')).toHaveText('Guide › Interactivity')
  await page.goto('/')
  await expect(page.locator('.td-crumb')).toHaveCount(0)
  await expect(page.locator('main.td-home')).toHaveCount(1)
})

test('the crumb is structured data too: a BreadcrumbList from the section to the page, at the site\'s address', async ({ page }) => {
  // State is the group's second page (Islands, its first, stands for the group: one entry per address)
  await page.goto('/guide/state')
  const lists = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t)).filter((l) => l['@type'] === 'BreadcrumbList')
  expect(lists).toHaveLength(1)
  expect(lists[0].itemListElement).toEqual([
    { '@type': 'ListItem', position: 1, name: 'Guide', item: 'https://clarusjs.com/guide/what-is-clarusjs' },
    { '@type': 'ListItem', position: 2, name: 'Interactivity', item: 'https://clarusjs.com/guide/islands' },
    { '@type': 'ListItem', position: 3, name: 'State', item: 'https://clarusjs.com/guide/state' },
  ])
})

test('home: the list island adds and removes rows by key, with @empty', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('/')
  const todo = page.locator('cl-island[c="todo"]')
  await expect(todo).toHaveAttribute('data-cl-ready', '')
  const rows = todo.locator('.todo-list li:not(.empty)')
  await expect(rows).toHaveText(['Read the islands guide ×'])
  const input = todo.locator('input[name="item"]')
  await input.fill('Write a component')
  await input.press('Enter')
  await input.fill('Ship it')
  await todo.locator('button[type="submit"]').click()
  await expect(rows.locator('span')).toHaveText(['Read the islands guide', 'Write a component', 'Ship it'])
  await expect(input).toHaveValue('')
  await expect(todo.locator('.pill')).toHaveText('3 items') // a stateless child whose props read the island's state
  const kept = await rows.nth(2).elementHandle()
  await todo.getByRole('button', { name: 'Remove Write a component' }).click()
  await expect(rows.locator('span')).toHaveText(['Read the islands guide', 'Ship it'])
  expect(await kept!.evaluate((el) => el.isConnected)).toBe(true)
  await todo.getByRole('button', { name: 'Remove Read the islands guide' }).click()
  await todo.getByRole('button', { name: 'Remove Ship it' }).click()
  await expect(todo.locator('.todo-list .empty')).toHaveText('Nothing yet.')
  await expect(todo.locator('.pill')).toHaveText('0 items')
  expect(errors).toEqual([])
})

test('previous and next follow sidebar order within each section', async ({ page }) => {
  test.setTimeout(90_000) // every page in order (~30 s since the Docs sites section)
  for (const section of docSections) {
    const items = section.groups.flatMap((g) => pagesIn(g.items))
    for (const [i, item] of items.entries()) {
      await page.goto(item.href)
      const prev = page.locator('.td-pager a.td-prev')
      const next = page.locator('.td-pager a.td-next')
      if (i === 0) await expect(prev, item.href).toHaveCount(0)
      else await expect(prev, item.href).toHaveAttribute('href', items[i - 1]!.href)
      if (i === items.length - 1) await expect(next, item.href).toHaveCount(0)
      else await expect(next, item.href).toHaveAttribute('href', items[i + 1]!.href)
    }
  }
})

test('the sidebar is generated from the pages: each Markdown page sits in its frontmatter group, in its order', async ({ page }) => {
  const dir = resolve(import.meta.dirname, '../src/pages/guide')
  const templates = readdirSync(dir).filter((f) => f.endsWith('.md'))
    .map((f) => readFileSync(resolve(dir, f), 'utf8'))
    .filter((text) => /^group: "Templates"$/m.test(text))
    .map((text) => ({ title: /^title: "?(.*?)"?$/m.exec(text)![1]!, order: Number(/^order: (\d+)$/m.exec(text)![1]) }))
    .sort((a, b) => a.order - b.order)
    .map((p) => p.title)
  await page.goto('/guide/holes')
  // Each link's title (its first span: a badge, such as Tailwind CSS's "New", follows it).
  const shown = await page.locator('#td_sidebar details[data-group="Templates"] ul a > span:first-child').allTextContents()
  // Verbatim is a .tscl page, placed by nav.ts.
  expect(shown.filter((t) => t !== 'Verbatim')).toEqual(templates)
  expect(shown).toContain('Verbatim')
})

test('a verbatim element in a Markdown page shows its text as written', async ({ page }) => {
  await page.goto('/guide/holes')
  await expect(page.locator('.td-lead code').first()).toHaveText('{{ }}')
})

test('#1167: each callout kind reads a token for its edge and background, defaulting to the old colours', async ({ page }) => {
  await page.goto('/guide/attributes')
  const tip = page.locator('aside.td-callout.tip').first()
  const look = () => tip.evaluate((el) => [getComputedStyle(el).borderLeftColor, getComputedStyle(el).backgroundColor])
  const [edge, background] = await look()
  expect(edge).toBe('rgb(47, 158, 110)') // #2f9e6e, as before
  await page.addStyleTag({ content: ':root { --callout-tip: rgb(1, 2, 3); --callout-tip-soft: rgb(4, 5, 6); }' })
  expect(await look()).toEqual(['rgb(1, 2, 3)', 'rgb(4, 5, 6)'])
  expect(background).not.toBe('rgb(4, 5, 6)')
})

test('named slot: a callout shows its filled title, or the fallback from its type', async ({ page }) => {
  await page.goto('/guide/state')
  await expect(page.locator('.td-callout.warning .callout-title')).toHaveText('Island props and state are public')
  await page.goto('/guide/attributes')
  await expect(page.locator('.td-callout.tip .callout-title')).toHaveText('Tip')
})

test('phone width: the page list is a drawer from ☰ that works without JavaScript (native popover)', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 }, javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/guide/lists')
  // The section links live in the drawer on phones, not in the header.
  await expect(page.locator('.td-site-header .td-top-nav')).toBeHidden()
  const sidebar = page.locator('.td-sidebar')
  await expect(sidebar).toBeHidden()
  await page.getByRole('button', { name: 'Open menu' }).click()
  await expect(sidebar).toBeVisible()
  await expect(sidebar.locator('a[aria-current="page"]')).toHaveText('Lists')
  await expect(sidebar.locator('.td-sidebar-links')).toContainText('GitHub') // the header's links live in the drawer
  await page.keyboard.press('Escape')
  await expect(sidebar).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await context.close()
})

test('home: two islands share the to-do store', async ({ page }) => {
  await page.goto('/')
  const summary = page.locator('cl-island[c="todo-summary"]')
  await expect(summary).toHaveAttribute('data-cl-ready', '')
  await expect(summary.locator('strong')).toHaveText('1')
  const todo = page.locator('cl-island[c="todo"]')
  await expect(todo).toHaveAttribute('data-cl-ready', '')
  await todo.locator('input[name="item"]').fill('Shared')
  await todo.locator('input[name="item"]').press('Enter')
  await expect(summary.locator('strong')).toHaveText('2')
  await expect(summary).toContainText('2 items')
})

test('external stores (#884): two islands share a Zustand-shaped store through from(), and show its value after a fragment navigation', async ({ page }) => {
  const documents: string[] = []
  page.on('request', (req) => { if (req.resourceType() === 'document') documents.push(new URL(req.url()).pathname) })
  await page.goto('/guide/external-stores')
  const counters = page.locator('cl-island[c="external-counter"]')
  for (const island of await counters.all()) await expect(island).toHaveAttribute('data-cl-ready', '')
  await counters.first().locator('button').click()
  await counters.first().locator('button').click()
  await expect(counters.locator('button')).toHaveText(['Clicked 2 times', 'Clicked 2 times'])
  // Away and back by fragment navigation: the server rendered 0; the islands read the store when they attach.
  await page.locator('.td-sidebar a[href="/guide/stores"]').click()
  await expect(page.locator('h1')).toHaveText('Shared stores')
  await page.locator('#td_content').getByRole('link', { name: 'External stores', exact: true }).click()
  await expect(page.locator('h1')).toHaveText('External stores')
  for (const island of await counters.all()) await expect(island).toHaveAttribute('data-cl-ready', '')
  await expect(counters.locator('button')).toHaveText(['Clicked 2 times', 'Clicked 2 times'])
  await counters.last().locator('button').click()
  await expect(counters.locator('button')).toHaveText(['Clicked 3 times', 'Clicked 3 times'])
  expect(documents).toEqual(['/guide/external-stores'])
})

test('#1207: the chrome\'s buttons and inputs use the page\'s font, and the theme toggle shows an icon per mode', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/guide/islands')
  const fonts = await page.evaluate(() => {
    const font = (el: Element | null) => el && getComputedStyle(el).fontFamily
    return { body: font(document.body), toggle: font(document.querySelector('.td-theme-toggle')), search: font(document.querySelector('.td-site-header .td-search-button')) }
  })
  expect(fonts.toggle).toBe(fonts.body)
  expect(fonts.search).toBe(fonts.body)
  const toggle = page.locator('cl-island[c="theme-toggle"] button')
  await expect(page.locator('cl-island[c="theme-toggle"]')).toHaveAttribute('data-cl-ready', '')
  for (let i = 0; i < 2; i++) {
    await expect(toggle.locator('svg')).toHaveCount(1)
    await expect(toggle).not.toContainText(/[◐☾☀]/)
    await toggle.click()
  }
})

test('#1380: the theme toggle has two states, light and dark: it starts from the system and a click flips and remembers it', async ({ page }) => {
  const island = page.locator('cl-island[c="theme-toggle"]')
  const toggle = island.locator('button')
  const html = page.locator('html')
  // No choice yet: it shows the system's scheme and follows it, setting nothing
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/guide/islands')
  await expect(island).toHaveAttribute('data-cl-ready', '')
  // #916·9: one name, "Dark theme"; whether it's on is the button's pressed state
  await expect(toggle).toHaveAccessibleName('Dark theme')
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(html).not.toHaveAttribute('data-theme', /.+/)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(toggle).toHaveAccessibleName('Dark theme')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await page.emulateMedia({ colorScheme: 'light' })
  // A click flips it, there and back: never a third state
  await toggle.click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(bg).not.toBe('rgb(251, 252, 252)') // dark tokens apply even though the system is light
  await toggle.click()
  await expect(html).toHaveAttribute('data-theme', 'light')
  await toggle.click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  // Remembered across pages, and over a system change
  await page.goto('/guide/build')
  await expect(island).toHaveAttribute('data-cl-ready', '')
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  // A choice saved by the old three-state toggle ("system") counts as no choice
  await page.evaluate(() => localStorage.setItem('clarusjs-theme', 'system'))
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.reload()
  await expect(island).toHaveAttribute('data-cl-ready', '')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await toggle.click()
  await expect(html).toHaveAttribute('data-theme', 'light')
})

test('copy buttons load on first click and copy their sample', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const chunks: string[] = []
  page.on('request', (req) => { if (/copy-.+\.js$/.test(req.url())) chunks.push(req.url()) })
  await page.goto('/guide/getting-started')
  await page.waitForLoadState('networkidle')
  expect(chunks).toEqual([])
  const sample = page.locator('.td-sample').first()
  const button = sample.locator('button.td-copy')
  await button.click() // loads the island; the click is replayed once it attaches
  await expect(button).toHaveText('Copied')
  expect(chunks).toHaveLength(1)
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toBe(await sample.locator('code').textContent())
})

test('#914: a console block copies its commands only, without the prompts or the output', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/docs-sites/code-blocks')
  const block = page.locator('.code-block.language-console', { hasText: 'pnpm create clarusjs my-docs' })
  await block.locator('button.td-copy').click()
  await expect(block.locator('button.td-copy')).toHaveText('Copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('pnpm create clarusjs my-docs\npnpm dev')
})

test('#914: when the clipboard refuses, Copy says it failed, on the button and to screen readers', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) } }))
  await page.goto('/guide/getting-started')
  const sample = page.locator('.td-sample').first()
  await sample.locator('button.td-copy').click()
  await expect(sample.locator('button.td-copy')).toHaveText('Copy failed')
  await expect(sample.locator('.td-status-note')).toHaveText('Copy failed')
  await expect(sample.locator('button.td-copy')).toHaveText('Copy', { timeout: 5000 })
})

test('the route manifest matches what the browser loads', async ({ page }) => {
  const { readFileSync } = await import('node:fs')
  const manifest = JSON.parse(readFileSync(new URL('../dist/clarusjs-manifest.json', import.meta.url), 'utf8'))
  // Every sidebar page, plus the pages dynamic routes generate (release notes per version, the client tour), 404 and 500.
  const routes = Object.keys(manifest.routes)
  // /api/demo-stats and /api/demo-records are the Fetching guide's endpoints (server routes), not sidebar pages.
  // /members is the Auth guide's guarded page (#457); /demos/ pages are linked from the guides, not the sidebar;
  // /repl/embed is the playground for other pages' iframes (#1390); /errors/CL… are the error codes' pages, listed by
  // /errors (#2076).
  const generated = (r: string) => r.startsWith('/releases/') || r.startsWith('/errors/') || r.startsWith('/tour/') || r === '/404' || r === '/500' || r.startsWith('/api/') || r === '/members' || r.startsWith('/demos/') || r === '/repl/embed'
  expect(routes.filter((r) => !generated(r)).sort()).toEqual(pages.map((p) => p.path).sort())
  for (const path of ['/', '/guide/state']) {
    const route = manifest.routes[path]
    const { scripts } = await visit(page, path)
    const loaded = [...new Set(scripts.map((s) => new URL(s).pathname.slice(1)))].sort()
    const initial = route.js.files.filter((f: string) => !route.islands.some((i: { src: string; attach: string }) => i.src === f && i.attach !== 'load'))
    expect(loaded, path).toEqual([...initial].sort())
    page.removeAllListeners()
  }
})

test('clarusjs explain names the islands the page really has', async ({ page }) => {
  const { spawnSync } = await import('node:child_process')
  const { fileURLToPath } = await import('node:url')
  const cli = fileURLToPath(new URL('../../clarusjs/src/cli/index.ts', import.meta.url))
  const root = fileURLToPath(new URL('..', import.meta.url))
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'explain', '/guide/state', '--root', root, '--json'], { encoding: 'utf8' })
  expect(run.status, run.stderr).toBe(0)
  const explained = JSON.parse(run.stdout).islands.map((i: { component: string; count: number }) => [i.component, i.count])
  await page.goto('/guide/state')
  const names = await page.locator('cl-island').evaluateAll((els) => els.map((e) => e.getAttribute('c')!))
  const found = [...new Set(names)].map((n) => [n, names.filter((x) => x === n).length])
  expect(explained).toEqual(found)
})

// #1590 review: an endpoint is explained as one (its file, run on the server), a catch-all one included.
test('clarusjs explain names the file behind an endpoint, which answers', async ({ request }) => {
  const { spawnSync } = await import('node:child_process')
  const { fileURLToPath } = await import('node:url')
  const cli = fileURLToPath(new URL('../../clarusjs/src/cli/index.ts', import.meta.url))
  const root = fileURLToPath(new URL('..', import.meta.url))
  const explain = (route: string) => {
    const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'explain', route, '--root', root, '--json'], { encoding: 'utf8' })
    expect(run.status, run.stderr).toBe(0)
    const { mode, endpoint, html } = JSON.parse(run.stdout)
    return { mode, endpoint, html }
  }
  expect(explain('/api/demo-clock')).toEqual({ mode: 'server', endpoint: 'src/pages/api/demo-clock.ts', html: null })
  expect(explain('/api/demo-rest/a/b')).toEqual({ mode: 'server', endpoint: 'src/pages/api/demo-rest/[...path].ts', html: null })
  expect((await request.get('/api/demo-clock')).ok()).toBe(true)
  expect(await (await request.get('/api/demo-rest/a/b')).json()).toEqual({ path: 'a/b' })
})

test('this site, explained: the table is generated from the manifest at build time', async ({ page }) => {
  const { readFileSync } = await import('node:fs')
  const manifest = JSON.parse(readFileSync(new URL('../dist/clarusjs-manifest.json', import.meta.url), 'utf8'))
  await page.goto('/guide/explained')
  await expect(page.locator('cl-island[c="explained-table"]')).toHaveAttribute('data-cl-ready', '')
  await page.getByLabel('Rows').selectOption('all')
  const rows = page.locator('table.explained tbody tr')
  await expect(rows).toHaveCount(Object.keys(manifest.routes).length)
  const home = rows.filter({ has: page.locator('a[href="/"]') })
  for (const island of manifest.routes['/'].islands) await expect(home).toContainText(island.component)
  // The page lists itself, so it was rendered after the manifest existed.
  await expect(rows.filter({ has: page.locator('a[href="/guide/explained"]') })).toContainText('copy (interaction)')
})

test('#872: the release feed is a prerendered endpoint: a file in the build, linked from the release notes', async ({ page, request }) => {
  const { existsSync, readFileSync } = await import('node:fs')
  const changelog = readFileSync(new URL('../../clarusjs/CHANGELOG.md', import.meta.url), 'utf8')
  const newest = /^## (.+)$/m.exec(changelog)![1]!.trim()
  // written by the build at its own path, and no server route
  const file = new URL('../dist/client/releases.xml', import.meta.url)
  expect(existsSync(file)).toBe(true)
  const manifest = JSON.parse(readFileSync(new URL('../dist/clarusjs-manifest.json', import.meta.url), 'utf8'))
  expect(JSON.stringify(manifest)).not.toContain('releases.xml')
  const feed = await request.get('/releases.xml')
  expect(feed.status()).toBe(200)
  expect(feed.headers()['content-type']).toContain('xml')
  const text = await feed.text()
  expect(text).toContain(`<link>https://clarusjs.com/releases/${newest}</link>`)
  expect(text).toBe(readFileSync(file, 'utf8'))
  await page.goto('/releases')
  await expect(page.locator('head link[rel="alternate"][type="application/rss+xml"]')).toHaveAttribute('href', /\/releases\.xml$/)
})

test('release notes: one prerendered page per version in the changelog (a dynamic route)', async ({ page }) => {
  const { readFileSync } = await import('node:fs')
  const changelog = readFileSync(new URL('../../clarusjs/CHANGELOG.md', import.meta.url), 'utf8')
  const versions = [...changelog.matchAll(/^## (.+)$/gm)].map((m) => m[1]!.trim())
  expect(versions.length).toBeGreaterThan(0)
  await page.goto('/releases')
  await expect(page.locator('ul.releases a')).toHaveText(versions.map((v) => `clarusjs ${v}`))
  for (const v of versions) {
    const response = await page.goto(`/releases/${v}`)
    expect(response?.status(), v).toBe(200)
    await expect(page.locator('h1')).toHaveText(`clarusjs ${v}`)
    await expect(page.locator('.changes li').first()).toBeVisible()
  }
  // Inline code from the changelog is real <code>, and changes link to their pull requests.
  await page.goto(`/releases/${versions[0]}`)
  await expect(page.locator('.changes code').first()).toBeVisible()
  await expect(page.locator('.changes a[href*="/pull/"]').first()).toBeVisible()
  // Its edit link opens the version page's own source, not the index's.
  await expect(page.locator('a.td-edit')).toHaveAttribute('href', /\/src\/pages\/releases\/\[version\]\.tscl$/)
  expect((await page.goto('/releases/9.9.9'))?.status()).toBe(404)
})

test('release pages get their data from load() at build, and the manifest records it', async () => {
  const { readFileSync } = await import('node:fs')
  const manifest = JSON.parse(readFileSync(new URL('../dist/clarusjs-manifest.json', import.meta.url), 'utf8'))
  const releasePages = Object.keys(manifest.routes).filter((r) => r.startsWith('/releases/'))
  expect(releasePages.length).toBeGreaterThan(0)
  for (const r of releasePages) expect(manifest.routes[r].loader, r).toBe('build')
  expect(manifest.routes['/releases'].loader).toBeNull()
})

test('package-manager commands are spelled the way each manager spells them', async () => {
  const { command } = await import('../src/pm.ts')
  const table: Record<string, Record<string, string>> = {
    'add clarusjs': { pnpm: 'pnpm add clarusjs', npm: 'npm install clarusjs', yarn: 'yarn add clarusjs', bun: 'bun add clarusjs' },
    'add -D vite': { pnpm: 'pnpm add -D vite', npm: 'npm install -D vite', yarn: 'yarn add -D vite', bun: 'bun add -d vite' },
    'run check': { pnpm: 'pnpm run check', npm: 'npm run check', yarn: 'yarn check', bun: 'bun run check' },
    'exec vite build  # out': { pnpm: 'pnpm exec vite build  # out', npm: 'npx vite build  # out', yarn: 'yarn vite build  # out', bun: 'bunx vite build  # out' },
  }
  for (const [neutral, want] of Object.entries(table)) {
    for (const [manager, line] of Object.entries(want)) expect(command(manager as 'pnpm', neutral), `${manager}: ${neutral}`).toBe(line)
  }
})

test('package-manager tabs: one choice switches every group and is remembered across pages', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/guide/getting-started')
  const groups = page.locator('cl-island[c="pm"]')
  await expect(groups).toHaveCount(6) // create, run, #894·6's test step (add Vitest, run the test), a Vite template, and TypeScript with Node's types (#2172)
  await expect(groups.first()).toHaveAttribute('data-cl-ready', '')
  await expect(groups.first().locator('code')).toHaveText('mkdir my-site && cd my-site\npnpm init\npnpm add clarusjs\npnpm add -D vite')
  await groups.first().getByRole('tab', { name: 'npm', exact: true }).click()
  await expect(groups.first().locator('code')).toHaveText('mkdir my-site && cd my-site\nnpm init -y\nnpm install clarusjs\nnpm install -D vite')
  await expect(groups.nth(1).locator('code')).toHaveText(/^npm run dev /) // the other group followed
  await expect(groups.nth(1).getByRole('tab', { name: 'npm', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(groups.nth(2).locator('code')).toHaveText('npm install -D vitest')
  // The copy button copies what is shown.
  await groups.first().locator('button.td-copy').click()
  await expect(groups.first().locator('button.td-copy')).toHaveText('Copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('mkdir my-site && cd my-site\nnpm init -y\nnpm install clarusjs\nnpm install -D vite')
  // Remembered on the next page.
  await page.goto('/guide/type-checking')
  const next = page.locator('cl-island[c="pm"]').first()
  await expect(next).toHaveAttribute('data-cl-ready', '')
  await expect(next.locator('code')).toHaveText('npm install -D typescript')
})

test('package-manager tabs without JavaScript show the pnpm commands', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/guide/getting-started')
  await expect(page.locator('cl-island[c="pm"] code').first()).toHaveText('mkdir my-site && cd my-site\npnpm init\npnpm add clarusjs\npnpm add -D vite')
  await context.close()
})

test('server playground: rendered on every request, reading the request; escaped; not a static file', async ({ page }) => {
  const { existsSync, readFileSync } = await import('node:fs')
  expect(existsSync(new URL('../dist/client/server-demo', import.meta.url))).toBe(false)
  const manifest = JSON.parse(readFileSync(new URL('../dist/clarusjs-manifest.json', import.meta.url), 'utf8'))
  expect(manifest.routes['/server-demo']).toMatchObject({ mode: 'server', html: null, loader: 'request' })

  await page.goto('/server-demo')
  const first = await page.locator('#rendered-at time').getAttribute('datetime')
  await page.waitForTimeout(20)
  await page.reload()
  expect(await page.locator('#rendered-at time').getAttribute('datetime')).not.toBe(first) // a new render
  await expect(page.locator('#agent')).toContainText(await page.evaluate(() => navigator.userAgent.slice(0, 20)))

  // The form is a plain GET: the server renders the name, escaped.
  await page.fill('#name', '<img src=x onerror=alert(1)>')
  await page.click('form.playground button')
  await expect(page).toHaveURL(/\?name=/)
  await expect(page.locator('#greeting')).toHaveText('Hello, <img src=x onerror=alert(1)>!')
  await expect(page.locator('#greeting img')).toHaveCount(0)
  // The loader rendered a component by name with render(); its HTML is shown as text, escaped like any value.
  await expect(page.locator('#pill-html')).toHaveText(/^<span class="pill cl-c-pill-[a-z0-9]+">&lt;img src=x onerror=alert\(1\)&gt;<\/span>$/)
})

test('#1347: a catch-all endpoint answers at any depth below its folder, with the rest as one param', async ({ request }) => {
  expect(await (await request.get('/api/demo-rest/a/b%20c/d')).json()).toEqual({ path: 'a/b c/d' })
  expect(await (await request.get('/api/demo-rest/one/')).json()).toEqual({ path: 'one' })
  expect((await request.get('/api/demo-rest')).status()).toBe(404)
})

test('#1593: a defineHandler() refuses a body its schema rejects, with problem details naming the part', async ({ request, baseURL }) => {
  const headers = { origin: new URL(baseURL!).origin }
  const bad = await request.post('/api/demo-posts', { headers, data: { text: 1 } })
  expect(bad.status()).toBe(400)
  expect(bad.headers()['content-type']).toBe('application/problem+json')
  expect(await bad.json()).toMatchObject({ title: 'Invalid request', status: 400, part: 'body', issues: [{ path: ['text'] }] })
  const good = await request.post('/api/demo-posts', { headers, data: { text: 'Validated by its schema.' } })
  expect(good.ok()).toBe(true)
  expect(await good.json()).toMatchObject({ text: 'Validated by its schema.', likes: 0 })
})

test('the generated Netlify function serves only the server routes', async () => {
  const { readFileSync } = await import('node:fs')
  const fn = readFileSync(new URL('../.netlify/v1/functions/clarusjs-server.mjs', import.meta.url), 'utf8')
  expect(fn).toContain('import handler from "../../../dist/server/index.mjs"')
  // The pages and endpoints, each with its fragment path (endpoints have none: a 404).
  expect(fn).toContain('export const config = {"path":["/api/demo-auth","/api/demo-auth/","/api/demo-auth/index.frag.html","/api/demo-bucket/:key","/api/demo-bucket/:key/","/api/demo-bucket/:key/index.frag.html","/api/demo-cities","/api/demo-cities/","/api/demo-cities/index.frag.html","/api/demo-clock","/api/demo-clock/","/api/demo-clock/index.frag.html","/api/demo-document","/api/demo-document/","/api/demo-document/index.frag.html","/api/demo-email","/api/demo-email/","/api/demo-email/index.frag.html","/api/demo-events","/api/demo-events/","/api/demo-events/index.frag.html","/api/demo-export","/api/demo-export/","/api/demo-export/index.frag.html","/api/demo-file","/api/demo-file/","/api/demo-file/index.frag.html","/api/demo-greet","/api/demo-greet/","/api/demo-greet/index.frag.html","/api/demo-later","/api/demo-later/","/api/demo-later/index.frag.html","/api/demo-likes","/api/demo-likes/","/api/demo-likes/index.frag.html","/api/demo-order","/api/demo-order/","/api/demo-order/index.frag.html","/api/demo-posts","/api/demo-posts/","/api/demo-posts/index.frag.html","/api/demo-presign","/api/demo-presign/","/api/demo-presign/index.frag.html","/api/demo-profile","/api/demo-profile/","/api/demo-profile/index.frag.html","/api/demo-records","/api/demo-records/","/api/demo-records/index.frag.html","/api/demo-report-run","/api/demo-report-run/","/api/demo-report-run/index.frag.html","/api/demo-rest/:path+","/api/demo-rest/:path+/","/api/demo-rest/:path+/index.frag.html","/api/demo-rows","/api/demo-rows/","/api/demo-rows/index.frag.html","/api/demo-session","/api/demo-session/","/api/demo-session/index.frag.html","/api/demo-stats","/api/demo-stats/","/api/demo-stats/index.frag.html","/api/demo-team","/api/demo-team/","/api/demo-team/index.frag.html","/api/demo-upload","/api/demo-upload/","/api/demo-upload/index.frag.html","/api/demo-vendor","/api/demo-vendor/","/api/demo-vendor/index.frag.html","/api/demo-weather","/api/demo-weather/","/api/demo-weather/index.frag.html","/demos/client-members/__data.json","/demos/offline/me","/demos/offline/me/","/demos/offline/me/index.frag.html","/demos/page-data","/demos/page-data/","/demos/page-data/index.frag.html","/demos/persist","/demos/persist/","/demos/persist/index.frag.html","/demos/sign-in-elsewhere","/demos/sign-in-elsewhere/","/demos/sign-in-elsewhere/index.frag.html","/demos/signup","/demos/signup/","/demos/signup/index.frag.html","/demos/slow-report","/demos/slow-report/","/demos/slow-report/index.frag.html","/members","/members/","/members/index.frag.html","/server-demo","/server-demo/","/server-demo/index.frag.html"],"preferStatic":true}')
})

test('client tour: rendered in the browser, navigated without reloads, islands attached', async ({ page }) => {
  const documents: string[] = []
  page.on('request', (req) => { if (req.resourceType() === 'document') documents.push(new URL(req.url()).pathname) })
  await page.goto('/tour/1')
  await expect(page.locator('h1')).toHaveText('A shell arrives')
  await expect(page).toHaveTitle('Client tour, step 1 · clarusjs')
  await expect(page.locator('cl-island[c="theme-toggle"]')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => { (window as { __tour?: boolean }).__tour = true })

  await page.click('nav.tour a.next')
  await expect(page).toHaveURL(/\/tour\/2$/)
  await expect(page.locator('h1')).toHaveText('The router renders')
  // #1074: the page's head tags are in <head> once each, replacing the shell's, and none are left in the body
  expect(await page.locator('head meta[name="description"]').evaluateAll((m) => m.map((e) => e.getAttribute('content')))).toEqual(['A page rendered in the browser by the clarusjs router.'])
  await expect(page.locator('body cl-head, body meta')).toHaveCount(0)
  await page.click('nav.tour a.next')
  await expect(page.locator('h1')).toHaveText('No reload')
  await page.goBack()
  await expect(page.locator('h1')).toHaveText('The router renders')
  expect(await page.evaluate(() => (window as { __tour?: boolean }).__tour)).toBe(true) // same document all along
  expect(documents).toEqual(['/tour/1']) // one document request: the first shell
  await expect(page.locator('cl-island[c="theme-toggle"]')).toHaveAttribute('data-cl-ready', '')

  // Leaving the client routes is a normal page load: step 3's last link goes back to the guide.
  await page.click('nav.tour a.next')
  await expect(page.locator('h1')).toHaveText('No reload')
  await page.click('nav.tour a.next')
  await expect(page).toHaveURL(/\/guide\/client-routes\/?$/)
  await expect(page.locator('h1')).toHaveText('Client routes')
  expect(documents).toEqual(['/tour/1', '/guide/client-routes'])
  // A step that doesn't exist is a 404, as on any static host.
  expect((await page.goto('/tour/4'))?.status()).toBe(404)
})

test('client tour without JavaScript shows the shell message', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/tour/1')
  // Playwright's text locators skip <noscript>; innerText is what the visitor sees with scripting off.
  expect(await page.evaluate(() => document.body.innerText)).toContain('This page is rendered in the browser and needs JavaScript.')
  await context.close()
})

test("client tour: each step's shell carries its own title, description and social card, for unfurlers without JavaScript (#852)", async ({ request }) => {
  for (const step of [1, 2]) {
    const html = await (await request.get(`/tour/${step}`)).text()
    expect(html).toMatch(/^<!doctype html><html lang="en"/)
    expect(html).toContain(`<title>Client tour, step ${step} · clarusjs</title>`)
    expect(html).toContain('<meta name="description" content="A page rendered in the browser by the clarusjs router.">')
    expect(html).toContain(`<meta property="og:title" content="Client tour, step ${step}">`)
    expect(html).toContain(`<link rel="canonical" href="https://clarusjs.com/tour/${step}">`)
    expect(html).not.toContain('<h1') // the page itself is still rendered by the router
  }
})

test('fragment navigation: no reloads, title and sidebar follow, the theme toggle is kept, back works', async ({ page }) => {
  const documents: string[] = []
  page.on('request', (req) => { if (req.resourceType() === 'document') documents.push(new URL(req.url()).pathname) })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/guide/holes')
  const toggle = page.locator('[data-cl-persist="theme"] cl-island')
  await expect(toggle).toHaveAttribute('data-cl-ready', '')
  await toggle.locator('button').click() // the system's light → dark
  await page.evaluate(() => { (window as { __kept?: Element | null }).__kept = document.querySelector('[data-cl-persist="theme"] cl-island') })

  await page.locator('.td-sidebar a[href="/guide/lists"]').click()
  await expect(page).toHaveURL(/\/guide\/lists$/)
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect(page).toHaveTitle('Lists · clarusjs')
  await expect(page.locator('.td-sidebar a[aria-current="page"]')).toHaveText('Lists')
  // The same toggle element, still on dark.
  expect(await page.evaluate(() => (window as { __kept?: Element | null }).__kept === document.querySelector('[data-cl-persist="theme"] cl-island'))).toBe(true)
  await expect(toggle.locator('button')).toHaveAttribute('aria-pressed', 'true')

  // Islands on the new page attach: the package-manager tabs on Getting started.
  await page.locator('.td-sidebar a[href="/guide/getting-started"]').click()
  await expect(page.locator('h1')).toHaveText('Getting started')
  await expect(page.locator('cl-island[c="pm"]').first()).toHaveAttribute('data-cl-ready', '')

  await page.goBack()
  await expect(page.locator('h1')).toHaveText('Lists')
  await page.goForward()
  await expect(page.locator('h1')).toHaveText('Getting started')
  expect(documents).toEqual(['/guide/holes']) // one document for the whole visit
})

// #904 item 7: the page that arrives sets <html lang> and dir: its own lang, and no dir when it has none.
test('fragment navigation sets <html> lang and dir from the page that arrives', async ({ page }) => {
  const documents: string[] = []
  page.on('request', (req) => { if (req.resourceType() === 'document') documents.push(new URL(req.url()).pathname) })
  await page.goto('/guide/holes')
  await expect(page.locator('cl-island[c="search"]').first()).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => { document.documentElement.lang = 'xx'; document.documentElement.dir = 'rtl' })
  await page.locator('.td-sidebar a[href="/guide/lists"]').click()
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  expect(await page.evaluate(() => document.documentElement.dir)).toBe('')
  expect(documents).toEqual(['/guide/holes']) // by fragment, not a load
})

test('fragment navigation applies an arriving dir and clears lang when the page sets none', async ({ page }) => {
  const documents: string[] = []
  page.on('request', (req) => { if (req.resourceType() === 'document') documents.push(new URL(req.url()).pathname) })
  // The site has one language and direction, so the arriving fragment is rewritten: dir="rtl", no lang.
  await page.route('**/guide/lists/index.frag.html', async (route) => {
    const res = await route.fetch()
    await route.fulfill({ response: res, body: (await res.text()).replace('<html lang="en">', '<html dir="rtl">') })
  })
  await page.goto('/guide/holes')
  await expect(page.locator('cl-island[c="search"]').first()).toHaveAttribute('data-cl-ready', '')
  await page.locator('.td-sidebar a[href="/guide/lists"]').click()
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('')
  expect(documents).toEqual(['/guide/holes']) // by fragment, not a load
})

test('the build marks the site for GitHub Pages (.nojekyll, empty)', async () => {
  expect(readFileSync(resolve(import.meta.dirname, '../dist/client/.nojekyll'), 'utf8')).toBe('')
})

test('fragment navigation reaches server routes; client routes and failures load normally', async ({ page }) => {
  const documents: string[] = []
  page.on('request', (req) => { if (req.resourceType() === 'document') documents.push(new URL(req.url()).pathname) })
  await page.goto('/guide/rendering-modes')
  await page.locator('.td-content a[href="/server-demo"]').first().click() // the page's link (the sidebar's sits in a collapsed group)
  await expect(page.locator('h1')).toHaveText('Server demo')
  await expect(page.locator('#pill-html')).toHaveText(/^<span class="pill cl-c-pill-[a-z0-9]+">guest<\/span>$/) // rendered by the server for this request
  expect(documents).toEqual(['/guide/rendering-modes'])
  // A client route has no fragment: the browser loads it normally, then the router renders it.
  await page.goto('/guide/client-routes')
  await page.locator('a[href="/tour/1"]').click()
  await expect(page.locator('h1')).toHaveText('A shell arrives')
  expect(documents).toContain('/tour/1')
})

test('fragment navigation to a missing page with a #hash loads it normally (no stale page)', async ({ page }) => {
  const documents: string[] = []
  page.on('request', (req) => { if (req.resourceType() === 'document') documents.push(new URL(req.url()).pathname) })
  await page.goto('/guide/holes')
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => { (globalThis as { navigation?: { navigate(u: string): unknown } }).navigation!.navigate('/nope#details') })
  await expect(page).toHaveURL(/\/nope#details$/)
  await expect.poll(() => documents).toEqual(['/guide/holes', '/nope']) // the missing page was really loaded
  await expect(page.locator('h1')).toHaveText('Page not found') // the Holes page is gone; the 404 page loaded
})

test('#279: <style scoped>: the scope class; a parent styles a child component\'s top-level element, not its inside', async ({ page }) => {
  await page.goto('/guide/styles')
  const demo = page.locator('.scope-demo')
  await expect(demo).toHaveClass(/\bcl-c-scope-demo-[a-z0-9]+\b/)
  const color = (el: Element) => getComputedStyle(el).color
  expect(await demo.locator(':scope > p').evaluate(color)).toBe('rgb(11, 110, 112)') // the parent's own p
  const child = demo.locator('.scope-child')
  await expect(child).toHaveClass(/\bcl-c-scope-child-[a-z0-9]+\b/)
  expect(await child.evaluate((el) => getComputedStyle(el).borderLeftWidth)).toBe('3px') // the child's top-level element
  // class="framed" on the component tag lands on its top-level element, and the parent's .framed rule styles it.
  await expect(child).toHaveClass(/\bframed\b/)
  expect(await child.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('6px')
  // Inside the child, the parent's p rule doesn't apply, though the child has no <style> of its own.
  expect(await child.locator('p').evaluate(color)).not.toBe('rgb(11, 110, 112)')
})

test('#826: a component whose top-level element is a component styles that one\'s top-level element, not its inside', async ({ page }) => {
  await page.goto('/guide/styles')
  const root = page.locator('.scope-child.wrapped')
  await expect(root).toHaveClass(/\bcl-c-scope-child-[a-z0-9]+\b/)
  await expect(root).toHaveClass(/\bcl-c-scope-wrap-[a-z0-9]+-r\b/)
  await expect(root).toHaveCSS('border-left-style', 'dashed') // the wrapper's :scope
  await expect(root.locator('p').first()).not.toHaveCSS('text-decoration-line', 'underline') // its p rule stops at the child
  await expect(root.locator('p.wrap-note')).toHaveCSS('text-decoration-line', 'underline') // and reaches what it passes in
})

test('#807: in <style scoped>, a plain .class rule styles the component\'s own top-level element', async ({ page }) => {
  await page.goto('/guide/component-api-recipes')
  // api-badge.tscl: `.api-badge { display: inline-flex; … }`, the class of its root, written without :scope
  const badge = page.locator('.api-badge').first()
  await expect(badge).toHaveCSS('display', 'inline-flex')
  await expect(badge).toHaveCSS('border-top-style', 'solid')
})

test('component styles: scoped with @scope, from one stylesheet, not leaking', async ({ page }) => {
  await page.goto('/guide/state')
  const warning = page.locator('aside.td-callout.warning')
  await expect(warning).toHaveClass(/\bcl-c-callout-[a-z0-9]+\b/)
  expect(await warning.evaluate((el) => getComputedStyle(el).borderLeftColor)).toBe('rgb(201, 138, 18)')
  expect(await warning.locator('p').last().evaluate((el) => getComputedStyle(el).marginBottom)).toBe('0px')
  // The callout's p:last-child rule stays inside callouts.
  const outside = await page.evaluate(() => {
    const div = document.createElement('div')
    div.innerHTML = '<p>outside</p>'
    document.querySelector('main')!.append(div)
    return getComputedStyle(div.firstElementChild!).marginBottom
  })
  expect(outside).toBe('16px')
  const sheets = await page.locator('link[rel="stylesheet"]').evaluateAll((links) => links.map((l) => l.getAttribute('href')))
  expect(sheets.some((h) => /\/assets\/cl-styles-.+\.css$/.test(h!))).toBe(true)
})

test('component styles reach components rendered inside islands', async ({ page }) => {
  await page.goto('/')
  const pill = page.locator('cl-island[c="todo"] .pill').first()
  await expect(pill).toBeVisible()
  expect(await pill.evaluate((el) => getComputedStyle(el).borderRadius)).toBe('999px')
})

test('no theme flash: the saved theme is on <html> before any module script runs', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('clarusjs-theme', 'dark') } catch {} })
  await page.route('**/assets/**/*.js', (route) => route.abort()) // no island, loader or navigation code at all
  await page.goto('/guide/holes')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe('rgb(251, 252, 252)')
})

test('the saved theme survives fragment navigation and client routes (the router runs inline head scripts)', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('clarusjs-theme', 'dark') } catch {} })
  await page.goto('/guide/holes')
  await page.locator('.td-sidebar a[href="/guide/lists"]').click()
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  // On a client route, block the theme toggle's own code: only the page's inline head script can set the theme.
  await page.route('**/theme-toggle-*.js', (route) => route.abort())
  await page.goto('/tour/1')
  await expect(page.locator('h1')).toHaveText('A shell arrives')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('the theme and site stylesheets go through Vite: imported by the layouts, hashed, linked before the component styles', async ({ page }) => {
  const response = await page.goto('/guide/styles')
  expect(response?.status()).toBe(200)
  const hrefs = await page.locator('head link[rel="stylesheet"]').evaluateAll((links) => links.map((l) => l.getAttribute('href')!))
  expect(hrefs[0]).toMatch(/^\/assets\/.*theme-[\w-]+\.css$/) // @clarusjs/theme-docs, imported by its layout
  expect(hrefs[1]).toMatch(/^\/assets\/.*docs-[\w-]+\.css$/) // this site's own, after the theme so it can override
  expect(hrefs[2]).toMatch(/^\/assets\/cl-styles-[\w-]+\.css$/)
  expect((await page.request.get('/docs.css')).status()).toBe(404) // no longer a raw public file
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.td-site-header')!).borderBottomStyle)).toBe('solid')
})

test('#1125: every page is one document, <html> first and every stylesheet in <head> (the layout guide\'s rule)', async ({ page }) => {
  const wrong: string[] = []
  for (const path of sitemapPaths()) {
    const html = await (await page.request.get(path)).text()
    const head = html.search(/<\/head>/i)
    if (!/^\s*<!doctype html>\s*<html[\s>]/i.test(html)) wrong.push(`${path}: content before <html>`)
    else if ([...html.matchAll(/<link rel="stylesheet"/gi)].some((m) => m.index! > head)) wrong.push(`${path}: a stylesheet after </head>`)
  }
  expect(wrong).toEqual([])
  // As the browser parses it: no stylesheet moved into <body>.
  await page.goto('/guide/layouts')
  expect(await page.locator('head link[rel="stylesheet"]').count()).toBeGreaterThan(0)
  expect(await page.locator('body link[rel="stylesheet"]').count()).toBe(0)
})

test('last updated: each page shows the last commit date of its source file from git, skipping .git-blame-ignore-revs (#2132)', async ({ page }) => {
  const { execFileSync } = await import('node:child_process')
  const ignored = readFileSync(resolve(import.meta.dirname, '../../../.git-blame-ignore-revs'), 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean)
  for (const [path, file] of [['/guide/lists', 'guide/lists.md'], ['/guide/verbatim', 'guide/verbatim.tscl']]) {
    const log = execFileSync('git', ['log', '--format=%H %ct', '--', file], { cwd: resolve(import.meta.dirname, '../src/pages'), encoding: 'utf8' }).trim().split('\n')
    const seconds = Number(log.map((line) => line.split(' ')).find(([hash]) => !ignored.some((rev) => hash!.startsWith(rev)))![1])
    await page.goto(path)
    const time = page.locator('.td-page-footer p.td-updated time')
    await expect(time, path).toHaveAttribute('datetime', new Date(seconds * 1000).toISOString())
    await expect(time, path).toHaveText(new Date(seconds * 1000).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }))
  }
})

test('search: Ctrl+K opens a modal, results load from small index files, arrows and Enter open one, Escape closes', async ({ page }) => {
  const fetched: string[] = []
  const documents: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/search/')) fetched.push(new URL(r.url()).pathname)
    if (r.resourceType() === 'document') documents.push(new URL(r.url()).pathname)
  })
  await page.goto('/guide/holes')
  const dialog = page.locator('dialog.td-search-dialog')
  await expect(dialog).not.toBeVisible()
  await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
  await page.keyboard.press('Control+k')
  await expect(dialog).toBeVisible()
  const input = dialog.getByRole('combobox', { name: 'Search the docs' })
  await expect(input).toBeFocused()
  await input.fill('fragment navig')
  const options = dialog.getByRole('option')
  await expect(options.first()).toContainText('Fragment navigation')
  await expect(dialog.getByRole('status')).toHaveText(/^\d+ results?$/)
  // Only the term files for the words typed and the section files for the results: never the whole index.
  expect(fetched.every((p) => /^\/search\/(t-(fr|na)|s-\d+)\.json$/.test(p))).toBe(true)
  await input.press('ArrowDown')
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true')
  await expect(input).toHaveAttribute('aria-activedescendant', 'td_search-result-1')
  await input.press('ArrowUp')
  const href = await options.first().getAttribute('href')
  await input.press('Enter')
  await expect(page).toHaveURL(new RegExp(href!.replace(/[.?#]/g, '\\$&') + '$'))
  await expect(dialog).not.toBeVisible()
  // The URL commits before the new page is swapped in: wait for it, then search again.
  await expect(page.locator('h1')).not.toHaveText('Holes')
  expect(documents).toEqual(['/guide/holes']) // Enter navigates with navigate(): a fragment swap, not a page load
  // "/" opens it too (outside a text field); Escape closes it and focus goes back to the page.
  await page.keyboard.press('/')
  await expect(dialog).toBeVisible()
  await page.keyboard.type('zzqqxx')
  await expect(dialog.getByRole('status')).toHaveText('No results for "zzqqxx"')
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  // The header's button opens the same dialog (at every width); while it's open, the page behind is inert
  // (focus stays inside).
  await page.locator('.td-site-header .td-search-button').click()
  await expect(dialog).toBeVisible()
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab')
  expect(await page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true)
  expect((await (await axe(page)).include('dialog.td-search-dialog').analyze()).violations).toEqual([])
})

test('#916: search results pass axe: each result is the option itself, not a link inside one', async ({ page }) => {
  await page.goto('/guide/holes')
  await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
  await page.keyboard.press('Control+k')
  const dialog = page.locator('dialog.td-search-dialog')
  await dialog.getByRole('combobox', { name: 'Search the docs' }).fill('fragment navig')
  await expect(dialog.getByRole('option').first()).toContainText('Fragment navigation')
  expect((await (await axe(page)).include('dialog.td-search-dialog').analyze()).violations).toEqual([])
})

test('#916: an in-page jump puts its heading below the sticky header, not under it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/guide/islands#cleaning-up')
  const header = (await page.locator('header.td-site-header').boundingBox())!
  const heading = (await page.locator('#cleaning-up').boundingBox())!
  expect(heading.y).toBeGreaterThanOrEqual(header.y + header.height)
  expect(heading.y + heading.height).toBeLessThanOrEqual(800 / 2) // and it was jumped to: near the top, not left below
})

test('#916: on a short screen (a landscape phone) the headers and the lesson bar scroll with the page', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  // A docs page: scrolled, its header has gone; a jump still lands its heading at the top, in view.
  await page.goto('/guide/islands#cleaning-up')
  expect((await page.locator('header.td-site-header').boundingBox())!.y).toBeLessThan(0)
  const heading = (await page.locator('#cleaning-up').boundingBox())!
  expect(heading.y).toBeGreaterThanOrEqual(0)
  expect(heading.y + heading.height).toBeLessThanOrEqual(390 / 2)
  // A lesson: the bar is after the lesson, not over it, and the lesson header scrolls away.
  await page.goto('/learn/first-page')
  const bar = page.locator('.td-lesson-bar')
  await expect(bar).toBeVisible()
  expect((await bar.boundingBox())!.y).toBeGreaterThanOrEqual(390)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  expect((await page.locator('.td-lesson-header').boundingBox())!.y).toBeLessThan(0)
  await expect(bar).toBeInViewport()
  // A taller screen keeps them in place.
  await page.setViewportSize({ width: 844, height: 800 })
  await expect(page.locator('.td-lesson-header')).toBeInViewport()
  expect((await bar.boundingBox())!.y + (await bar.boundingBox())!.height).toBeCloseTo(800, 0)
})

test('review #1471: on a short, narrow screen the step segments stay on the lesson header\'s bottom edge', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 400 })
  await page.goto('/learn/first-page')
  const header = (await page.locator('.td-lesson-header').boundingBox())!
  const segments = (await page.locator('.td-lesson-header .td-segments').boundingBox())!
  expect(Math.abs(segments.y + segments.height / 2 - (header.y + header.height))).toBeLessThanOrEqual(2) // its border: 1px
})

test('review #1471: without color-mix() an error or warning line keeps a faint tint, not a solid fill', async ({ page }) => {
  await page.goto('/docs-sites/code-blocks')
  // A browser without color-mix() skips the @supports blocks: drop them, as it would.
  await page.evaluate(() => {
    const walk = (parent: { cssRules: CSSRuleList; deleteRule(index: number): void }) => {
      for (let k = parent.cssRules.length - 1; k >= 0; k--) {
        const rule = parent.cssRules[k]!
        if (rule instanceof CSSSupportsRule && rule.conditionText.includes('color-mix')) parent.deleteRule(k)
        else if ('cssRules' in rule) walk(rule as CSSGroupingRule)
      }
    }
    for (const sheet of document.styleSheets) walk(sheet)
  })
  for (const kind of ['error', 'warning']) {
    const bg = await page.locator(`.shiki .line.highlighted.${kind}`).first().evaluate((el) => getComputedStyle(el).backgroundColor)
    const alpha = bg.match(/[\d.]+/g)!.map(Number)[3] ?? 1 // rgb(r, g, b) is opaque
    expect(alpha, `${kind}: ${bg}`).toBeLessThan(0.2)
  }
})

test('#916: inline code wraps at 320px instead of widening the page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/guide/routing')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  // Only what would overflow breaks: at 375px the file names in the routes table stay whole (the table scrolls).
  await page.setViewportSize({ width: 375, height: 800 })
  const lines = await page.locator('.td-content table code').evaluateAll((codes) => codes.map((c) => c.getClientRects().length))
  expect(lines.length).toBeGreaterThan(0)
  expect(lines.every((n) => n === 1)).toBe(true)
})

test('table code wraps by default; --table-code-wrap: nowrap keeps it on one line site-wide, and a td-nowrap wrapper for one table', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/docs-sites/customizing')
  const lines = () => page.evaluate(() => {
    const cell = '<table style="width: 120px"><tr><td><code>a long value with spaces</code></td></tr></table>'
    const main = document.querySelector('.td-content')!
    main.insertAdjacentHTML('beforeend', `<div id="plain">${cell}</div><div id="one" class="td-nowrap">${cell}</div>`)
    const count = (id: string) => document.querySelector(`#${id} code`)!.getClientRects().length
    const out = { plain: count('plain'), one: count('one') }
    document.getElementById('plain')!.remove(); document.getElementById('one')!.remove()
    return out
  })
  const before = await lines()
  expect(before.plain).toBeGreaterThan(1)
  expect(before.one).toBe(1)
  await page.addStyleTag({ content: ':root { --table-code-wrap: nowrap; }' })
  expect((await lines()).plain).toBe(1)
})

test('#1169: a Markdown table fills the column as a table; its wrapper scrolls it on a phone and takes focus', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/docs-sites/customizing') // its token tables are Markdown
  const wrap = page.locator('.td-content .table-wrap').first()
  const table = wrap.locator('> table')
  expect(await table.evaluate((t) => getComputedStyle(t).display)).toBe('table')
  // width: 100% holds now: a site's frame on the table spans the column, not just its columns
  expect(await table.evaluate((t) => Math.round(t.getBoundingClientRect().width))).toBe(await wrap.evaluate((w) => w.clientWidth))
  // On a phone the wide one scrolls inside its wrapper, not the page, and its wrapper takes focus
  await page.setViewportSize({ width: 375, height: 800 })
  const wraps = page.locator('.td-content .table-wrap')
  const scrolling = await wraps.evaluateAll((ws) => ws.findIndex((w) => w.scrollWidth > w.clientWidth))
  expect(scrolling).toBeGreaterThanOrEqual(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await wraps.nth(scrolling).focus()
  await expect(wraps.nth(scrolling)).toBeFocused()
})

test('#916: a <summary> gets the focus ring, like links and buttons', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 })
  await page.goto('/guide/routing')
  const summary = page.locator('.td-toc-inline > summary')
  await summary.focus()
  const ring = await summary.evaluate((el) => ({ visible: el.matches(':focus-visible'), style: getComputedStyle(el).outlineStyle, width: getComputedStyle(el).outlineWidth }))
  expect(ring).toEqual({ visible: true, style: 'solid', width: '2px' })
})

// #916·9d: a field, a select and a tab in a page get the same ring, not the browser's thin one (weak in dark mode)
test('#916: fields, selects and tabs get the focus ring too', async ({ page }) => {
  await page.goto('/guide/routing')
  await page.locator('main').evaluate((m) => m.insertAdjacentHTML('beforeend', '<input id="f-input"><select id="f-select"><option>a</option></select><textarea id="f-area"></textarea><div id="f-tab" role="tab" tabindex="0">Tab</div>'))
  for (const id of ['f-input', 'f-select', 'f-area', 'f-tab']) {
    await page.keyboard.press('Tab') // keyboard modality, so :focus-visible matches on each
    const el = page.locator(`#${id}`)
    await el.focus()
    const ring = await el.evaluate((e) => ({ visible: e.matches(':focus-visible'), style: getComputedStyle(e).outlineStyle, width: getComputedStyle(e).outlineWidth }))
    expect(ring, id).toEqual({ visible: true, style: 'solid', width: '2px' })
  }
})

test("#916: the inline contents' links are 24px targets, the first one too (it sits right under the summary)", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 })
  await page.goto('/guide/routing')
  await page.locator('.td-toc-inline > summary').click()
  const heights = await page.locator('.td-toc-inline a').evaluateAll((links) => links.map((a) => a.getBoundingClientRect().height))
  expect(heights.length).toBeGreaterThan(1)
  for (const h of heights) expect(h).toBeGreaterThanOrEqual(24)
})

// #1728: a long block shown full screen, for reading or presenting: it fills the window and scrolls both ways inside
// it; the page behind doesn't scroll; Esc or the button puts it back
test('#1728: a code block can be shown full screen, scrolling inside the window', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 800, height: 600 })
  await page.goto('/reference/server')
  const block = page.locator('.code-block').filter({ has: page.locator('code > .line:nth-child(10)'), visible: true }).first()
  const full = block.getByRole('button', { name: /^Show .+ full screen$/ })
  // only long blocks have it (from 10 lines): a one-line command doesn't
  await expect(page.locator('.code-block').filter({ hasNot: page.locator('code > .line:nth-child(10)') }).first().locator('.td-full-button')).toBeHidden()
  await expect(full).toHaveText('Full screen')
  await full.click()
  // open, the button says what it does now
  const exit = block.getByRole('button', { name: 'Exit full screen' })
  await expect(exit).toHaveText('Exit full screen')
  await expect(full).toHaveCount(0)
  expect(await block.boundingBox()).toEqual({ x: 0, y: 0, width: 800, height: 600 })
  // a bar at the bottom: what the block is, its length, and the keys
  const bar = block.locator('.td-full-bar')
  const lines = await block.locator('code > .line').count()
  await expect(bar).toBeVisible()
  await expect(bar).toContainText(`${lines} lines`)
  await expect(bar.locator('kbd')).toHaveText(['Esc', 'C'])
  expect((await bar.boundingBox())!.y + (await bar.boundingBox())!.height).toBeCloseTo(600, 0)
  // nothing covers it (the line numbers stop above it)
  expect(await bar.locator('.td-full-what').evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + 2, r.top + r.height / 2)) })).toBe(true)
  // C copies (nothing selected), and Copy says so
  await page.keyboard.press('c')
  await expect(block.locator('.td-copy')).toHaveText('Copied')
  const pre = block.locator('pre')
  expect(await pre.evaluate((el) => getComputedStyle(el).overflow)).toBe('auto')
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('hidden')
  await page.keyboard.press('Escape')
  await expect(full).toHaveText('Full screen')
  expect((await block.boundingBox())!.width).toBeLessThan(800)
  await expect(bar).toBeHidden()
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden')
  await full.click()
  await exit.click()
  await expect(full).toHaveText('Full screen')
})

// #1728 review: line numbers scroll with the code; a block of a scrolling code group (sticky, 100cqi there) fills the window too
test('#1728: full screen keeps line numbers beside their lines, and covers a scrolling group\'s block', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 200 })
  await page.goto('/reference/server')
  const block = page.locator('.code-block').filter({ has: page.locator('code > .line:nth-child(13)'), visible: true }).filter({ has: page.locator('.line-numbers-column') }).first()
  await block.getByRole('button', { name: /^Show .+ full screen$/ }).click()
  // the code starts after the numbers, not under them; a long line scrolls sideways
  const gutter = await block.locator('.line-numbers-column').evaluate((el) => el.getBoundingClientRect().right)
  expect(await block.locator('code').evaluate((el) => el.getBoundingClientRect().left)).toBeGreaterThanOrEqual(gutter)
  await block.locator('code > .line').first().evaluate((el) => el.append('x'.repeat(400)))
  expect(await block.locator('pre').evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX)).toBe('auto')
  await block.locator('pre').evaluate((el) => { el.scrollTop = 60 })
  await expect.poll(() => block.locator('.line-numbers-column').evaluate((el) => el.scrollTop)).toBe(60)
  await page.keyboard.press('Escape')
  expect(await block.locator('.line-numbers-column').evaluate((el) => el.scrollTop)).toBe(0)

  await page.goto('/docs-sites/code-blocks')
  const grouped = page.locator('.code-group.scroll > .code-block').first()
  await grouped.evaluate((el) => el.classList.add('td-full'))
  expect(await grouped.boundingBox()).toEqual({ x: 0, y: 0, width: 800, height: 200 })
})

test('#916: copy buttons are named by their block, and "Copied" is announced politely', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/guide/getting-started')
  const block = page.locator('.code-block').filter({ has: page.locator('.code-title', { hasText: 'vite.config.ts' }) })
  const button = block.getByRole('button', { name: 'Copy code: vite.config.ts' })
  await expect(button).toBeVisible()
  // An untitled block is named by its language.
  await expect(page.locator('.code-block.language-sh').first().locator('button.td-copy')).toHaveAccessibleName('Copy code: sh')
  await button.click()
  await expect(block.getByRole('status')).toHaveText('Copied')
  await expect(button).toHaveAccessibleName('Copy code: vite.config.ts') // the name stays; the region speaks
})

test('search: the focused input draws one indicator, its field\'s accent ring (#1984), not a square ring inside the rounded field', async ({ page }) => {
  await page.goto('/guide/holes')
  await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
  await page.keyboard.press('Control+k')
  const input = page.locator('dialog.td-search-dialog').getByRole('combobox', { name: 'Search the docs' })
  await input.click()
  await expect(input).toBeFocused()
  const style = await input.evaluate((el) => {
    const s = { outlineStyle: getComputedStyle(el).outlineStyle, inputShadow: getComputedStyle(el).boxShadow, boxShadow: getComputedStyle(el.closest('.td-search-field')!).boxShadow }
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
    return { outline: s.outlineStyle, inputShadow: s.inputShadow, shadow: s.boxShadow, accent: (() => { const p = document.createElement('p'); p.style.color = accent; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c })() }
  })
  expect(style.outline).toBe('none')
  expect(style.inputShadow).toBe('none') // no second ring on the input itself
  expect(style.shadow).toContain(style.accent)
})

test('attach="visible": an island attaches once it scrolls into view, in a real browser (its <cl-island> has no box)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 400 })
  await page.goto('/guide/lazy-attach')
  const island = page.locator('#visible-demo cl-island')
  await expect(island).toHaveAttribute('a', 'visible')
  expect((await page.locator('#visible-demo').boundingBox())!.y).toBeGreaterThan(400) // below the fold
  await expect(island).not.toHaveAttribute('data-cl-ready', '')
  await page.locator('#visible-demo').scrollIntoViewIfNeeded()
  await expect(island).toHaveAttribute('data-cl-ready', '')
  await page.locator('#visible-demo button').click()
  await expect(page.locator('#visible-demo button')).toContainText('Clicked 1 times')
})

test('history.pushState and replaceState belong to the page: the router never turns them into a page load', async ({ page }) => {
  await page.goto('/guide/holes')
  await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
  const fragments: string[] = []
  page.on('request', (r) => { if (/\.frag\.html|__data\.json/.test(r.url())) fragments.push(r.url()) })
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('h1')!.focus()
    history.replaceState(null, '', '#escaping')
    history.pushState(null, '', '/guide/holes?tab=2')
  })
  await page.waitForTimeout(500)
  expect(fragments).toEqual([])
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('H1')
})

test('client tour: arrow keys move between steps with navigate(), rendered by the router', async ({ page }) => {
  const documents: string[] = []
  page.on('request', (r) => { if (r.resourceType() === 'document') documents.push(new URL(r.url()).pathname) })
  await page.goto('/tour/1')
  await expect(page.locator('cl-island[c="tour-keys"]')).toHaveAttribute('data-cl-ready', '')
  await page.keyboard.press('ArrowRight')
  await expect(page).toHaveURL(/\/tour\/2$/)
  await expect(page.locator('h1')).toHaveText('The router renders')
  await expect(page.locator('cl-island[c="tour-keys"]')).toHaveAttribute('data-cl-ready', '')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('h1')).toHaveText('A shell arrives')
  await page.keyboard.press('ArrowLeft') // no step before the first
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/\/tour\/1$/)
  expect(documents).toEqual(['/tour/1'])
})

test('navigation hooks: beforeNavigate cancels a link click, navigate() leaves anyway, and the hook goes with its island', async ({ page }) => {
  await page.goto('/guide/navigation')
  await expect(page.locator('cl-island[c="leave-guard"]')).toHaveAttribute('data-cl-ready', '')
  await page.locator('#leave-note').fill('draft')
  await page.locator('.td-sidebar a[href="/guide/lists"]').click()
  await expect(page.getByRole('alert')).toContainText('unsaved note')
  await expect(page).toHaveURL(/\/guide\/navigation$/) // cancelled: still here
  await page.getByRole('button', { name: 'Leave anyway' }).click()
  await expect(page.locator('h1')).toHaveText('Lists')
  // The island was swapped out with its page: its hook no longer stops anything.
  await page.locator('.td-sidebar a[href="/guide/holes"]').click()
  await expect(page.locator('h1')).toHaveText('Holes')
})

test('transitions: <html data-cl-navigating> shows the phase while a fragment loads, and is gone after', async ({ page }) => {
  await page.route('**/guide/lists/index.frag.html', async (route) => { await new Promise((done) => setTimeout(done, 600)); await route.continue() })
  await page.goto('/guide/holes')
  await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
  await page.locator('.td-sidebar a[href="/guide/lists"]').click()
  await expect(page.locator('html')).toHaveAttribute('data-cl-navigating', 'loading')
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect(page.locator('html')).not.toHaveAttribute('data-cl-navigating')
})

// The loading bar (theme-docs) shows only once a page change has taken 150 ms: a fast one never flashes it, with
// reduced motion too (no growing bar there, but the same delay).
test('transitions: the loading bar stays hidden for the first 150 ms of a page change, with or without reduced motion', async ({ page }) => {
  await page.route('**/guide/lists/index.frag.html', async (route) => { await new Promise((done) => setTimeout(done, 600)); await route.continue() })
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion })
    await page.goto('/guide/holes')
    await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
    // The bar as it is when the page change starts (same task), and 300 ms later.
    const bar = page.evaluate(() => new Promise<string[]>((done) => {
      const look = () => { const s = getComputedStyle(document.documentElement, '::before'); return `${s.opacity} ${s.transform}` }
      new MutationObserver((_, o) => { o.disconnect(); const first = look(); setTimeout(() => done([first, look()]), 300) })
        .observe(document.documentElement, { attributeFilter: ['data-cl-navigating'] })
    }))
    await page.locator('.td-sidebar a[href="/guide/lists"]').click()
    const [start, later] = await bar
    if (reducedMotion == 'reduce') expect([start, later]).toEqual(['0 matrix(1, 0, 0, 1, 0, 0)', '0.6 matrix(1, 0, 0, 1, 0, 0)'])
    else expect(start).toBe('1 matrix(0, 0, 0, 1, 0, 0)'), expect(later).not.toBe(start) // grows from nothing
    await expect(page.locator('h1')).toHaveText('Lists')
  }
})

// The next page's islands start loading as soon as its fragment arrives, while the page change waits (stylesheets,
// beforeSwap, the view transition): not once it's in. Held here by the swap demo's 0.8 s beforeSwap.
test('navigation: the next page\'s island chunks are requested before it swaps in', async ({ page }) => {
  const lists = await (await page.request.get('/guide/lists/')).text()
  const chunk = /<cl-island c="nested-rows" src="([^"]+)"/.exec(lists)![1]!
  await page.goto('/guide/navigation')
  const demo = page.locator('cl-island[c="swap-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  await demo.getByRole('checkbox').check()
  let fetched = 0
  page.on('request', (req) => { if (new URL(req.url()).pathname === chunk) fetched++ })
  const requested = page.waitForRequest((req) => new URL(req.url()).pathname === chunk)
  await page.locator('.td-sidebar a[href="/guide/lists"]').click()
  await requested
  await expect(page.locator('h1')).toHaveText('Navigation') // still held by beforeSwap
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect(page.locator('cl-island[c="nested-rows"]')).toHaveAttribute('data-cl-ready', '')
  expect(fetched).toBe(1) // the loader's own import found it in the module map
})

test('transitions: beforeSwap holds the page change, the navigating store shows the phase, the client router too', async ({ page }) => {
  await page.goto('/guide/navigation')
  const demo = page.locator('cl-island[c="swap-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  await expect(demo.locator('.swap-status')).toHaveText('Idle')
  await demo.getByRole('checkbox').check()
  await page.locator('.td-sidebar a[href="/guide/lists"]').click()
  await expect(demo.locator('.swap-status')).toHaveText('Going to /guide/lists: swapping')
  await expect(page.locator('html')).toHaveAttribute('data-cl-navigating', 'swapping')
  await expect(page.locator('h1')).toHaveText('Navigation') // held by beforeSwap
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect(page.locator('html')).not.toHaveAttribute('data-cl-navigating')
  // Client routes go through the same steps.
  await page.route('**/tour/2/__data.json', async (route) => { await new Promise((done) => setTimeout(done, 600)); await route.continue() })
  await page.goto('/tour/1')
  await expect(page.locator('cl-island[c="tour-keys"]')).toHaveAttribute('data-cl-ready', '')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('html')).toHaveAttribute('data-cl-navigating', 'loading')
  await expect(page.locator('h1')).toHaveText('The router renders')
  await expect(page.locator('html')).not.toHaveAttribute('data-cl-navigating')
})

// #1043: a client route's data names its build. After a deploy, the open page's render modules are the old build's:
// a navigation to data from another build loads the page normally (a window marker doesn't survive), and the same
// build's data swaps in place (it does).
test('#1043: a client-route navigation to data from another deploy loads the page normally', async ({ page }) => {
  const go = async () => {
    await page.goto('/tour/1')
    await expect(page.locator('cl-island[c="tour-keys"]')).toHaveAttribute('data-cl-ready', '')
    await page.evaluate(() => { (window as { __stay?: number }).__stay = 1 })
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('h1')).toHaveText('The router renders')
    return page.evaluate(() => (window as { __stay?: number }).__stay)
  }
  expect(await go()).toBe(1) // same build: swapped in place
  await page.route('**/tour/2/__data.json', async (route) => {
    const res = await route.fetch()
    const body = await res.text()
    expect(body).toMatch(/^\["[\w-]{12}",/)
    await route.fulfill({ response: res, body: body.replace(/^\["[\w-]{12}"/, '["otherbuild00"') })
  })
  expect(await go()).toBeUndefined() // another build: loaded normally
  expect(page.url()).toMatch(/\/tour\/2\/?$/)
})

// A Markdown image (![alt](src): no width or height) wider than the column fits it, keeping its aspect ratio, on a
// desktop and a phone; the page never scrolls sideways.
test('a wide image in a docs page fits the content column', async ({ page }) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/guide/lists')
    const box = await page.evaluate(async () => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="600"><rect width="2400" height="600" fill="teal"/></svg>`
      const p = document.createElement('p')
      const img = Object.assign(document.createElement('img'), { alt: 'wide', src: `data:image/svg+xml,${encodeURIComponent(svg)}` })
      p.append(img)
      document.querySelector('.td-content h2')!.before(p)
      await img.decode()
      const content = document.querySelector('.td-content')!.getBoundingClientRect()
      const r = img.getBoundingClientRect()
      return { right: r.right, contentRight: content.right, ratio: r.width / r.height, scroll: document.documentElement.scrollWidth - innerWidth }
    })
    expect(box.right, `${width}px`).toBeLessThanOrEqual(box.contentRight + 0.5)
    expect(box.ratio).toBeCloseTo(4, 1)
    expect(box.scroll, `${width}px`).toBeLessThanOrEqual(0)
  }
  // #1881 review: an image given only a height keeps it; a canvas sized in CSS isn't squeezed (it isn't limited).
  const sized = await page.evaluate(async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="teal"/></svg>`
    const img = Object.assign(document.createElement('img'), { alt: '', height: 40, src: `data:image/svg+xml,${encodeURIComponent(svg)}` })
    const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 600 })
    canvas.style.cssText = 'width: 1200px; height: 600px'
    document.querySelector('.td-content h2')!.before(img, canvas)
    await img.decode()
    const i = img.getBoundingClientRect(), c = canvas.getBoundingClientRect()
    return { imgHeight: i.height, canvasRatio: c.width / c.height }
  })
  expect(sized.imgHeight).toBe(40)
  expect(sized.canvasRatio).toBeCloseTo(2, 1)
})

test('#1354: "Playground" is one page (/repl); the server demo is /server-demo', async ({ page }) => {
  await page.goto('/')
  const links = await page.locator('header nav a', { hasText: 'Playground' }).evaluateAll((as) => as.map((a) => a.getAttribute('href')))
  expect(links.length).toBeGreaterThan(0)
  expect(new Set(links)).toEqual(new Set(['/repl']))
  await page.goto('/server-demo')
  await expect(page.locator('h1')).toHaveText('Server demo')
})

// The site has no static redirects any more (its old paths are gone): those are covered by test/vite/redirects.test.ts.
test('redirects: a server page\'s load() redirects', async ({ page, request }) => {
  // The playground (a server page) sends a name of only spaces to the plain page.
  const res = await request.get('/server-demo?name=%20%20', { maxRedirects: 0 })
  expect([res.status(), res.headers().location]).toEqual([303, '/server-demo'])
  await page.goto('/server-demo?name=%20%20')
  await expect(page).toHaveURL(/\/server-demo$/)
  // Fragment navigation that hits the redirect loads the page normally, so the address bar shows where it landed.
  await page.goto('/guide/holes')
  await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => { const a = document.createElement('a'); a.href = '/server-demo?name=%20'; a.id = 'to-playground'; a.textContent = 'go'; document.querySelector('main')!.append(a) })
  await page.locator('#to-playground').click()
  await expect(page).toHaveURL(/\/server-demo$/)
  await expect(page.locator('h1')).toHaveText('Server demo')
})

test('abort: the URL is held while a page loads; Stop cancels its request and leaves page and URL as they were', async ({ page }) => {
  let release = () => {}
  await page.route('**/guide/lists/index.frag.html', async (route) => { await new Promise<void>((done) => { release = done }); await route.continue().catch(() => {}) })
  const failed: string[] = []
  page.on('requestfailed', (r) => failed.push(new URL(r.url()).pathname))
  await page.goto('/guide/navigation')
  const demo = page.locator('cl-island[c="swap-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  await page.locator('.td-sidebar a[href="/guide/lists"]').click()
  await expect(page.locator('html')).toHaveAttribute('data-cl-navigating', 'loading')
  await expect(page).toHaveURL(/\/guide\/navigation$/) // held: not committed while loading
  await demo.getByRole('button', { name: 'Stop' }).click()
  await expect(page.locator('html')).not.toHaveAttribute('data-cl-navigating')
  release()
  await expect(page).toHaveURL(/\/guide\/navigation$/)
  await expect(page.locator('h1')).toHaveText('Navigation')
  await expect.poll(() => failed).toContain('/guide/lists/index.frag.html') // the request was cancelled
  // The next navigation works as usual, and its URL changes once the page is in.
  await page.locator('.td-sidebar a[href="/guide/holes"]').click()
  await expect(page.locator('h1')).toHaveText('Holes')
  await expect(page).toHaveURL(/\/guide\/holes$/)
})

test('error pages: the 500 page renders at /500 and as 500.html, with links that work from the site root', async ({ page }) => {
  const { readFileSync } = await import('node:fs')
  expect(readFileSync(new URL('../dist/client/500.html', import.meta.url), 'utf8')).toContain('Something went wrong')
  await page.goto('/500')
  await expect(page.locator('h1')).toHaveText('Something went wrong')
  await expect(page.locator('.td-lead')).toContainText('error 500')
  await page.getByRole('link', { name: 'Get started' }).first().click()
  await expect(page).toHaveURL(/\/guide\/getting-started$/)
})

test('client routes: a first render that fails shows the site\'s 500 or 404 page, at the same URL, with its islands', async ({ page }) => {
  await page.route('**/tour/2/__data.json', (route) => route.fulfill({ status: 500, body: 'down' }))
  await page.goto('/tour/2')
  await expect(page.locator('h1')).toHaveText('Something went wrong')
  await expect(page).toHaveURL(/\/tour\/2$/)
  await expect(page.locator('cl-island[c="theme-toggle"]')).toHaveAttribute('data-cl-ready', '')
  await expect(page.locator('.td-site-header')).toBeVisible() // styled: the shell links the error pages' stylesheets
  expect(await page.locator('.td-site-header').evaluate((el) => getComputedStyle(el).position)).toBe('sticky')
  await page.route('**/tour/3/__data.json', (route) => route.fulfill({ status: 404, body: 'gone' }))
  await page.goto('/tour/3')
  await expect(page.locator('h1')).toHaveText('Page not found')
})

test('view transitions: a page change runs inside document.startViewTransition, then the new page shows', async ({ page }) => {
  await page.goto('/guide/holes')
  await expect(page.locator('cl-island[c="view-transitions"]')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document)
    ;(window as { __vt?: number }).__vt = 0
    document.startViewTransition = ((update: () => Promise<void>) => { (window as { __vt?: number }).__vt!++; return start(update) }) as typeof document.startViewTransition
  })
  await page.locator('.td-sidebar a[href="/guide/lists"]').click()
  await expect(page.locator('h1')).toHaveText('Lists')
  expect(await page.evaluate(() => (window as { __vt?: number }).__vt)).toBe(1)
  await expect(page.locator('cl-island[c="view-transitions"]')).toHaveAttribute('data-cl-ready', '') // kept across swaps
})

test('view transitions demo: the named card is on both pages, larger on the second, and the page change runs as a view transition', async ({ page }) => {
  await page.goto('/demos/view-transitions/one')
  await expect(page.locator('cl-island[c="view-transitions"]')).toHaveAttribute('data-cl-ready', '')
  const card = page.locator('figure.vt-card')
  await expect(card).toHaveCSS('view-transition-name', 'vt-demo-card')
  const small = (await card.boundingBox())!
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document)
    ;(window as { __vt?: number }).__vt = 0
    document.startViewTransition = ((update: () => Promise<void>) => { (window as { __vt?: number }).__vt!++; return start(update) }) as typeof document.startViewTransition
  })
  await page.getByRole('link', { name: 'Next page: the same card, wide' }).click()
  await expect(page.locator('h1')).toHaveText('View transitions demo, page two')
  expect(await page.evaluate(() => (window as { __vt?: number }).__vt)).toBe(1)
  await expect(card).toHaveCSS('view-transition-name', 'vt-demo-card')
  expect((await card.boundingBox())!.width).toBeGreaterThan(small.width * 2)
  // Not in the sidebar: a demo, linked from the animations guide.
  await expect(page.locator('.td-sidebar a[href="/demos/view-transitions/one"]')).toHaveCount(0)
})

test('inputs: a nested island gets new props in place, keeping its own state', async ({ page }) => {
  await page.goto('/guide/components-in-islands')
  const swatch = page.locator('cl-island[c="swatch"]')
  await expect(swatch).toHaveAttribute('data-cl-ready', '')
  await expect(page.locator('cl-island[c="hue-picker"]')).toHaveAttribute('data-cl-ready', '')
  await swatch.locator('.swatch-pin').click()
  await expect(swatch.locator('.swatch-pin')).toHaveText('Pinned')
  const handle = await swatch.elementHandle()
  await page.locator('.hue-next').click()
  await expect(swatch.locator('.swatch-hue')).toHaveText('240°')
  await expect(swatch.locator('.swatch-pin')).toHaveText('Pinned') // its own state kept
  expect(await page.evaluate((el) => el!.isConnected, handle)).toBe(true) // the same element, updated in place
})

test('forms: field components bound two ways update one state object; native selects and checkboxes too; reset goes back', async ({ page }) => {
  await page.goto('/guide/forms')
  const form = page.locator('cl-island[c="signup-form"]')
  await expect(form).toHaveAttribute('data-cl-ready', '')
  for (const field of await form.locator('cl-island[c="text-field"]').all()) await expect(field).toHaveAttribute('data-cl-ready', '')
  const summary = form.locator('.signup-summary')
  await expect(summary).toHaveText('Someone (no email) on free.')
  await expect(form.locator('.signup-reset')).toBeDisabled()
  const name = form.getByLabel('Name')
  const nameField = await name.elementHandle()
  await name.fill('Ada')
  await form.getByLabel('Email').fill('ada@example.com')
  await expect(form.getByRole('radio', { name: 'Free' })).toBeChecked() // a radio group bound with [(value)] (#267)
  await form.getByRole('radio', { name: 'Pro' }).check()
  await form.getByLabel('Send me updates').check()
  await expect(summary).toHaveText('Ada (ada@example.com) on pro, with updates. Changed.')
  await form.locator('.signup-reset').click()
  await expect(summary).toHaveText('Someone (no email) on free.')
  await expect(name).toHaveValue('') // the field follows the form
  await expect(form.getByLabel('Send me updates')).not.toBeChecked()
  await expect(form.getByRole('radio', { name: 'Free' })).toBeChecked() // the group follows the form back
  expect(await page.evaluate((el) => el!.isConnected, nameField)).toBe(true) // the same field, updated in place
})

test('type checking: a component with x!, as and satisfies in its template renders and handles events', async ({ page }) => {
  await page.goto('/guide/type-checking')
  const demo = page.locator('cl-island[c="type-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  await expect(demo.locator('.type-demo-user')).toHaveText('Ada') // user!.name
  await expect(demo.locator('li')).toHaveText(['one', 'two']) // rows as Row[]
  await expect(demo.locator('.type-demo-text')).toHaveText('Type something')
  await demo.getByLabel('Text').fill('typed') // ($event.target as HTMLInputElement).value
  await expect(demo.locator('.type-demo-text')).toHaveText('TYPED') // (text satisfies string).toUpperCase()
})

test('events: a custom event from a child island, mouseenter, keys, focus and blur, and submit without a reload', async ({ page }) => {
  const documents: string[] = []
  page.on('request', (r) => { if (r.resourceType() === 'document') documents.push(new URL(r.url()).pathname) })
  await page.goto('/guide/events')
  const demo = page.locator('cl-island[c="event-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  await expect(page.locator('cl-island[c="star-rating"]')).toHaveAttribute('data-cl-ready', '')
  const third = demo.getByRole('button', { name: '3 stars' })
  await third.hover()
  await expect(third).toHaveClass('star on') // (mouseenter), which doesn't bubble
  await third.click()
  await expect(demo.locator('.event-rating')).toHaveText('Rating: 3')
  const note = demo.getByLabel('Note')
  await note.fill('hello')
  await note.press('Escape')
  await expect(note).toHaveValue('')
  await note.fill('kept')
  await note.press('Enter')
  await note.blur()
  await expect(demo.locator('.event-log li')).toHaveText(['blur', 'submit: kept', 'focus', 'rate: 3 (click)'])
  // the child reads max by its destructured name (const { max = 5 } = defProps<…>()): a new [max] from the parent shows
  await expect(demo.locator('.star')).toHaveCount(5)
  await demo.getByRole('button', { name: 'More stars' }).click()
  await expect(demo.locator('.star')).toHaveCount(7)
  await demo.getByRole('button', { name: '7 stars' }).click()
  await expect(demo.locator('.event-rating')).toHaveText('Rating: 7')
  await demo.getByRole('button', { name: 'Fewer stars' }).click()
  await expect(demo.locator('.star')).toHaveCount(5)
  await expect(demo.locator('.event-rating')).toHaveText('Rating: 5') // clamped to the new max
  expect(documents).toEqual(['/guide/events']) // submit was handled, not a page load
})

test('large forms: a section, lines bound by index, derived total and validation, add and remove, send, reset', async ({ page }) => {
  await page.goto('/guide/forms')
  const order = page.locator('cl-island[c="order-form"]')
  await expect(order).toHaveAttribute('data-cl-ready', '')
  // The fields are islands of their own, attached separately: wait for them before typing.
  for (const field of await order.locator('cl-island[c="text-field"]').all()) await expect(field).toHaveAttribute('data-cl-ready', '')
  await expect(order.locator('.order-total')).toHaveText('Total: 4')
  // Nothing is wrong before you've done anything; placeholders show what goes where.
  await expect(order.getByRole('alert')).toHaveCount(0)
  await expect(order.getByLabel('Name')).toHaveAttribute('placeholder', 'Ada Lovelace')
  await expect(order.getByLabel('Email')).toHaveAttribute('placeholder', 'ada@example.com')
  await expect(order.getByLabel('Item 1')).toHaveAttribute('placeholder', 'Item')
  await expect(order.locator('.order-changed')).toHaveCount(0) // f.dirty: nothing changed yet
  // A field's error shows under that field once you leave it, then follows what you type.
  const nameField = order.locator('.text-field').filter({ has: page.getByLabel('Name') })
  const emailField = order.locator('.text-field').filter({ has: page.getByLabel('Email') })
  await order.getByLabel('Email').fill('ada@')
  await expect(emailField.getByRole('alert')).toHaveCount(0) // still typing
  await order.getByLabel('Name').focus() // left the email field
  await expect(emailField.getByRole('alert')).toHaveText('Enter an email like ada@example.com.')
  await expect(order.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true')
  await expect(order.locator('.order-changed')).toHaveText('Unsaved changes')
  await order.getByLabel('Email').fill('')
  await expect(order.locator('.order-changed')).toHaveCount(0) // typed and taken back: compared by value
  await order.getByLabel('Email').fill('ada@example.com')
  await expect(emailField.getByRole('alert')).toHaveCount(0)
  await expect(nameField.getByRole('alert')).toHaveText('Enter a name.') // Name was left empty (focused, then Email): its own error, under it
  // Send shows what's still wrong, each under its field.
  await order.getByRole('button', { name: 'Send' }).click()
  await expect(nameField.getByRole('alert')).toHaveText('Enter a name.')
  await order.getByLabel('Name').fill('Ada')
  await expect(nameField.getByRole('alert')).toHaveCount(0)
  await order.getByLabel('Quantity 1').fill('1.5') // not a whole number: the field's own rule (step)
  await order.getByLabel('Price 1').focus()
  await expect(order.locator('.order-line').first().getByRole('alert')).toHaveText('Quantity: use a whole number.')
  await order.getByLabel('Quantity 1').fill('3')
  await expect(order.locator('.order-line').first().getByRole('alert')).toHaveCount(0)
  await expect(order.locator('.order-total')).toHaveText('Total: 12')
  await order.getByRole('button', { name: 'Add a line' }).click()
  await expect(order.locator('.order-lines-error')).toHaveText('Every line needs an item.')
  await order.getByLabel('Item 2').fill('Pen')
  await order.getByLabel('Price 2').fill('2.5')
  await expect(order.locator('.order-total')).toHaveText('Total: 14.5')
  await order.getByRole('button', { name: 'Remove line 1' }).click()
  await expect(order.getByLabel('Item 1')).toHaveValue('Pen')
  await expect(order.locator('.order-total')).toHaveText('Total: 2.5')
  await order.getByRole('button', { name: 'Send' }).click()
  await expect(order.locator('.order-sent')).toContainText('"name":"Ada"')
  await expect(order.locator('.order-sent')).toContainText('"item":"Pen"')
  await order.getByRole('button', { name: 'Reset' }).click()
  await expect(order.locator('.order-total')).toHaveText('Total: 4')
  await expect(order.getByLabel('Item 1')).toHaveValue('Notebook')
  await expect(order.getByLabel('Name')).toHaveValue('')
  await expect(order.locator('.order-changed')).toHaveCount(0)
  await expect(order.getByRole('alert')).toHaveCount(0) // reset clears what was shown
})

test('large forms: removing a line keeps touched state with its line (rows keyed by id, #841)', async ({ page }) => {
  await page.goto('/guide/forms')
  const order = page.locator('cl-island[c="order-form"]')
  await expect(order).toHaveAttribute('data-cl-ready', '')
  await order.getByRole('button', { name: 'Add a line' }).click()
  await order.getByLabel('Quantity 1').fill('2') // line 1: touched, valid
  await order.getByLabel('Price 1').focus()
  // line 2: a bad quantity, never focused, so never touched
  await order.getByLabel('Quantity 2').evaluate((el: HTMLInputElement) => {
    el.value = '1.5'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await expect(order.getByRole('alert')).toHaveCount(0)
  await order.getByRole('button', { name: 'Remove line 1' }).click()
  await expect(order.getByLabel('Quantity 1')).toHaveValue('1.5')
  await expect(order.getByLabel('Quantity 1')).not.toHaveAttribute('aria-invalid', 'true')
  await expect(order.locator('.order-line').getByRole('alert')).toHaveCount(0)
})

test('client routes: pushState and replaceState from the page are not page loads', async ({ page }) => {
  await page.goto('/tour/1')
  await expect(page.locator('cl-island[c="theme-toggle"]')).toHaveAttribute('data-cl-ready', '')
  const data: string[] = []
  page.on('request', (r) => { if (r.url().includes('__data.json')) data.push(r.url()) })
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('h1')!.setAttribute('tabindex', '-1')
    document.querySelector<HTMLElement>('h1')!.focus()
    history.replaceState(null, '', '?tab=1')
    history.pushState(null, '', '/tour/1?tab=2')
  })
  await page.waitForTimeout(500)
  expect(data).toEqual([])
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('H1')
})

test('client routes: a replaceState while the next page loads still shows that page', async ({ page }) => {
  await page.route('**/tour/2/__data.json', async (route) => { await new Promise((done) => setTimeout(done, 600)); await route.continue() })
  await page.goto('/tour/1')
  await expect(page.locator('cl-island[c="theme-toggle"]')).toHaveAttribute('data-cl-ready', '')
  await page.click('nav.tour a.next')
  await expect(page.locator('html')).toHaveAttribute('data-cl-navigating', 'loading')
  await page.evaluate(() => history.replaceState(null, '', location.pathname + '#top'))
  await expect(page.locator('h1')).toHaveText('The router renders')
  await expect(page).toHaveURL(/\/tour\/2$/)
})

test('lesson without JavaScript: a plain page, every step shown, segments jump to them, no action bar', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/learn/first-page')
  await expect(page.locator('.td-lesson-header .td-eyebrow')).toHaveText(/^Learn · Lesson 1 of \d+$/)
  await expect(page.locator('main .step')).toHaveCount(6)
  for (const step of await page.locator('main .step').all()) await expect(step).toBeVisible()
  await expect(page.locator('.td-segments a')).toHaveText(['Read', 'Create', 'Write', 'Run', 'Quiz', 'Done'])
  // The quiz: radios to pick, and the answer in a <details> to open.
  const quiz = page.locator('.quiz')
  await quiz.getByRole('radio', { name: 'src/pages/about.tscl' }).check()
  await quiz.locator('summary', { hasText: 'Show the answer' }).click()
  await expect(quiz.locator('.quiz-correct')).toHaveText('Answer: src/pages/about.tscl')
  await expect(page.locator('.td-lesson-bar')).toBeHidden()
  await context.close()
})

test('lesson: one step at a time, Continue and Back, the URL and the segments follow, focus moves to the step', async ({ page }) => {
  await page.goto('/learn/first-page')
  const bar = page.getByRole('region', { name: 'Lesson actions' })
  await expect(bar).toBeVisible()
  const visible = page.locator('main .step:visible')
  await expect(visible).toHaveCount(1)
  await expect(visible.locator('h2')).toHaveText(/^Read/)
  await expect(bar.getByRole('status')).toHaveText('Step 1 of 6: Read')
  await expect(bar.getByRole('button', { name: 'Back' })).toBeDisabled()
  await bar.getByRole('button', { name: 'Continue' }).click()
  await expect(visible.locator('h2')).toHaveText(/^Create/)
  await expect(page).toHaveURL(/#create$/)
  await expect(page.locator('#create')).toBeFocused()
  await expect(page.locator('.td-segments li.done')).toHaveCount(1)
  await expect(page.locator('.td-segments li.current a')).toHaveAttribute('aria-current', 'step')
  await expect(page.locator('.td-segments a[aria-current]')).toHaveCount(1)
  await bar.getByRole('button', { name: 'Back' }).click()
  await expect(visible.locator('h2')).toHaveText(/^Read/)
  // A segment link (or any #hash in a step) shows that step.
  await page.locator('.td-segments a[href="#run"]').click()
  await expect(visible.locator('h2')).toHaveText(/^Run/)
  // Opened at a step: that step; the last step's button finishes the lesson.
  await page.goto('/learn/first-page#done')
  await expect(visible.locator('h2')).toHaveText(/^Done/)
  await expect(bar.getByRole('status')).toHaveText('Step 6 of 6: Done')
  const finish = bar.locator('button.td-primary')
  await expect(finish).toHaveText(/^(Next lesson|Finish)$/)
  // The bar never covers the lesson's end: the page leaves room for it.
  const room = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main.td-lesson')!).paddingBottom))
  expect(room).toBeGreaterThanOrEqual((await bar.boundingBox())!.height)
  expect((await (await axe(page)).analyze()).violations).toEqual([])
})

test('lesson quiz: the bar checks it, says how it went in green or red, then continues', async ({ page }) => {
  await page.goto('/learn/first-page#quiz')
  const bar = page.getByRole('region', { name: 'Lesson actions' })
  await expect(page.locator('cl-island[c="quiz-choices"]')).toHaveAttribute('data-cl-ready', '')
  const primary = bar.locator('button.td-primary')
  await expect(primary).toHaveText('Check')
  // The quiz's own button and announcement step aside: the bar does both.
  await expect(page.locator('.td-quiz-check')).toBeHidden()
  await primary.click()
  await expect(bar.getByRole('status')).toContainText('Pick an answer')
  await expect(primary).toHaveText('Check')
  await page.getByRole('radio', { name: 'src/about.html' }).check()
  await primary.click()
  await expect(bar.getByRole('status')).toContainText('Not quite')
  await expect(bar.getByRole('status')).toContainText('The answer is: src/pages/about.tscl.')
  // #916 item 9: said once, by the bar: the quiz's own status is out of the accessibility tree in a lesson.
  await expect(page.getByRole('status').filter({ hasText: 'Not quite' })).toHaveCount(1)
  await expect(page.locator('.td-lesson-bar')).toHaveClass(/\bbad\b/)
  // #1847: the tint sits on the page's colour, so what scrolls under the fixed bar doesn't show through, in both themes
  // the alpha of the computed colour, whatever its notation; one this can't read fails, rather than passing as opaque
  const opaque = () => page.locator('.td-lesson-bar').evaluate((el) => {
    const c = getComputedStyle(el).backgroundColor
    if (c === 'transparent') return 0
    const legacy = /^rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(c)
    if (legacy) return Number(legacy[1] ?? 1)
    const modern = /^(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)\([^/)]*(?:\/\s*([\d.]+%?))?\s*\)$/.exec(c)
    if (modern) return modern[1] === undefined ? 1 : modern[1].endsWith('%') ? Number(modern[1].slice(0, -1)) / 100 : Number(modern[1])
    return `unread: ${c}`
  })
  expect(await opaque()).toBe(1)
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  expect(await opaque()).toBe(1)
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'))
  // Right and wrong are said in words, not only in colour.
  await expect(page.locator('.quiz-options label.wrong')).toHaveText(/src\/about\.html\s*✗ Your pick/)
  await expect(page.locator('.quiz-options label.right')).toHaveText(/src\/pages\/about\.tscl\s*✓ Right answer/)
  expect(await page.locator('.quiz-options label.wrong').evaluate((el) => getComputedStyle(el).borderColor)).not.toBe(await page.locator('.quiz-options label.right').evaluate((el) => getComputedStyle(el).borderColor))
  await expect(page.locator('.quiz-answer')).toHaveAttribute('open', '')
  await expect(page.getByRole('radio', { name: 'src/pages/about.tscl' })).toBeDisabled()
  await expect(primary).toHaveText('Continue')
  expect((await (await axe(page)).analyze()).violations).toEqual([])
  await primary.click()
  await expect(page.locator('main .step:visible h2')).toHaveText(/^Done/)
  await expect(page.locator('.td-lesson-bar')).not.toHaveClass(/\b(ok|bad)\b/)
})

test('lesson quiz, right answer: the bar turns green', async ({ page }) => {
  await page.goto('/learn/first-page#quiz')
  await expect(page.locator('cl-island[c="quiz-choices"]')).toHaveAttribute('data-cl-ready', '')
  await page.getByRole('radio', { name: 'src/pages/about.tscl' }).check()
  await page.locator('.td-lesson-bar button.td-primary').click()
  await expect(page.locator('.td-lesson-bar')).toHaveClass(/\bok\b/)
  await expect(page.getByRole('region', { name: 'Lesson actions' }).getByRole('status')).toContainText('Correct!')
})

test('progress: a lesson done, its quiz right, XP and badges on the progress page, the sidebar marks it, Reset', async ({ page }) => {
  await page.goto('/learn/progress')
  const board = page.locator('.td-progress-board')
  await expect(board.locator('.td-progress-stats')).toContainText(/XP\s*0/)
  await expect(board.locator('.td-progress-stats')).toContainText(/Lessons\s*0 of 6/)
  await expect(board.locator('.td-progress-stats')).toContainText('no quizzes answered yet')
  await expect(page.locator('.td-sidebar ul a[href="/learn/first-page"]')).toHaveAttribute('data-status', 'current')
  await expect(page.locator('.td-sidebar ul a[href="/learn/first-page"] .td-status-note')).toHaveText(' (up next)')
  await expect(page.locator('.td-site-header .td-xp-chip')).toHaveText(/0 XP/)

  await page.goto('/learn/first-page')
  const bar = page.getByRole('region', { name: 'Lesson actions' })
  const primary = bar.locator('button.td-primary')
  await expect(page.locator('cl-island[c="quiz-choices"]')).toHaveAttribute('data-cl-ready', '')
  for (let i = 0; i < 4; i++) await primary.click() // Read, Create, Write, Run
  await expect(page.locator('.td-lesson-header .td-xp-chip')).toHaveText(/40 XP/) // 10 a step, live
  await page.getByRole('radio', { name: 'src/pages/about.tscl' }).check()
  await primary.click() // Check: right
  await primary.click() // Continue to Done
  await expect(primary).toHaveText('Next lesson')
  await primary.click()
  await expect(page).toHaveURL(/\/learn\/templates$/)
  await page.goto('/learn/progress')
  // 6 steps × 10 + the lesson 50 + a quiz right 20.
  await expect(board.locator('.td-progress-stats')).toContainText(/XP\s*130/)
  await expect(board.locator('.td-progress-stats')).toContainText(/Lessons\s*1 of 6/)
  await expect(board.locator('.td-progress-stats')).toContainText('100% (1 of 1)')
  await expect(board.locator('.td-badges li.earned strong')).toHaveText(['First lesson'])
  await expect(page.locator('.td-sidebar ul a[href="/learn/first-page"]')).toHaveAttribute('data-status', 'done')
  await expect(page.locator('.td-sidebar ul a[href="/learn/templates"]')).toHaveAttribute('data-status', 'current')
  await expect(page.locator('.td-sidebar ul a[href="/learn/ship-it"]')).toHaveAttribute('data-status', 'locked')
  // Stored in one versioned key, in this browser only.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('clarusjs-learn')!).v)).toBe(1)
  expect((await (await axe(page)).analyze()).violations).toEqual([])

  const reset = board.getByRole('button', { name: 'Reset progress' })
  await reset.click()
  await expect(board.getByRole('button', { name: 'Click again to erase your progress' })).toBeVisible()
  await board.getByRole('button', { name: 'Click again to erase your progress' }).click()
  await expect(board.locator('.td-progress-stats')).toContainText(/XP\s*0/)
  await expect(page.locator('.td-site-header .td-xp-chip')).toHaveText(/0 XP/)
})

test('progress with storage blocked: the page says so, lessons still work; without JavaScript: plain links, no chip', async ({ browser }) => {
  const blocked = await browser.newContext()
  await blocked.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError') } }))
  const page = await blocked.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/learn/progress')
  await expect(page.locator('.td-progress-note')).toContainText('storage is blocked')
  await page.goto('/learn/first-page')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.locator('main .step:visible h2')).toHaveText(/^Create/)
  expect(errors).toEqual([])
  await blocked.close()

  const plain = await browser.newContext({ javaScriptEnabled: false })
  const noJs = await plain.newPage()
  await noJs.goto('/learn/progress')
  await expect(noJs.locator('.td-progress-note')).toContainText('with JavaScript on')
  await expect(noJs.locator('.td-progress-lessons a')).toHaveText(['Install and a first page', 'Templates', 'Your first island', 'Pages and data', 'Markdown and the head', 'Ship it'])
  await expect(noJs.locator('.td-xp-chip')).toBeHidden()
  await plain.close()
})

test('the learning path: six lessons in order, each with steps, a quiz and links to the docs, chained by Next lesson', async ({ page }) => {
  const lessons = sections.find((s) => s.key === 'learn')!.groups.flatMap((g) => pagesIn(g.items)).filter((i) => i.href !== '/learn/progress')
  expect(lessons.map((l) => l.href)).toEqual(['/learn/first-page', '/learn/templates', '/learn/first-island', '/learn/pages-and-data', '/learn/markdown-and-head', '/learn/ship-it'])
  for (const [i, lesson] of lessons.entries()) {
    await page.goto(lesson.href + '#done')
    await expect(page.locator('.td-lesson-header .td-eyebrow'), lesson.href).toHaveText(`Learn · Lesson ${i + 1} of 6`)
    expect(await page.locator('main .step').count(), lesson.href).toBeGreaterThanOrEqual(4)
    await expect(page.locator('main .quiz'), lesson.href).toHaveCount(1)
    // The Done step points to the matching docs pages, and each link lands.
    const docs = await page.locator('main .step:visible a[href^="/guide/"], main .step:visible a[href^="/reference/"]').evaluateAll((links) => links.map((a) => a.getAttribute('href')!))
    expect(docs.length, lesson.href).toBeGreaterThan(0)
    await expect(page.locator('.td-lesson-bar button.td-primary'), lesson.href).toHaveText(i < lessons.length - 1 ? 'Next lesson' : 'Finish')
    for (const href of docs) expect((await page.request.get(href)).status(), `${lesson.href} → ${href}`).toBe(200)
  }
})

test('home: two ways in, Learn and Docs', async ({ page }) => {
  await page.goto('/')
  const ways = page.getByRole('region', { name: 'Two ways in' })
  await expect(ways.locator('a.way')).toHaveCount(2)
  await expect(ways.locator('a.way').first()).toHaveAttribute('href', '/learn/first-page')
  await expect(ways.locator('a.way').nth(1)).toHaveAttribute('href', '/guide/what-is-clarusjs')
})

test('home (#1204): the hero pairs the pitch with a console (the island beside its source) and an install line to copy; no closing callout', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto('/')
  const hero = page.locator('.hero')
  await expect(hero.locator('.install code')).toHaveText('pnpm add clarusjs && pnpm add -D vite')
  await expect(hero.locator('.install button.td-copy')).toHaveAccessibleName('Copy code: install')
  const consoleBox = hero.locator('.hero-console')
  await expect(consoleBox.locator('cl-island[c="counter"]')).toHaveCount(1)
  await expect(consoleBox.locator('pre code')).toContainText('@input start: number = 0')
  // Side by side on a desktop, the pitch first; stacked on a phone.
  const [pitch, panel] = [await hero.locator('.hero-pitch').boundingBox(), await consoleBox.boundingBox()]
  expect(panel!.x).toBeGreaterThan(pitch!.x + pitch!.width - 1)
  await page.setViewportSize({ width: 390, height: 900 })
  const [pitchPhone, panelPhone] = [await hero.locator('.hero-pitch').boundingBox(), await consoleBox.boundingBox()]
  expect(panelPhone!.y).toBeGreaterThan(pitchPhone!.y + pitchPhone!.height - 1)
  // The footer already says how the site is built.
  await expect(page.locator('main aside.td-callout')).toHaveCount(0)
})

test('#1353 lesson: text keeps a readable measure, and the lesson title shows once', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto('/learn/first-page')
  await expect(page.locator('.td-lesson-bar')).toBeVisible()
  // No visible paragraph is wider than 70 characters of its own font (the measure is 68ch).
  const widest = await page.locator('main.td-lesson p:visible').evaluateAll((ps) =>
    Math.max(...ps.map((p) => {
      const probe = Object.assign(document.createElement('span'), { textContent: '0'.repeat(70) })
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap'
      p.append(probe)
      const ratio = p.getBoundingClientRect().width / probe.getBoundingClientRect().width
      probe.remove()
      return ratio
    })),
  )
  expect(widest).toBeLessThanOrEqual(1)
  // The h1 names the lesson; the header names the course (on a desktop the path beside it already does).
  const h1 = (await page.locator('main.td-lesson h1').textContent())!.trim()
  await expect(page.locator('.td-lesson-header')).not.toContainText(h1)
  await expect(page.locator('.td-lesson-header .td-name')).toBeHidden()
  await page.setViewportSize({ width: 390, height: 800 })
  await expect(page.locator('.td-lesson-header .td-name')).toHaveText('Your first site')
})

test('lesson: a #link to something inside a step opens that step and keeps the target', async ({ page }) => {
  await page.goto('/learn/pages-and-data')
  await expect(page.locator('.td-lesson-bar')).toBeVisible()
  await page.evaluate(() => { location.hash = '#the-page' })
  await expect(page.locator('main .step:visible h2')).toHaveText(/^Route/)
  await expect(page).toHaveURL(/#the-page$/)
  await expect(page.locator('#the-page')).toBeInViewport()
})

test('lesson: keyboard users see where focus went when a step opens; a mouse click shows no ring', async ({ page }) => {
  await page.goto('/learn/first-page')
  // The bar's island must be attached before the keypress, or Enter lands on a button with no handler yet (#291).
  await expect(page.locator('cl-island[c="lesson-bar"]')).toHaveAttribute('data-cl-ready', '')
  const continueButton = page.locator('.td-lesson-bar button.td-primary')
  await continueButton.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#create')).toBeFocused()
  expect(await page.locator('#create').evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none')
  await continueButton.click()
  await expect(page.locator('#write')).toBeFocused()
  expect(await page.locator('#write').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none')
})

test('fragment navigation: a replaceState while the next page loads still shows that page', async ({ page }) => {
  await page.route('**/guide/lists/index.frag.html', async (route) => { await new Promise((done) => setTimeout(done, 600)); await route.continue() })
  await page.goto('/guide/holes')
  await expect(page.locator('cl-island[c="search"]')).toHaveAttribute('data-cl-ready', '')
  await page.locator('.td-sidebar a[href="/guide/lists"]').click()
  // While it loads (the URL is held), the page changes its own URL: the clicked page still shows.
  await expect(page.locator('html')).toHaveAttribute('data-cl-navigating', 'loading')
  await page.evaluate(() => history.replaceState(null, '', location.pathname + '#top'))
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect(page).toHaveURL(/\/guide\/lists$/)
})

test('lesson with reduced motion: steps change without animation', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto('/learn/first-page')
  await page.getByRole('button', { name: 'Continue' }).click()
  expect(await page.locator('main .step:visible').evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
  await context.close()
})

test('#916·9a: a heading that wraps keeps its # after its last word, not at the far edge', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/guide/components')
  const gap = await page.locator('#several-elements-without-a-wrapper-fragment').evaluate((h) => {
    const range = document.createRange()
    range.selectNodeContents(h)
    const lines = [...range.getClientRects()]
    const end = lines[lines.length - 1]!, a = h.nextElementSibling!.getBoundingClientRect()
    return [lines.length > 1, Math.round(a.left - end.right), Math.abs(a.bottom - end.bottom) < 12]
  })
  expect(gap[0]).toBe(true) // it wraps at 320px
  expect(gap[1]).toBeLessThan(24)
  expect(gap[2]).toBe(true)
})

test('a Markdown page renders in the layout, with anchors, a component and the right edit link', async ({ page }) => {
  await page.goto('/guide/what-is-clarusjs')
  await expect(page.locator('h1')).toHaveText(/What is clarusjs\?/)
  await expect(page).toHaveTitle('What is clarusjs? · clarusjs')
  await expect(page.locator('h2#what-makes-it-different + a.header-anchor')).toHaveAttribute('href', '#what-makes-it-different')
  // #916·9a: the permalink follows the heading, so the heading is named by its text alone, beside its # on one line
  await expect(page.getByRole('heading', { level: 2, name: 'What makes it different', exact: true })).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Permalink to What makes it different' })).toBeVisible()
  const [h, a] = await Promise.all(['h2#what-makes-it-different', 'h2#what-makes-it-different + a'].map((s) => page.locator(s).boundingBox()))
  expect(Math.abs(h!.y + h!.height - (a!.y + a!.height))).toBeLessThan(12) // on the heading's line, not under it
  await expect(page.locator('.td-sidebar a[aria-current="page"]')).toHaveText('What is clarusjs?')
  await expect(page.locator('aside.td-callout.info').filter({ hasText: 'built with clarusjs' })).toContainText('This page is written in Markdown.')
  await expect(page.locator('main li code').first()).toHaveText('<script>')
  await expect(page.locator('a.td-edit')).toHaveAttribute('href', /\/src\/pages\/guide\/what-is-clarusjs\.md$/)
})

test('#916·9: on a phone, "On this page" comes after the page\'s h1 in reading order, and every layout keeps its h1', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/guide/routing')
  const order = await page.evaluate(() => {
    const [crumb, h1, toc] = ['.td-crumb', 'h1', '.td-toc-inline'].map((s) => document.querySelector(s)!)
    const before = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    return { crumbFirst: before(crumb, h1), tocAfter: before(h1, toc), h1s: document.querySelectorAll('h1').length }
  })
  expect(order).toEqual({ crumbFirst: true, tocAfter: true, h1s: 1 })
  // a lesson (another layout) still shows its title
  await page.goto('/learn/first-page')
  await expect(page.locator('h1')).toHaveCount(1)
  await expect(page.locator('h1')).toBeVisible()
  // and every built Markdown page that starts with its h1 still has it, whatever layout or branch it's in
  const pages = resolve(import.meta.dirname, '../src/pages')
  const lost: string[] = []
  for (const file of readdirSync(pages, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.md'))) {
    const body = readFileSync(resolve(pages, file), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '').trimStart()
    if (!body.startsWith('# ') || file.includes('[')) continue
    const route = file.replace(/\.md$/, '').replace(/(^|\/)index$/, '')
    const built = resolve(import.meta.dirname, '../dist/client', route, 'index.html')
    if (!/<h1[\s>]/.test(readFileSync(built, 'utf8'))) lost.push(route)
  }
  expect(lost).toEqual([])
})

test('#1497: a heading ending in {#id} has that id, without the suffix in its text or "On this page"', async ({ page }) => {
  await page.goto('/docs-sites/links#heading-ids')
  const heading = page.locator('h3#heading-ids')
  await expect(heading).toBeInViewport()
  await expect(heading).toHaveText('Choosing an id')
  await expect(page.locator('h3#heading-ids + a.header-anchor')).toHaveAttribute('href', '#heading-ids')
  await expect(page.locator('aside.td-toc a[href="#heading-ids"]')).toHaveText('Choosing an id')
})

test('Markdown containers and alerts render as the site callouts; details is native', async ({ page }) => {
  await page.goto('/docs-sites/containers')
  const warning = page.locator('aside.td-callout.warning').filter({ hasText: 'This block was written as' })
  await expect(warning.locator('.callout-title')).toHaveText('A title from the Markdown')
  expect(await warning.evaluate((el) => getComputedStyle(el).borderLeftColor)).toBe('rgb(201, 138, 18)') // the component's own styles
  await expect(page.locator('aside.td-callout.tip').filter({ hasText: 'GitHub alert' }).locator('.callout-title')).toHaveText('Tip')
  const details = page.locator('details.custom-block')
  await expect(details.locator('summary')).toHaveText('What does a container compile to?')
  await expect(details.locator('p')).toBeHidden()
  await details.locator('summary').click()
  await expect(details.locator('p')).toBeVisible()
})

test('highlighted code: colours follow the theme, code groups switch without JavaScript, copy skips removed lines', async ({ page, browser, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/docs-sites/code-blocks')
  // The theme toggle applies the saved or system theme when it attaches: let it, then switch to dark.
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  // A token whose light and dark colours differ (comments are the same grey in both GitHub themes).
  const colour = () => page.evaluate(() => {
    const span = [...document.querySelectorAll<HTMLElement>('.code-block .shiki span[style]')]
      .find((el) => el.style.getPropertyValue('--shiki-light') !== el.style.getPropertyValue('--shiki-dark'))!
    return getComputedStyle(span).color
  })
  const light = await colour()
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  expect(await colour()).not.toBe(light)
  await expect(page.locator('.code-block.language-ts .line.highlighted:not(.error, .warning)')).toHaveCount(1)
  // Copy: the diff block without its removed line.
  const diffBlock = page.locator('.code-block').filter({ has: page.locator('.diff.remove') })
  await diffBlock.locator('button.td-copy').click()
  await expect(diffBlock.locator('button.td-copy')).toHaveText('Copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("import clarusjs from 'clarusjs/vite'\nconst site = clarusjs({ sources: [markdown({ lineNumbers: true, codeGroups: { tag: 'codeTabs', from: '@clarusjs/theme-docs/code-tabs.tscl' } })] }) ")

  const noJs = await browser.newContext({ javaScriptEnabled: false })
  const p2 = await noJs.newPage()
  await p2.goto('/docs-sites/code-blocks')
  const group = p2.locator('.code-group').first() // the page's first group (npm, pnpm); later ones (#696) have labels named npm too
  await expect(group.locator('.code-block').nth(0)).toBeVisible()
  await expect(group.locator('.code-block').nth(1)).toBeHidden()
  await group.locator('label', { hasText: 'npm' }).filter({ hasNotText: 'pnpm' }).click()
  await expect(group.locator('.code-block').nth(1)).toBeVisible()
  await expect(group.locator('.code-block').nth(0)).toBeHidden()
  await noJs.close()
})

test('snippets show real source files; includes share Markdown between pages', async ({ page }) => {
  await page.goto('/docs-sites/snippets')
  const snippet = page.locator('.code-block').filter({ has: page.locator('.code-title', { hasText: 'src/nav.ts' }) })
  await expect(snippet.locator('code')).toContainText("editLink: 'https://github.com/forinda/clarusjs/edit/main/packages/docs/src/pages/:file'")
  await expect(snippet.locator('code')).not.toContainText('#region')
  for (const path of ['/docs-sites/snippets', '/guide/what-is-clarusjs']) {
    await page.goto(path)
    const box = page.locator('aside.td-callout.info').filter({ hasText: 'Node 22.12' })
    await expect(box.locator('.callout-title'), path).toHaveText('Requirements')
    await expect(box.locator('a'), path).toHaveAttribute('href', '/guide/getting-started')
  }
})

test('head: title template, site tags, transformHead, and Markdown frontmatter tags', async ({ page }) => {
  await page.goto('/docs-sites/markdown-pages')
  await expect(page).toHaveTitle('Markdown pages · clarusjs')
  const head = page.locator('head')
  await expect(head.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0b6e70')
  await expect(head.locator('link[rel="icon"]')).toHaveAttribute('href', '/logo.svg')
  await expect(head.locator('meta[name="generator"]')).toHaveAttribute('content', 'clarusjs')
  await expect(head.locator('meta[name="keywords"]')).toHaveAttribute('content', /markdown/)
  await expect(page.locator('body cl-head')).toHaveCount(0)
  await page.goto('/')
  await expect(page).toHaveTitle('Clear, compiled views · clarusjs')
  await expect(page.locator('head meta[name="keywords"]')).toHaveCount(0)
})

test('JSON-LD: the site WebSite entry and a TechArticle per page, as valid JSON', async ({ page }) => {
  await page.goto('/docs-sites/markdown-pages')
  const data = await page.locator('script[type="application/ld+json"]').evaluateAll((els) => els.map((e) => JSON.parse(e.textContent!)))
  expect(data).toContainEqual(expect.objectContaining({ '@type': 'WebSite', name: 'clarusjs' }))
  expect(data).toContainEqual(expect.objectContaining({ '@type': 'TechArticle', headline: 'Markdown pages', url: 'https://clarusjs.com/docs-sites/markdown-pages' }))
  // #852·3: the social card says the same, once; the home page stays a website
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article')
  await page.goto('/')
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website')
  await page.goto('/repl') // a tool page (#1844 review)
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website')
  // #2166: the playground describes itself with schema(), a type with no helper: in the head, as valid JSON
  const app = await page.locator('head script[type="application/ld+json"]').evaluateAll((els) => els.map((e) => JSON.parse(e.textContent!)).find((d) => d['@type'] === 'WebApplication'))
  expect(app).toEqual({
    '@context': 'https://schema.org', '@type': 'WebApplication', name: 'clarusjs playground', url: 'https://clarusjs.com/repl',
    applicationCategory: 'DeveloperApplication', operatingSystem: 'Any (in the browser)', isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
  })
})

test('canonical URL and social cards from site.url; the card image exists', async ({ page, request }) => {
  await page.goto('/docs-sites/markdown-pages')
  const head = page.locator('head')
  await expect(head.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://clarusjs.com/docs-sites/markdown-pages')
  await expect(head.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Markdown pages')
  await expect(head.locator('meta[property="og:description"]')).toHaveAttribute('content', /Write pages in Markdown/)
  await expect(head.locator('meta[property="og:image"]')).toHaveAttribute('content', 'https://clarusjs.com/og.png')
  await expect(head.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image')
  // #852·4: its size, read from public/og.png at build time, and its alt
  await expect(head.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200')
  await expect(head.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630')
  await expect(head.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', /^The clarus\.js logo/)
  await expect(head.locator('meta[name="twitter:image:alt"]')).toHaveAttribute('content', /^The clarus\.js logo/)
  const lds = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t))
  expect(lds.find((ld) => ld['@type'] === 'TechArticle')?.image).toBe('https://clarusjs.com/og.png')
  const png = await request.get('/og.png')
  expect(png.headers()['content-type']).toBe('image/png')
})

test('sitemap.xml lists static pages with dates, but not client routes', async ({ request }) => {
  const xml = await (await request.get('/sitemap.xml')).text()
  expect(xml).toMatch(/<url><loc>https:\/\/clarusjs\.com\/docs-sites\/markdown-pages<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod><\/url>/)
  expect(xml).toContain('<loc>https://clarusjs.com/</loc>')
  expect(xml).not.toContain('/tour/')
  expect(xml).not.toContain('/demos/') // #852: thin demo pages are noindex, so they are left out
})

test('#852: the view-transitions demo pages are noindex, like the swatch demos', async ({ request }) => {
  for (const path of ['/demos/view-transitions/one', '/demos/view-transitions/two', '/demos/swatch/teal', '/demos/layouts', '/demos/layouts/section', '/demos/layouts/section/own']) {
    expect(await (await request.get(path)).text(), path).toContain('<meta name="robots" content="noindex">')
  }
})

test('an unknown address gets the 404 page with status 404, and its links work at any depth', async ({ page, request }) => {
  const res = await page.goto('/no/such/page')
  expect(res!.status()).toBe(404)
  await expect(page.locator('h1')).toHaveText('Page not found')
  // #852: never indexed, and no address of its own (404.html and 500.html carry the same head)
  for (const html of [await page.content(), await (await request.get('/404.html')).text(), await (await request.get('/500')).text()]) {
    expect(html).toContain('<meta name="robots" content="noindex">')
    expect(html).not.toContain('rel="canonical"')
    expect(html).not.toContain('og:url')
  }
  await page.getByRole('link', { name: 'Get started' }).click()
  await expect(page).toHaveURL(/\/guide\/getting-started$/)
  expect(await (await request.get('/robots.txt')).text()).toBe('User-agent: *\nAllow: /\n\nSitemap: https://clarusjs.com/sitemap.xml\n')
  expect(await (await request.get('/sitemap.xml')).text()).not.toContain('/404')
})

test('a11y: skip link first, landmarks, and the current page marked', async ({ page }) => {
  await page.goto('/docs-sites/markdown-pages')
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeVisible() // shown once focused
  await page.keyboard.press('Enter')
  await expect(page.locator('main#td_content')).toBeFocused()
  await expect(page.getByRole('banner')).toHaveCount(1)
  await expect(page.getByRole('main')).toHaveCount(1)
  await expect(page.getByRole('contentinfo')).toHaveCount(1)
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Markdown pages' })).toHaveAttribute('aria-current', 'page')
})

test('a11y: axe finds no violations (landmarks, names, ARIA) on representative pages', async ({ page }) => {
  for (const path of ['/', '/docs-sites/markdown-pages', '/guide/state', '/reference/vite-plugin', '/no/such/page', '/tour/1']) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    const { violations } = await (await axe(page)).disableRules(['color-contrast']).analyze() // contrast: #122
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), path).toEqual([])
  }
})

test('a11y: after fragment navigation, focus is on the new heading and the title is announced', async ({ page }) => {
  await page.goto('/guide/holes')
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Lists' }).click()
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect(page.locator('h1')).toBeFocused()
  await expect(page.locator('#cl-live')).toHaveAttribute('aria-live', 'polite')
  await expect(page.locator('#cl-live')).toHaveText('Lists · clarusjs')
  // A link to a #hash on another page focuses its target.
  await page.goto('/guide/holes')
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => { (globalThis as { navigation?: { navigate(u: string): unknown } }).navigation!.navigate('/docs-sites/code-blocks#code-in-templates') })
  await expect(page.locator('h2#code-in-templates')).toBeFocused()
})

test('#905: after fragment navigation, an autofocus field in the new page takes focus; one in a kept element does not', async ({ page }) => {
  // The new page's fragment gets a search field marked autofocus (no docs page has one).
  await page.route('**/guide/lists/index.frag.html', async (route) => {
    const body = (await (await route.fetch()).text()).replace(/(<h1[^>]*>.*?<\/h1>)/, '$1<input id="af" aria-label="Search" autofocus>')
    await route.fulfill({ body, contentType: 'text/html' })
  })
  await page.goto('/guide/holes')
  await expect(page.locator('[data-cl-persist="theme"] cl-island')).toHaveAttribute('data-cl-ready', '')
  // An element kept across the swap: its autofocus is not the new page's.
  await page.locator('[data-cl-persist="theme"] button').first().evaluate((b) => b.setAttribute('autofocus', ''))
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Lists' }).click()
  await expect(page.locator('h1')).toHaveText('Lists')
  await expect(page.locator('#af')).toBeFocused()
})

test('a11y: after a client route render, focus is on the new heading and the title is announced', async ({ page }) => {
  await page.goto('/tour/1')
  await expect(page.locator('cl-island[c="theme-toggle"]')).toHaveAttribute('data-cl-ready', '')
  await page.click('nav.tour a.next')
  await expect(page.locator('h1')).toHaveText('The router renders')
  await expect(page.locator('h1')).toBeFocused()
  await expect(page.locator('#cl-live')).toHaveText('Client tour, step 2 · clarusjs')
})

test('a11y: text and code highlighting meet WCAG AA contrast, in light and dark', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const path of ['/', '/docs-sites/markdown-pages', '/guide/state', '/reference/vite-plugin', '/no/such/page']) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      const { violations } = await (await axe(page)).withRules(['color-contrast']).analyze()
      const found = violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(' ')}: ${n.any[0]?.message.split(' (')[0] ?? ''} ${JSON.stringify(n.any[0]?.data ?? {})}`))
      expect(found, `${scheme} ${path}`).toEqual([])
    }
  }
})

test('a11y: reduced motion turns transitions off; the phone drawer opens over the page and closes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const counter = page.locator('.counter').first()
  expect(await counter.evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/^(0s|1e-05s|0\.00001s)(, (0s|1e-05s|0\.00001s))*$/)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  expect(await counter.evaluate((el) => getComputedStyle(el).transitionDuration)).toContain('0.12s')

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/docs-sites/markdown-pages')
  await page.getByRole('button', { name: 'Open menu' }).click()
  const list = page.getByRole('dialog', { name: 'Menu' }) // the open phone drawer is a modal dialog (#916 review)
  await expect(list).toBeVisible()
  expect(await list.evaluate((el) => getComputedStyle(el).position)).toBe('fixed') // a drawer over the page
  await page.getByRole('button', { name: 'Close the menu' }).click()
  await expect(list).toBeHidden()
})

test('#1354: the header has four entries: Learn, a Docs menu (Guide, Docs sites, Components, Reference), Playground, UI', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/guide/getting-started')
  const nav = page.locator('header nav.td-top-nav')
  await expect(nav.locator(':scope > a, :scope > .td-top-menu:not(.td-top-more) > button')).toHaveText(['Learn', 'Docs', 'Playground', /^UI/])
  const docs = nav.getByRole('button', { name: 'Docs' })
  await expect(docs).toHaveAttribute('data-current', '') // the page is in one of its sections
  const menu = nav.locator('.td-top-menu:not(.td-top-more) [popover]')
  await expect(menu).toBeHidden()
  await docs.click()
  await expect(menu).toBeVisible()
  await expect(menu.locator('.td-mega-title')).toHaveText(['Guide', 'Docs sites', 'Components', 'Reference']) // a panel (#1985)
  await expect(menu.getByRole('link', { name: /^Guide/ })).toHaveAttribute('aria-current', 'true')
  // Below its button, not over it
  const [button, list] = [(await docs.boundingBox())!, (await menu.boundingBox())!]
  expect(list.y).toBeGreaterThanOrEqual(button.y + button.height - 1)
  expect(Math.abs(list.x - button.x)).toBeLessThan(40)
  // Escape closes it and focus goes back to Docs; a click outside closes it too
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(docs).toBeFocused()
  await docs.click()
  await page.mouse.click(1270, 890) // outside it (the panel covers the page's heading, #1985)
  await expect(menu).toBeHidden()
  // A link in it goes to its page
  await docs.click()
  await menu.getByRole('link', { name: /^Reference/ }).click()
  await expect(page).toHaveURL(/\/reference\//)
  await expect(nav.locator('.td-top-menu:not(.td-top-more) [popover]')).toBeHidden()
})

test('#1369: a Learn page\'s header, with its XP chip, fits a phone: nothing scrolls sideways, the theme toggle is in view', async ({ page }) => {
  for (const width of [390, 375, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/learn/progress')
    await expect(page.locator('.td-site-header .td-xp-chip')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px`).toBe(0)
    const toggle = (await page.locator('.td-site-header .td-theme-toggle').boundingBox())!
    expect(toggle.x + toggle.width, `${width}px`).toBeLessThanOrEqual(width)
  }
})

test('#1168: on a phone, the home page (no sidebar) has ☰, opening the section links as a modal drawer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/')
  await expect(page.locator('.td-site-header .td-top-nav')).toBeHidden()
  await page.getByRole('button', { name: 'Open menu' }).click()
  const menu = page.getByRole('dialog', { name: 'Menu' })
  await expect(menu).toBeVisible()
  expect(await menu.evaluate((el) => getComputedStyle(el).position)).toBe('fixed')
  await expect(menu.getByRole('link', { name: 'Guide' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeFocused() // focus back on ☰
  // Widened while open (a tablet turned sideways): it closes from 1024px (#1983), and the page isn't left inert (#1331 review)
  await page.getByRole('button', { name: 'Open menu' }).click()
  await expect(menu).toBeVisible()
  await page.setViewportSize({ width: 1100, height: 800 })
  // The menu closes on the media query's change event, after the resize: wait for it rather than read at once
  await expect.poll(() => page.locator('#td_site-menu').evaluate((el) => el.matches(':popover-open'))).toBe(false)
  await expect.poll(() => page.locator('main').evaluate((el) => (el as HTMLElement).inert)).toBe(false)
  // Wider, the section links are in the header and ☰ is gone
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden()
  await expect(page.locator('.td-site-header .td-top-nav')).toBeVisible()
})

test('review: a release page\'s TechArticle points at that release, not the release index', async ({ page }) => {
  const { readdirSync } = await import('node:fs')
  const version = readdirSync(new URL('../dist/client/releases/', import.meta.url)).find((d) => /^\d/.test(d))!
  await page.goto(`/releases/${version}`)
  const data = await page.locator('script[type="application/ld+json"]').evaluateAll((els) => els.map((e) => JSON.parse(e.textContent!)))
  expect(data).toContainEqual(expect.objectContaining({ '@type': 'TechArticle', url: `https://clarusjs.com/releases/${version}` }))
})

test('review: after the skip link, keyboard focus on <main> stays visible', async ({ page }) => {
  await page.goto('/docs-sites/markdown-pages')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.locator('main#td_content')).toBeFocused()
  expect(await page.locator('main#td_content').evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none')
})

test('theme regions: header, sidebar, content and "On this page" at desktop, laptop and tablet widths', async ({ page }) => {
  // Desktop: "On this page" is a column, social links are icons.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/docs-sites/code-blocks')
  const toc = page.getByRole('complementary', { name: 'On this page' })
  await expect(toc).toBeVisible()
  await expect(toc.getByRole('link', { name: 'Code in templates' })).toHaveAttribute('href', '#code-in-templates')
  await expect(page.locator('details.td-toc-inline')).toBeHidden()
  await expect(page.locator('.td-social').getByRole('link', { name: 'npm' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'More links' })).toBeHidden()
  await expect(page.getByRole('navigation', { name: 'Pages' })).toBeVisible()
  // Laptop: the column becomes a box above the content; social links fold into ⋯.
  await page.setViewportSize({ width: 1100, height: 900 })
  await expect(toc).toBeHidden()
  await expect(page.locator('details.td-toc-inline')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Pages' })).toBeVisible()
  await page.getByRole('button', { name: 'More links' }).click()
  await expect(page.locator('#td_more').getByRole('link', { name: 'GitHub' })).toBeVisible()
  await page.keyboard.press('Escape')
  // Tablet: the sidebar is a drawer from ☰.
  await page.setViewportSize({ width: 820, height: 1100 })
  await expect(page.getByRole('navigation', { name: 'Pages' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible()
  // this site's phones and tablets (mobileNav: 'tabs', #1985): "On this page" is the section bar's sheet
  await expect(page.locator('.td-local-nav').getByRole('button', { name: 'On this page' })).toBeVisible()
  // The header stays at the top while reading.
  await page.mouse.wheel(0, 2000)
  await expect(page.locator('header.td-site-header')).toBeInViewport()
})

test('wide screens: the sidebar and the table of contents stay in view under the header, and the header lines up with the page', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 })
  await page.goto('/docs-sites/code-blocks')
  await page.evaluate(() => scrollTo(0, 2000))
  const header = await page.locator('header.td-site-header').boundingBox()
  for (const name of ['Pages', 'On this page']) {
    const box = (await page.getByRole(name === 'Pages' ? 'navigation' : 'complementary', { name }).boundingBox())!
    expect(box.y, name).toBeCloseTo(header!.height, 0)
  }
  // The header's content is as wide as the page below it, not the whole window.
  const docs = (await page.locator('.td-docs').boundingBox())!
  const brand = (await page.locator('.td-site-header .td-brand').boundingBox())!
  const end = (await page.locator('.td-site-header .td-header-end').boundingBox())!
  expect(brand.x).toBeGreaterThanOrEqual(docs.x)
  expect(brand.x).toBeLessThan(docs.x + 32)
  expect(end.x + end.width).toBeLessThanOrEqual(docs.x + docs.width)
  expect(end.x + end.width).toBeGreaterThan(docs.x + docs.width - 32)
})

// Form validation guide: the multi-step demo, run by clarusjs/forms.
async function stepsDemo(page: import('@playwright/test').Page, path = '/guide/form-validation') {
  await page.goto(path)
  const demo = page.locator('cl-island[c="signup-steps"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  return demo
}

test('a requirements list (#1107): form.checklist() ticks each rule as it is typed, rendered before JavaScript, and the first unmet rule is the error', async ({ page }) => {
  await page.goto('/guide/form-validation')
  const demo = page.locator('cl-island[c="password-rules"]')
  const rules = demo.locator('#password-rules li')
  await expect(rules).toHaveText(['At least 8 characters to do', 'One number to do', 'Not your username done']) // server HTML
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  const password = demo.getByLabel('Password')
  await expect(password).toHaveAttribute('aria-describedby', /^password-rules\b/) // and the engine's message element after it
  await password.fill('abcdefgh')
  await expect(rules).toHaveText(['At least 8 characters done', 'One number to do', 'Not your username done'])
  await password.blur()
  await expect(demo.locator('[data-cl-message]')).toHaveText('One number')
  await password.fill('abcdefg1')
  await expect(rules.filter({ hasText: 'One number' })).toHaveAttribute('data-met', '')
  await expect(demo.locator('[data-cl-message]')).toHaveText('')
})

test('forms without a submit option (#859): the engine checks, then the browser sends the form to its action', async ({ page }) => {
  await page.goto('/reference/forms')
  const island = page.locator('cl-island[c="native-search"]')
  await expect(island).toHaveAttribute('data-cl-ready', '')
  const button = island.getByRole('button', { name: 'Search' })
  await button.click()
  // Empty: the engine's error, and no request.
  // The message is outside the label: the field's name stays "Search", not "Search" plus the error.
  await expect(island.getByRole('textbox', { name: 'Search', exact: true })).toHaveAttribute('aria-invalid', 'true')
  await expect(island.locator('[data-cl-message]')).not.toBeEmpty()
  expect(page.url()).not.toContain('q=')
  await island.getByRole('textbox', { name: 'Search' }).fill('signals')
  await button.click()
  await expect(page).toHaveURL(/\/reference\/forms\?q=signals$/)
})

test('#1754: a form whose bound fields name nothing posts without JavaScript, and the endpoint gets the data nested', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/guide/forms-without-js')
  const form = page.locator('form.order-form')
  await expect(form.locator('input')).toHaveCount(3)
  expect(await form.locator('input').evaluateAll((els) => els.map((e) => e.getAttribute('name')))).toEqual(['customer.name', 'rows.0.qty', 'rows.1.qty'])
  await form.getByLabel('Name').fill('Ada')
  await form.getByLabel('Bread').fill('3')
  const [response] = await Promise.all([page.waitForResponse('**/api/demo-order'), form.getByRole('button', { name: 'Order' }).click()])
  expect(await response.json()).toEqual({ received: { customer: { name: 'Ada' }, rows: [{ qty: '1' }, { qty: '3' }] } })
  await context.close()
})

test('#1010: a step you skip is passed over, hidden, and its required field doesn\'t block the submit', async ({ page }) => {
  await page.goto('/guide/multistep-forms')
  const demo = page.locator('cl-island[c="skip-step-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  await demo.getByLabel('Name').fill('Ada')
  await demo.getByRole('button', { name: 'Next' }).first().click()
  await expect(demo.getByRole('group', { name: 'Send' })).toBeVisible()
  await expect(demo.locator('#skip-company')).toBeHidden()
  await demo.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(demo.getByRole('status')).toHaveText('Sent for Ada.')
  // A business account: the company step is a step again, its field required
  await demo.getByRole('group', { name: 'Send' }).getByRole('button', { name: 'Back' }).click()
  await demo.getByLabel('A business account').check()
  await demo.getByRole('group', { name: 'Your account' }).getByRole('button', { name: 'Next' }).click()
  await expect(demo.getByRole('group', { name: 'Your company' })).toBeVisible()
  await demo.getByRole('group', { name: 'Your company' }).getByRole('button', { name: 'Next' }).click()
  await expect(demo.getByLabel('Company')).toBeFocused()
  await expect(demo.getByLabel('Company')).toHaveAttribute('aria-invalid', 'true')
})

// #858 A6: the demos' personal fields say what they hold, so browsers and password managers can fill them (WCAG 1.3.5)
test('#858 A6: the signup demo\'s fields carry autocomplete tokens', async ({ page }) => {
  await page.goto('/guide/multistep-forms')
  for (const [id, token] of [['signup-name', 'name'], ['signup-email', 'email'], ['signup-username', 'username']]) await expect(page.locator('#' + id)).toHaveAttribute('autocomplete', token!)
  // and each step's legend says where it is, as the guide asks
  await expect(page.locator('form.steps-form legend')).toHaveText(['Step 1 of 3: Your details', 'Step 2 of 3: Your account', 'Step 3 of 3: Confirm'])
})

// #1713 review: each address row is its own autocomplete section, so a browser fills one saved address per row
test('#1713 review: the application demo\'s address fields carry a section per row', async ({ page }) => {
  await page.goto('/guide/multistep-forms')
  const fields = page.locator('[id^="apply-street-"], [id^="apply-city-"], [id^="apply-postcode-"]')
  expect(await fields.count()).toBeGreaterThan(0)
  for (const f of await fields.all()) {
    const row = (await f.getAttribute('id'))!.replace(/^apply-\w+-/, '')
    await expect(f).toHaveAttribute('autocomplete', new RegExp(`^section-a${row} (street-address|address-level2|postal-code)$`))
  }
})

test('multistep forms (#722): each step legend takes focus as it shows; the review lists the values and Edit goes back; axe passes', async ({ page }) => {
  const demo = await stepsDemo(page, '/guide/multistep-forms')
  await demo.getByLabel('Name', { exact: true }).fill('Ada')
  await demo.getByLabel('Email', { exact: true }).fill('ada@example.com')
  await demo.getByRole('button', { name: 'Next' }).first().click()
  await expect(demo.locator('#signup-account legend')).toBeFocused() // a screen reader hears the step's name
  await demo.getByLabel('Username', { exact: true }).fill('ada')
  await demo.getByLabel('Plan', { exact: true }).selectOption('pro')
  await demo.locator('#signup-account').getByRole('button', { name: 'Next' }).click()
  await expect(demo.locator('#signup-confirm legend')).toBeFocused()
  const review = demo.locator('.steps-review')
  await expect(review.locator('dd').filter({ hasText: 'ada@example.com' })).toHaveCount(1)
  await expect(review.locator('dd').filter({ hasText: /^pro$/ })).toHaveCount(1)
  await review.getByRole('button', { name: 'Edit Username' }).click()
  await expect(demo.locator('#signup-account')).toBeVisible()
  await expect(demo.locator('#signup-account legend')).toBeFocused()
  await expect(page).toHaveURL(/#signup-account$/)
  const { violations } = await (await axe(page)).disableRules(['color-contrast']).analyze() // contrast: #122
  expect(violations).toEqual([])
})

test('multistep forms (#858): the browser\'s Back from a field in a step focuses the step it lands on, not <body>', async ({ page }) => {
  const demo = await stepsDemo(page, '/guide/multistep-forms')
  await demo.getByLabel('Name', { exact: true }).fill('Ada')
  await demo.getByLabel('Email', { exact: true }).fill('ada@example.com')
  await demo.getByRole('button', { name: 'Next' }).first().click()
  await demo.getByLabel('Username', { exact: true }).focus()
  await page.goBack()
  await expect(demo.locator('#signup-details')).toBeVisible()
  await expect(demo.locator('#signup-details legend')).toBeFocused()
})

test('multistep forms: steps as components in one island; each binds its part with [(value)], data-cl-step on the tag makes it a step; addresses: 1 to 5, one default', async ({ page }) => {
  await page.goto('/guide/multistep-forms')
  const demo = page.locator('cl-island[c="apply-form"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  await expect(demo.locator('cl-island[c="apply-applicant"] > fieldset#apply-applicant[data-cl-step]')).toHaveCount(1) // the id and data-cl-step written on the parent's tag, on the component's root
  await demo.getByRole('button', { name: 'Next' }).click()
  await expect(demo.getByLabel('Full name')).toBeFocused() // checked: the step's first error
  await demo.getByLabel('Full name').fill('Ada Lovelace')
  await demo.getByLabel('Email', { exact: true }).fill('ada@example.com')
  await demo.getByRole('button', { name: 'Next' }).click()
  const step = demo.locator('#apply-addresses')
  await expect(step.locator('legend').first()).toBeFocused()
  await expect(page).toHaveURL(/#apply-addresses$/)
  const rows = step.locator('fieldset.address')
  await expect(rows).toHaveCount(1)
  await expect(step.getByRole('button', { name: 'Remove address 1' })).toBeDisabled() // at least one
  const add = step.getByRole('button', { name: 'Add an address' })
  for (let i = 0; i < 4; i++) await add.click()
  await expect(rows).toHaveCount(5)
  await expect(add).toBeDisabled() // at most five
  await step.getByRole('button', { name: 'Remove address 5' }).click()
  await step.getByRole('button', { name: 'Remove address 4' }).click()
  await step.getByRole('button', { name: 'Remove address 3' }).click()
  await expect(rows).toHaveCount(2)
  await expect(add).toBeEnabled()
  await rows.nth(0).getByLabel('Street').fill('12 St James Square')
  await rows.nth(0).getByLabel('City').fill('London')
  await rows.nth(0).getByLabel('Postcode').fill('SW1Y 4LB')
  await rows.nth(1).getByLabel('Street').fill('1 Marylebone Road')
  await rows.nth(1).getByLabel('City').fill('London')
  await demo.getByRole('button', { name: 'Next' }).click()
  await expect(rows.nth(1).getByLabel('Postcode')).toBeFocused() // a row's empty field stops Next
  await rows.nth(1).getByLabel('Postcode').fill('NW1 5LR')
  await rows.nth(1).getByLabel('Default address').check()
  await expect(rows.nth(1).locator('legend')).toHaveText('Address 2 (default)')
  await expect(rows.nth(0).locator('legend')).toHaveText('Address 1')
  await step.getByRole('button', { name: 'Remove address 2' }).click() // the default goes: the one left becomes it
  await expect(rows.nth(0).locator('legend')).toHaveText('Address 1 (default)')
  await demo.getByRole('button', { name: 'Next' }).click()
  const review = demo.locator('#apply-review')
  await expect(review.locator('legend')).toBeFocused()
  await expect(review).toContainText('Ada Lovelace') // the components wrote their parts back to the parent's state
  await expect(review).toContainText('12 St James Square, London SW1Y 4LB')
  await expect(review).not.toContainText('Marylebone')
  await review.getByRole('button', { name: 'Send application' }).click()
  await expect(demo.getByRole('status')).toHaveText('Thanks, Ada Lovelace: we got your application.')
  const { violations } = await (await axe(page)).include('cl-island[c="apply-form"]').disableRules(['color-contrast']).analyze() // contrast: #122
  expect(violations).toEqual([])
})

test('multistep forms: a step check asks the (pretend) server on Next; its error lands on the field and keeps the step', async ({ page }) => {
  await page.goto('/guide/multistep-forms')
  const demo = page.locator('cl-island[c="apply-form"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  await demo.getByLabel('Full name').fill('Ada Lovelace')
  const email = demo.getByLabel('Email', { exact: true })
  await email.fill('taken@example.com')
  await demo.getByRole('button', { name: 'Next' }).click()
  await expect(demo.locator('#apply-applicant')).toContainText('An application with this email is already in.')
  await expect(email).toBeFocused()
  await expect(demo.locator('#apply-addresses')).toBeHidden()
  await email.fill('ada@example.com')
  await expect(demo.locator('#apply-applicant')).not.toContainText('already in') // a changed value clears it
  await demo.getByRole('button', { name: 'Next' }).click()
  await expect(demo.locator('#apply-addresses legend').first()).toBeFocused()
})

test('multistep forms: the application demo\'s schema (one, in the component that calls form()) puts its messages inside the step components', async ({ page }) => {
  await page.goto('/guide/multistep-forms')
  const demo = page.locator('cl-island[c="apply-form"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  await demo.getByLabel('Full name').fill('Ada Lovelace')
  await demo.getByLabel('Email', { exact: true }).fill('ada@example.com')
  await demo.getByRole('button', { name: 'Next' }).click()
  const row = demo.locator('#apply-addresses fieldset.address').first()
  await row.getByLabel('Street').fill('12 St James Square')
  await row.getByLabel('City').fill('London')
  await row.getByLabel('Postcode').fill('!!') // the field's own check (required) passes; the schema's doesn't
  await demo.getByRole('button', { name: 'Next' }).click()
  await expect(row).toContainText('Use 3 to 10 letters, digits or spaces.') // addresses.0.postcode, in the component
  await expect(row.getByLabel('Postcode')).toBeFocused()
  await row.getByLabel('Postcode').fill('SW1Y 4LB')
  await demo.getByRole('button', { name: 'Next' }).click()
  await expect(demo.locator('#apply-review legend')).toBeFocused()
})

test('multistep forms: steps as islands of their own, one form through a store; each step marks itself and connects with [engine]', async ({ page }) => {
  await page.goto('/guide/multistep-forms')
  const demo = page.locator('form.booking-form')
  const attendee = demo.locator('cl-island[c="booking-attendee"]')
  const tickets = demo.locator('cl-island[c="booking-tickets"]')
  await expect(attendee).toHaveAttribute('data-cl-ready', '')
  await expect(tickets).toHaveAttribute('data-cl-ready', '')
  await expect(tickets.locator('#booking-tickets')).toBeHidden() // one step at a time, across islands
  await attendee.getByRole('button', { name: 'Next' }).click()
  await expect(attendee.getByLabel('Name', { exact: true })).toBeFocused()
  await attendee.getByLabel('Name', { exact: true }).fill('Grace Hopper')
  await attendee.getByLabel('Email', { exact: true }).fill('grace@example.com')
  await attendee.getByRole('button', { name: 'Next' }).click()
  await expect(tickets.locator('legend')).toBeFocused()
  await expect(page).toHaveURL(/#booking-tickets$/)
  await tickets.getByLabel('Ticket').selectOption('workshop')
  await tickets.getByRole('button', { name: 'Book' }).click()
  await expect(tickets.getByRole('status')).toHaveText('Booked: 1 workshop ticket for Grace Hopper.') // one state, written by both islands
})

test('#1842: a link to a later step, with the earlier one empty, opens the earlier step and replaces the hash', async ({ page }) => {
  const demo = await stepsDemo(page, '/guide/multistep-forms#signup-confirm')
  await expect(demo.locator('#signup-details')).toBeVisible()
  await expect(demo.locator('#signup-confirm')).toBeHidden()
  await expect(page).toHaveURL(/#signup-details$/)
  await expect(demo.locator('#signup-details [aria-invalid="true"]')).toHaveCount(0) // nothing typed: no errors shown yet
  await demo.getByLabel('Name', { exact: true }).fill('Ada')
  await demo.getByLabel('Email', { exact: true }).fill('ada@example.com')
  await demo.getByRole('button', { name: 'Next' }).first().click()
  await expect(page).toHaveURL(/#signup-account$/)
  await page.goBack()
  await expect(page).toHaveURL(/#signup-details$/) // the later step's entry was replaced, not kept behind it
})

test('multistep forms (#858): Enter in a field of the first step means Next: no later step is checked or sent', async ({ page }) => {
  const demo = await stepsDemo(page, '/guide/multistep-forms')
  await demo.getByLabel('Name', { exact: true }).fill('Ada')
  await demo.getByLabel('Email', { exact: true }).fill('ada@example.com')
  await demo.getByLabel('Email', { exact: true }).press('Enter')
  await expect(demo.locator('#signup-account legend')).toBeFocused()
  await expect(page).toHaveURL(/#signup-account$/)
  await expect(demo.locator('#signup-account [aria-invalid="true"]')).toHaveCount(0) // not checked before it's seen
})

test('form validation: Next stays on a step with errors, shown on their fields and focused; then moves on, in the hash', async ({ page }) => {
  const demo = await stepsDemo(page)
  await expect(demo.locator('#signup-details')).toBeVisible()
  await expect(demo.locator('#signup-account')).toBeHidden()
  await demo.getByRole('button', { name: 'Next' }).first().click()
  const name = demo.getByLabel('Name', { exact: true })
  await expect(name).toBeFocused()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  const message = demo.locator('#signup-details [data-cl-message]').first()
  await expect(message).toBeVisible()
  await expect(name).toHaveAttribute('aria-describedby', (await message.getAttribute('id'))!)
  await name.fill('Ada')
  await demo.getByLabel('Email', { exact: true }).fill('ada@example.com')
  await expect(name).not.toHaveAttribute('aria-invalid', 'true')
  await demo.getByRole('button', { name: 'Next' }).first().click()
  await expect(demo.locator('#signup-account')).toBeVisible()
  await expect(page).toHaveURL(/#signup-account$/)
  await demo.getByRole('button', { name: 'Back' }).first().click()
  await expect(page).toHaveURL(/#signup-details$/)
  await page.goBack()
  await expect(page).toHaveURL(/#signup-account$/)
  await expect(demo.locator('#signup-account')).toBeVisible()
})

test('form validation: a step\'s hash opens it; a heading\'s hash leaves the form on its first step', async ({ page }) => {
  // After the load (a link on the page, Back): a load on it with the earlier step empty opens that one (#1842, above)
  let demo = await stepsDemo(page)
  await page.evaluate(() => { location.hash = '#signup-account' })
  await expect(demo.locator('#signup-account')).toBeVisible()
  await expect(demo.locator('#signup-details')).toBeHidden()
  const heading = await page.locator('main h2[id]').first().getAttribute('id')
  await page.goto('/guide/forms') // a real load next, not a hash change on the same page
  demo = await stepsDemo(page, `/guide/form-validation#${heading}`)
  await expect(demo.locator('#signup-details')).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`#${heading}$`))
})

test('form validation: submit from the last step goes to the first error, with a summary linking to every field', async ({ page }) => {
  const demo = await stepsDemo(page)
  await page.evaluate(() => { location.hash = '#signup-confirm' }) // after the load: on a load, #1842 opens the first step
  await demo.getByRole('button', { name: 'Create account' }).click()
  await expect(demo.locator('#signup-details')).toBeVisible()
  await expect(demo.getByLabel('Name', { exact: true })).toBeFocused()
  const summary = demo.locator('.steps-summary') // a summary, not an alert (#858 A3)
  await expect(summary.getByRole('link')).toHaveCount(5) // name, email, username, plan, terms
  await summary.getByRole('link', { name: /terms/i }).click()
  await expect(demo.locator('#signup-confirm')).toBeVisible()
  await expect(demo.getByLabel(/terms/i)).toBeFocused()
})

test('#1755 form validation: an error shown on blur is said once in the page\'s polite status region', async ({ page }) => {
  const demo = await stepsDemo(page)
  const live = page.locator('[data-cl-live]')
  await expect(live).toHaveRole('status') // in the accessibility tree before anything is said, so a screen reader hears it
  const name = demo.getByLabel('Name', { exact: true })
  await name.fill('A')
  await name.fill('')
  await name.blur()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  const message = await name.evaluate((el) => document.getElementById(el.getAttribute('aria-describedby')!.split(' ').at(-1)!)!.textContent)
  expect(message).not.toBe('')
  await expect(live).toHaveText(message!)
  await expect(page.getByRole('status').filter({ hasText: message! })).toHaveCount(1)
})

test('form validation: an async check (a taken username) and a server error land on their fields', async ({ page }) => {
  const demo = await stepsDemo(page)
  await demo.getByLabel('Name', { exact: true }).fill('Ada')
  await demo.getByLabel('Email', { exact: true }).fill('taken@example.com')
  await demo.getByRole('button', { name: 'Next' }).first().click()
  await expect(demo.locator('#signup-account')).toBeVisible()
  const username = demo.getByLabel('Username', { exact: true })
  await username.fill('admin')
  await username.blur()
  await expect(demo.locator('#signup-account')).toContainText('That username is taken.')
  await username.fill('ada')
  await demo.getByLabel('Plan', { exact: true }).selectOption('pro')
  await demo.getByRole('button', { name: 'Next' }).first().click()
  await expect(demo.locator('#signup-confirm')).toBeVisible()
  await demo.getByLabel(/terms/i).check()
  await demo.getByRole('button', { name: 'Create account' }).click()
  // The (pretend) server says the email is registered: back to that field.
  await expect(demo.locator('#signup-details')).toBeVisible()
  await expect(demo.getByLabel('Email', { exact: true })).toBeFocused()
  await expect(demo.locator('#signup-details')).toContainText('That email is already registered.')
  await demo.getByLabel('Email', { exact: true }).fill('ada@example.com')
  await demo.getByRole('button', { name: 'Next' }).first().click()
  await expect(demo.locator('#signup-account')).toBeVisible() // next() is async (it waits for the schema)
  await demo.getByRole('button', { name: 'Next' }).first().click()
  await expect(demo.locator('#signup-confirm')).toBeVisible()
  await demo.getByRole('button', { name: 'Create account' }).click()
  await expect(demo.getByRole('status')).toHaveText('Welcome, Ada!')
})

test('editor setup: the language server, and setup for each editor', async ({ page }) => {
  await page.goto('/guide/editor')
  for (const name of ['The language server', 'Neovim', 'Helix', 'JetBrains IDEs', 'Zed', 'Sublime Text']) {
    await expect(page.getByRole('heading', { name: new RegExp(`^${name}`) })).toBeVisible() // headings end with their permalink
  }
  await expect(page.locator('main')).toContainText('clarusjs-ls --stdio')
  await expect(page.locator('main')).toContainText('npm install -g @clarusjs/language-server')
  await expect(page.locator('main')).toContainText('queries/tscl/highlights.scm')
  await expect(page.locator('main')).toContainText('typescript@7.1.0-beta')
  await expect(page.locator('main')).toContainText('js/ts.experimental.useTsgo')
  await expect(page.locator('main')).toContainText('contentMappers')
  await expect(page.locator('main')).toContainText('it needs no --runExternalCode')
  await expect(page.locator('main')).toContainText('Language ID')
  await expect(page.locator('main')).toContainText('verified in JetBrains')
})

test('#258 fetching: cards batch into one request, the feed waits on the user and retries, refresh refetches', async ({ page }) => {
  // Server HTML: each island's loading state, no data (nothing is fetched while server-rendering).
  const html = (await (await page.request.get('/guide/fetching')).text()).replace(/<!--.*?-->/g, '') // hole markers out
  expect(html).toContain('Loading visits')
  expect(html).not.toContain('12,400')
  const keys: string[] = []
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname === '/api/demo-stats') keys.push(u.searchParams.get('keys')!) })
  const errors: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && !/503/.test(m.text())) errors.push(m.text()) })
  await page.goto('/guide/fetching')
  await expect(page.locator('#stat-visits')).toContainText('12,400')
  await expect(page.locator('#stat-signups')).toContainText('318')
  await expect(page.locator('#stat-revenue')).toContainText('$9,200')
  const cards = keys.filter((k) => /visits|signups|revenue/.test(k))
  expect(cards).toHaveLength(1) // one request for the three cards, in the order they attached
  expect(cards[0]!.split(',').sort()).toEqual(['revenue', 'signups', 'visits'])
  // The feed waits for the user (chained), and its first request fails once: it's retried.
  await expect(page.locator('#user-panel')).toContainText('Ada')
  await expect(page.locator('#activity li')).toHaveCount(3)
  expect(keys.filter((k) => k.startsWith('activity'))).toHaveLength(2)
  expect(keys.indexOf('user')).toBeLessThan(keys.findIndex((k) => k.startsWith('activity')))
  // Refresh: the user panel asks again.
  const before = keys.filter((k) => k === 'user').length
  await page.locator('#user-panel button', { hasText: 'Refresh' }).click()
  await expect.poll(() => keys.filter((k) => k === 'user').length).toBe(before + 1)
  expect(errors).toEqual([])
})

test('#287 caching: seen pages make no request, invalidate refetches what\'s shown', async ({ page }) => {
  const asked: string[] = [] // the page param of each list request (renames, and the @await demo's size=3, left out)
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname === '/api/demo-records' && r.method() === 'GET' && u.searchParams.get('size') === '10') asked.push(u.searchParams.get('page')!) })
  await page.goto('/guide/fetching#caching')
  const list = page.locator('#record-list')
  await expect(list.locator('li').first()).toHaveText('Record 1')
  await expect.poll(() => asked).toEqual(['1', '2']) // page 1, and page 2 prefetched
  await list.getByRole('button', { name: 'Next' }).click()
  await expect(list.locator('li').first()).toHaveText(/^Record 11( \(renamed\))?$/)
  await list.getByRole('button', { name: 'Previous' }).click()
  await expect(list.locator('li').first()).toHaveText('Record 1')
  await list.getByRole('button', { name: 'Next' }).click()
  await expect(list.locator('li').first()).toHaveText(/^Record 11( \(renamed\))?$/)
  await expect.poll(() => asked.filter((p) => p === '1' || p === '2').length).toBe(2) // seen pages: from the cache
  expect(asked).toContain('3') // page 3 prefetched while on page 2
  // Edit: rename the first row on screen, then invalidate(['records']): the page on screen fetches again.
  const before = asked.length
  await list.getByRole('button', { name: 'Rename the first row' }).click()
  await expect(list.locator('li').first()).toHaveText('Record 11 (renamed)')
  expect(asked.slice(before)[0]).toBe('2') // the page on screen first (the next one is prefetched again after)
  expect(asked.slice(before)).not.toContain('1')
  await list.getByRole('button', { name: 'Previous' }).click() // page 1 was invalidated too: fetched on use
  await expect(list.locator('li').first()).toHaveText('Record 1')
  await expect.poll(() => asked.slice(before)).toContain('1')
})

test('quiz text from Markdown shows as written: `<script>` in an option is <script>, not &lt;script&gt;', async ({ page }) => {
  await page.goto('/learn/first-island#quiz')
  const quiz = page.locator('.quiz')
  await expect(quiz.getByRole('radio', { name: 'Only components with a <script>' })).toHaveCount(1)
  await quiz.locator('summary', { hasText: 'Show the answer' }).click()
  await expect(quiz.locator('.quiz-correct')).toHaveText('Answer: Only components with a <script>')
  await expect(quiz).not.toContainText('&lt;')
})

test('#284: every @see link in the packages\' JSDoc lands on a page with that section', async ({ page }) => {
  const { readdirSync, readFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const root = new URL('../../', import.meta.url).pathname
  const links = new Set<string>()
  for (const pkg of ['clarusjs', 'content', 'theme-docs']) {
    const dir = join(root, pkg, 'src')
    for (const f of readdirSync(dir, { recursive: true }) as string[]) {
      if (!/\.(ts|tscl)$/.test(f)) continue
      for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/@see https:\/\/clarusjs\.com(\/[^\s)*]*)/g)) links.add(m[1]!)
    }
  }
  expect(links.size).toBeGreaterThan(20)
  for (const link of links) {
    const [path, anchor] = link.split('#')
    const res = await page.request.get(path!)
    expect(res.status(), link).toBe(200)
    if (anchor) expect(await res.text(), link).toContain(`id="${anchor}"`)
  }
})

test('#249 lists: $count, $first, $last, $even and $odd follow the list in an island', async ({ page }) => {
  await page.goto('/guide/lists')
  const demo = page.locator('#row-names')
  await expect(page.locator('cl-island[c="row-names"]')).toHaveAttribute('data-cl-ready', '')
  await expect(demo.locator('li')).toHaveText(['1 of 2 · first · even', '2 of 2 · last · odd'])
  await demo.getByRole('button', { name: 'Add a row' }).click()
  await expect(demo.locator('li')).toHaveText(['1 of 3 · first · even', '2 of 3 · odd', '3 of 3 · last · even'])
})

test('#585 lists: a nested @for numbers its rows with the outer index (let s = $index), and renumbers when rows move', async ({ page }) => {
  await page.goto('/guide/lists#nested-loops')
  const demo = page.locator('#nested-rows')
  await expect(demo.locator('.n')).toHaveText(['1.1', '1.2', '2.1']) // the server's render
  await expect(page.locator('cl-island[c="nested-rows"]')).toHaveAttribute('data-cl-ready', '')
  await demo.getByRole('button', { name: 'Add a section at the top' }).click()
  await expect(demo.locator('.n')).toHaveText(['1.1', '2.1', '2.2', '3.1'])
})

test('#259 h(): the playground builds HTML in load() with h(), and the page shows it as HTML (text stays escaped)', async ({ page }) => {
  await page.goto('/server-demo?name=%3Cb%3EAda%3C%2Fb%3E')
  const built = page.locator('#h-built')
  await expect(built.locator('.pill')).toHaveText('<b>Ada</b>') // a real pill; the name inside it is text
  await expect(built.locator('b')).toHaveCount(0)
  await expect(built.locator('em')).toHaveText('built with h()')
})

test('#241 forms: a checkbox group and the languages combobox bind arrays, starting from the server\'s selection', async ({ page }) => {
  // Before JavaScript: the server already rendered the choices (the checkbox checked, the language's chip).
  const html = (await (await page.request.get('/guide/forms')).text()).replace(/<!--.*?-->/g, '')
  expect(html).toMatch(/<span[^>]*data-part="chip"[^>]*>English\s*<button/)
  await page.goto('/guide/forms')
  const form = page.locator('form.signup').first()
  await expect(page.locator('cl-island[c="signup-form"]').first()).toHaveAttribute('data-cl-ready', '')
  const out = form.locator('.signup-lists')
  await expect(out).toHaveText("Topics: news · Languages: en")
  await form.getByRole('checkbox', { name: 'Releases' }).check()
  await form.getByRole('checkbox', { name: 'News' }).uncheck()
  const languages = form.getByRole('combobox', { name: 'Languages' })
  await languages.fill('kis')
  await languages.press('Enter')
  await expect(out).toHaveText('Topics: releases · Languages: en, sw')
})

test('#153: code in .tscl pages is highlighted like Markdown, and passes the contrast check', async ({ page }) => {
  for (const path of ['/', '/guide/explained', '/guide/verbatim']) {
    await page.goto(path)
    const block = page.locator('.code-block.language-tscl pre.shiki').first()
    await expect(block, path).toBeVisible()
    if (path === '/guide/verbatim') {
      // The sample is a <code verbatim> element: its tags are coloured, its content is text, as in the editor (#880·9).
      await expect(block.locator('span[style*="--shiki-light"]').filter({ hasText: 'code' }).first()).toBeVisible()
      await expect(block.locator('.line').nth(1).locator('span[style*="--shiki-light"]')).toHaveCount(0)
    } else expect(await block.locator('span[style*="--shiki-light"]').count(), path).toBeGreaterThan(3)
    // The text is the code as written: holes and directives shown, not run.
    if (path === '/') await expect(block).toContainText('@input start: number = 0')
    if (path === '/') await expect(block).toContainText('Clicked {{ count }} times')
    const results = await new AxeBuilder({ page }).include('.code-block.language-tscl').withRules(['color-contrast']).analyze()
    expect(results.violations, path).toEqual([])
  }
})

test('#145: Markdown pages use components by tag, without importing them', async ({ page }) => {
  const source = readFileSync(resolve(import.meta.dirname, '../src/pages/guide/fetching.md'), 'utf8')
  expect(source).not.toMatch(/^@import statCard\b/m)
  await page.goto('/guide/fetching')
  await expect(page.locator('cl-island[c="statCard"], cl-island[c="stat-card"]').first()).toBeAttached()
  await page.goto('/guide/getting-started')
  await expect(page.locator('.pm-tabs').first()).toBeVisible() // the package-manager tabs, imported by their tag
})

test('#50: llms.txt lists the docs for AI tools, and llms-full.txt has their text', async ({ request }) => {
  const index = await (await request.get('/llms.txt')).text()
  expect(index.startsWith('# clarusjs\n\n> A compiler for .tscl components')).toBe(true)
  expect(index).toMatch(/^## Introduction$/m)
  expect(index).toContain('- [Getting started](https://clarusjs.com/guide/getting-started): Create a clarusjs project with Vite (or from a Vite template), write your first page and run it.')
  expect(index).not.toContain('/404')
  const full = await (await request.get('/llms-full.txt')).text()
  expect(full).toContain('Source: https://clarusjs.com/guide/getting-started\n\n# Getting started')
  expect(full).not.toContain('description: "Create a clarusjs project') // no frontmatter
  expect(full).toContain('Source: https://clarusjs.com/guide/explained') // a template page, as its text
})

test('#93: the server demo remembers your name in a cookie, set by its load()', async ({ page, context }) => {
  await page.goto('/server-demo?name=Ada')
  await expect(page.locator('#greeting')).toHaveText('Hello, Ada!')
  const cookie = (await context.cookies()).find((c) => c.name === 'playground-name')
  expect(cookie?.value).toBe('Ada')
  expect(cookie?.httpOnly).toBe(true)
  expect(cookie?.sameSite).toBe('Lax')
  await page.goto('/server-demo')
  await expect(page.locator('#greeting')).toHaveText('Hello, Ada!')
  // A blank name forgets it.
  await page.goto('/server-demo?name=%20')
  await expect(page.locator('#greeting')).toContainText('Type a name')
  expect((await context.cookies()).some((c) => c.name === 'playground-name')).toBe(false)
})

test('#95: the demo endpoints answer reads and same-site writes, and refuse a cross-site write', async ({ request }) => {
  const stats = await request.get('/api/demo-stats?keys=visits')
  expect(await stats.json()).toEqual({ visits: 12400 })
  const base = new URL(test.info().project.use.baseURL!).origin
  const ok = await request.post('/api/demo-records', { headers: { origin: base }, data: { rename: 3 } })
  expect(await ok.json()).toEqual({ ok: true })
  const evil = await request.post('/api/demo-records', { headers: { origin: 'https://evil.example' }, data: { rename: 4 } })
  expect(evil.status()).toBe(403)
  expect((await request.put('/api/demo-records', { headers: { origin: base } })).status()).toBe(405)
})

test('#896: handle() changes the answer through resolve(): server answers say they vary by cookie', async ({ request }) => {
  const stats = await request.get('/api/demo-stats?keys=visits')
  expect(stats.headers()['vary']).toContain('Cookie')
})

test('#96: the auth guide signs in through an endpoint; the HttpOnly cookie keeps you signed in; sign out', async ({ page, context }) => {
  await page.goto('/guide/auth')
  const demo = page.locator('.sign-in-demo')
  await demo.getByLabel('Name').fill('Grace')
  await demo.getByRole('button', { name: 'Sign in' }).click()
  await expect(demo.locator('.signed-in')).toHaveText('Signed in as Grace.')
  const cookie = (await context.cookies()).find((c) => c.name === 'demo-user')
  expect(cookie?.httpOnly).toBe(true)
  // #896·3: signed: the name is readable, with its signature after it
  expect(decodeURIComponent(cookie!.value)).toMatch(/^Grace\.[\w-]{43}$/)
  expect(await page.evaluate(() => document.cookie)).not.toContain('demo-user') // scripts can't read it
  await page.reload()
  await expect(demo.locator('.signed-in')).toHaveText('Signed in as Grace.')
  await demo.getByRole('button', { name: 'Sign out' }).click()
  await expect(demo.getByRole('button', { name: 'Sign in' })).toBeVisible()
  expect((await context.cookies()).some((c) => c.name === 'demo-user')).toBe(false)
})

test('#896·3: an edited signed cookie doesn\'t verify: the Auth demo reads as signed out', async ({ page, context }) => {
  await page.goto('/guide/auth')
  const demo = page.locator('.sign-in-demo')
  await demo.getByLabel('Name').fill('Grace')
  await demo.getByRole('button', { name: 'Sign in' }).click()
  await expect(demo.locator('.signed-in')).toHaveText('Signed in as Grace.')
  const cookie = (await context.cookies()).find((c) => c.name === 'demo-user')!
  // the same signature on another name: what a visitor would try
  await context.addCookies([{ ...cookie, value: encodeURIComponent(decodeURIComponent(cookie.value).replace(/^Grace/, 'Admin')) }])
  await page.reload()
  await expect(demo.getByRole('button', { name: 'Sign in' })).toBeVisible()
  expect(await (await page.request.get('/api/demo-session')).json()).toEqual({ user: null })
})

test('#97: a component loads its own data (the latest release), without the page passing it', async ({ page }) => {
  await page.goto('/releases')
  const latest = page.locator('.latest-release')
  const first = await page.locator('.releases li a').first().textContent()
  await expect(latest).toContainText(`Latest: ${first}`)
  await expect(latest).toContainText(/with \d+ changes/)
})

test("#361: the site's own footer, in place of the theme's, on every kind of page", async ({ page }) => {
  for (const path of ['/', '/guide/islands', '/learn/progress']) {
    await page.goto(path)
    const footer = page.locator('footer.td-site-footer')
    await expect(footer, path).toContainText('MIT licensed')
    await expect(footer.getByRole('link', { name: 'For AI agents' }), path).toHaveAttribute('href', '/guide/ai-coding')
  }
})

test('#369: the sidebar as designed: groups collapse, the current one is open; search is the header\'s', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/guide/islands')
  const group = (title: string) => page.locator(`#td_sidebar details[data-group="${title}"]`)
  await expect(group('Interactivity')).toHaveAttribute('open', '')
  await expect(group('Site quality')).not.toHaveAttribute('open')
  await expect(group('Site quality').locator('a').first()).toBeHidden()
  await group('Site quality').locator('summary').click()
  await expect(group('Site quality').locator('a').first()).toBeVisible()
  await expect(page.locator('#td_sidebar a[aria-current="page"]')).toHaveText('Islands')
  await expect(page.locator('#td_sidebar a[href="/guide/tailwind"] .badge')).toHaveText('New')
  // Search: the header's button, beside the sidebar too.
  await expect(page.locator('#td_sidebar [data-search-open]')).toHaveCount(0)
  await page.locator('.td-site-header .td-search-button').click()
  await expect(page.locator('dialog.td-search-dialog')).toBeVisible()
  await expect(page.locator('dialog.td-search-dialog input')).toBeFocused()
})

// API routes and the server pages have their own group, open, after Interactivity: not the end of Build & deploy
test('the Guide sidebar has a Server & APIs group, open, listing the endpoint pages', async ({ page }) => {
  await page.goto('/guide/islands')
  const groups = page.locator('#td_sidebar details[data-group]')
  const names = await groups.evaluateAll((all) => all.map((d) => d.getAttribute('data-group')))
  expect(names.indexOf('Server & APIs')).toBe(names.indexOf('Interactivity') + 1)
  const api = page.locator('#td_sidebar details[data-group="Server & APIs"]')
  await expect(api).toHaveAttribute('open', '')
  await expect(api.locator('a')).toHaveText(['API routes', 'Auth and cookies', 'Uploads', 'Storage', 'Files in a bucket', 'Cloudinary', 'Streaming', 'Scheduled work', 'Background work', 'Template engines', 'Emails'])
})

test('#369: a page in a collapsed group opens it', async ({ page }) => {
  await page.goto('/guide/deploy')
  await expect(page.locator('#td_sidebar details[data-group="Build & deploy"]')).toHaveAttribute('open', '')
})

for (const [label, width] of [['desktop', 1280], ['drawer', 390]] as const) {
  test(`#1498: a group inside a group: a nested list with its own disclosure, open on its pages (${label})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/docs-sites/sidebar')
    if (width < 1024) {
      await page.locator('.td-local-section').focus()
      await page.keyboard.press('Enter') // by keyboard, so focus stays visible
    }
    // Theme › Lessons: an item of Theme's list holding a <details> and its own list, closed until opened.
    const lessons = page.locator('#td_sidebar details[data-group="Theme"] > ul > li > details[data-group="Lessons"]')
    const summary = lessons.locator('> summary')
    await expect(lessons).not.toHaveAttribute('open')
    await expect(lessons.locator('a').first()).toBeHidden()
    // A disclosure by keyboard: Enter on the focused summary opens it, and the browser exposes it as expanded.
    await summary.focus()
    await expect(summary).toBeFocused()
    // The summary is the disclosure button: the browser exposes its expanded state (no aria-expanded attribute needed).
    const expanded = async () => {
      const cdp = await page.context().newCDPSession(page)
      const { root } = await cdp.send('DOM.getDocument')
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#td_sidebar details[data-group="Lessons"] > summary' })
      const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })
      await cdp.detach()
      return nodes[0]!.properties?.find((p) => p.name === 'expanded')?.value.value
    }
    expect(await expanded()).toBe(false)
    expect(await summary.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid') // focus visible
    await page.keyboard.press('Enter')
    await expect(lessons).toHaveAttribute('open', '')
    expect(await expanded()).toBe(true)
    await expect(lessons.getByRole('link', { name: 'Quizzes' })).toBeVisible()
    // Nested one step further in than its parent's pages.
    const [outer, inner] = await Promise.all([
      page.locator('#td_sidebar details[data-group="Theme"] a[href="/docs-sites/sidebar"]').evaluate((a) => a.getBoundingClientRect().left),
      lessons.getByRole('link', { name: 'Quizzes' }).evaluate((a) => a.getBoundingClientRect().left),
    ])
    expect(inner).toBeGreaterThan(outer)
    await page.keyboard.press('Enter')
    await expect(lessons).not.toHaveAttribute('open')
    // On one of its pages the chain is open and the page marked; prev/next walk into and out of it.
    await page.goto('/docs-sites/quizzes')
    if (width < 1024) await page.locator('.td-local-section').click()
    await expect(page.locator('#td_sidebar details[data-group="Theme"]')).toHaveAttribute('open', '')
    await expect(lessons).toHaveAttribute('open', '')
    await expect(lessons.locator('a[aria-current="page"]')).toHaveText('Quizzes')
    await expect(page.locator('.td-pager a.td-prev')).toHaveAttribute('href', '/docs-sites/lessons')
    await expect(page.locator('.td-pager a.td-next')).toHaveAttribute('href', '/docs-sites/writing-a-theme')
    await expect(page.locator('.td-crumb')).toHaveText('Docs sites › Theme')
  })
}

test('code blocks have line numbers, except shell commands', async ({ page }) => {
  await page.goto('/docs-sites/code-blocks')
  const ts = page.locator('.code-block.language-ts').first()
  await expect(ts).toHaveClass(/line-numbers/)
  await expect(ts.locator('.line-numbers-column span').first()).toHaveText('1')
  await page.goto('/guide/getting-started')
  const sh = page.locator('.code-block.language-sh').first()
  await expect(sh).toBeVisible()
  await expect(sh).not.toHaveClass(/line-numbers/)
})

test('#914 item 2: line numbers keep scrolled code out from under them, on a background of their own, each beside its line', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) for (const width of [375, 1280]) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/docs-sites/code-blocks')
    const blocks = page.locator('.code-block.line-numbers')
    expect(await blocks.count()).toBeGreaterThan(0)
    const bad = await blocks.evaluateAll((all) => all.flatMap((block, i) => {
      const pre = block.querySelector('pre')!, column = block.querySelector<HTMLElement>('.line-numbers-column')!
      const out: string[] = []
      // The code scrolls inside the pre's padding box: it starts where the column ends
      const scrollport = pre.getBoundingClientRect().left + pre.clientLeft
      const col = column.getBoundingClientRect()
      if (scrollport < col.right - 0.5) out.push(`${i}: code scrolls from ${scrollport}, under the column to ${col.right}`)
      const [bg, codeBg] = [getComputedStyle(column).backgroundColor, getComputedStyle(pre).backgroundColor]
      if (bg !== codeBg) out.push(`${i}: column background ${bg}, the code's ${codeBg}`)
      const first = pre.querySelector('.line')!.getBoundingClientRect(), one = column.querySelector('span')!.getBoundingClientRect()
      if (Math.abs(first.top - one.top) > 1) out.push(`${i}: number 1 at ${one.top}, its line at ${first.top}`)
      return out
    }))
    expect(bad, `${scheme} ${width}`).toEqual([])
  }
})

test('#914: Copy and the language label never cover code, however long the first line, on a phone and a desktop', async ({ page }) => {
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    // At each width some first line is wider than its block, so the check below meets a scrolled line. Per width, not
    // per page: whether a given sample overflows depends on the font (#1352's monospace fits code-blocks' at 1280px).
    let longAtWidth = 0
    for (const path of ['/guide/tailwind', '/docs-sites/code-blocks']) {
      await page.goto(path)
      const { long, covered } = await page.evaluate(() => {
        const meets = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
        let long = 0
        const covered: string[] = []
        for (const block of document.querySelectorAll('.code-block')) {
          const pre = block.querySelector('pre')!
          const line = block.querySelector('.line')
          if (!block.checkVisibility() || !line) continue
          if (line.scrollWidth > pre.clientWidth) long++
          // The first line's text where it shows: inside the pre's box (the rest is scrolled out of view).
          const box = pre.getBoundingClientRect()
          const range = document.createRange()
          range.selectNodeContents(line)
          const text = [...range.getClientRects()]
            .map((r) => new DOMRect(Math.max(r.left, box.left), r.top, Math.min(r.right, box.right) - Math.max(r.left, box.left), r.height))
            .filter((r) => r.width > 0)
          for (const control of block.querySelectorAll('.td-copy, .lang')) {
            const rect = control.getBoundingClientRect()
            if (text.some((r) => meets(r, rect))) covered.push(`${control.classList[0]} over "${line.textContent!.slice(0, 40)}"`)
          }
        }
        return { long, covered }
      })
      longAtWidth += long
      expect(covered, `${path} at ${width}px`).toEqual([])
    }
    expect(longAtWidth, `a first line wider than its block at ${width}px`).toBeGreaterThan(0)
  }
  // Copy is still shown, and reached from the keyboard.
  const copy = page.locator('.code-block .td-copy').first()
  await copy.focus()
  await expect(copy).toBeFocused()
  await expect(copy).toBeInViewport()
})

test('#914: line bands span the scrolled code, diff lines align, error and warning lines stand apart', async ({ page }) => {
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/docs-sites/code-blocks')
    const report = await page.evaluate(() => {
      const problems: string[] = []
      let scrolled = 0
      for (const pre of document.querySelectorAll<HTMLElement>('.code-block pre.shiki')) {
        if (!pre.checkVisibility()) continue
        const code = pre.querySelector('code')!
        const lines = [...pre.querySelectorAll<HTMLElement>('.line')]
        if (pre.scrollWidth > pre.clientWidth) scrolled++
        // A band runs from the pre's left edge (or the line-number gutter) to the end of the scrolled content.
        for (const line of lines) {
          if (line.scrollWidth > line.clientWidth + 1) problems.push(`text overflows its band: "${line.textContent!.slice(0, 30)}"`)
          if (Math.abs(line.offsetWidth - code.offsetWidth) > 1) problems.push(`band narrower than the code: "${line.textContent!.slice(0, 30)}"`)
        }
        const pad = parseFloat(getComputedStyle(pre).paddingLeft) + parseFloat(getComputedStyle(pre).paddingRight)
        if (Math.abs(code.offsetWidth + pad - pre.scrollWidth) > 1) {
          problems.push(`code ${code.offsetWidth}px in a scroller ${pre.scrollWidth}px: "${code.textContent!.slice(0, 30)}"`)
        }
        // Diff blocks: every line's text starts at the same x, whether added, removed or context.
        if (pre.classList.contains('has-diff')) {
          const starts = lines.map((line) => {
            const range = document.createRange()
            const text = document.createTreeWalker(line, NodeFilter.SHOW_TEXT).nextNode()!
            range.setStart(text, 0)
            range.setEnd(text, 1)
            return Math.round(range.getBoundingClientRect().left)
          })
          if (new Set(starts).size !== 1) problems.push(`diff lines start at ${starts.join(', ')}`)
        }
      }
      const style = (sel: string) => {
        const s = getComputedStyle(document.querySelector(sel)!)
        return { bg: s.backgroundColor, bar: s.borderLeftWidth !== '0px' ? s.borderLeftColor : 'none' }
      }
      return { problems, scrolled, plain: style('.line.highlighted:not(.error):not(.warning)'), error: style('.line.error'), warning: style('.line.warning') }
    })
    expect(report.problems, `at ${width}px`).toEqual([])
    expect(report.scrolled, `a block that scrolls at ${width}px`).toBeGreaterThan(0)
    // Red and amber, each with a bar at its start; a plain highlight has neither.
    expect(report.error.bar).not.toBe('none')
    expect(report.warning.bar).not.toBe('none')
    expect(report.plain.bar).toBe('none')
    expect(new Set([report.plain.bg, report.error.bg, report.warning.bg]).size).toBe(3)
  }
  // Their text stays readable on the bands, light and dark.
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    const results = await new AxeBuilder({ page }).include('.code-block:has(.line.error)').withRules(['color-contrast']).analyze()
    expect(results.violations, scheme).toEqual([])
  }
})

test('#915: Tailwind (v4, in cascade layers) overrides the theme with a utility; its reset does not', async ({ page }) => {
  await page.goto('/guide/tailwind')
  // What a Tailwind v4 site adds: its layers, a reset in base, utilities in utilities.
  await page.addStyleTag({
    content: `@layer theme, base, components, utilities;
      @layer base { h1, h2 { font-size: inherit; margin: 0 } }
      @layer utilities { .text-6xl { font-size: 60px } .lg\\:hidden { display: none } }`,
  })
  const css = await page.evaluate(() => {
    const content = document.querySelector('#td_content')!
    const h1 = content.querySelector('h1')!
    h1.classList.add('text-6xl')
    content.insertAdjacentHTML('beforeend', '<div id="t-mobile" class="flex lg:hidden">phones</div><div id="t-flex" class="flex">x</div>')
    const style = (el: Element) => getComputedStyle(el)
    return {
      h1: style(h1).fontSize,
      h2: style(content.querySelector('h2')!).fontSize,
      // the theme's h2 step (#1205), measured on an element of that size
      step: (() => { const probe = document.createElement('span'); probe.style.fontSize = 'var(--text-2xl)'; content.append(probe); const size = style(probe).fontSize; probe.remove(); return size })(),
      mobile: style(document.querySelector('#t-mobile')!).display,
      flex: style(document.querySelector('#t-flex')!).display,
    }
  })
  expect(css).toEqual({ h1: '60px', h2: css.step, step: css.step, mobile: 'none', flex: 'flex' }) // the utility wins; the rest keep the theme's
})

test('the theme reads the --ui-* tokens: one accent restyles the header, the sidebar and the UI parts', async ({ page }) => {
  await page.goto('/reference/template-syntax')
  await page.evaluate(() => document.documentElement.style.setProperty('--ui-accent', '#ff0000'))
  // Polled: the sidebar link's colour transitions.
  await expect.poll(() => page.evaluate(() => {
    const style = (selector: string) => getComputedStyle(document.querySelector(selector)!)
    return { section: style('.td-site-header nav a[aria-current]').color, current: style('.td-sidebar a[aria-current="page"]').color, alias: style('html').getPropertyValue('--accent').trim() }
  })).toEqual({ section: 'rgb(255, 0, 0)', current: 'rgb(255, 0, 0)', alias: '#ff0000' })
})

test('prose lines stay within 75 characters at 1280 px; code blocks and tables keep the full column', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/docs-sites/quick-start')
  const { prose, code } = await page.evaluate(() => {
    const content = document.querySelector('#td_content')!
    // 75ch in each block's own font: the width of 75 zeros there.
    const over = [...content.querySelectorAll('p, ul, ol, blockquote')].filter((el) => {
      const probe = document.createElement('span')
      probe.style.cssText = 'position: absolute; visibility: hidden; white-space: pre; font: inherit'
      probe.textContent = '0'.repeat(75)
      el.append(probe)
      const limit = probe.getBoundingClientRect().width
      probe.remove()
      return el.getBoundingClientRect().width > limit + 0.5
    })
    return { prose: over.map((el) => el.outerHTML.slice(0, 80)), code: content.querySelector('pre')!.getBoundingClientRect().width }
  })
  expect(prose).toEqual([])
  expect(code).toBeGreaterThan(700) // the column (728 px), not the prose measure
})

for (const [label, width] of [['desktop', 1280], ['drawer', 390]] as const) {
  test(`the sidebar's current page is as tall as its neighbours, so the list doesn't shift (${label})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/reference/template-syntax')
    if (width < 1024) await page.locator('.td-local-section').click()
    const heights = await page.locator('#td_sidebar details[data-group="Templates"] ul a').evaluateAll((links) =>
      links.map((a) => ({ current: a.hasAttribute('aria-current'), height: a.getBoundingClientRect().height, size: getComputedStyle(a).fontSize })),
    )
    expect(heights.filter((h) => h.current)).toHaveLength(1)
    expect(new Set(heights.map((h) => h.height)).size).toBe(1)
    expect(new Set(heights.map((h) => h.size))).toEqual(new Set(['14px'])) // 14 px at every width
  })
}

test('#370: the phone drawer as designed: Menu, a Learn / Guide switch, groups, and a links row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/guide/islands')
  await page.locator('.td-local-section').click()
  const drawer = page.locator('#td_sidebar')
  await expect(drawer.locator('.td-sidebar-head')).toContainText('Menu')
  await expect(drawer.locator('.td-sidebar-switch a')).toHaveText(['Learn', 'Guide'])
  await expect(drawer.locator('.td-sidebar-switch a[aria-current="true"]')).toHaveText('Guide')
  await expect(drawer.locator('[data-search-open]')).toBeHidden() // the header's search button is there
  // #1983: the Docs menu as a group (its sections the switch lacks), then the header's other entries and links, each once
  await expect(drawer.locator('.td-sidebar-links a')).toHaveText(['Docs sites', 'Components', 'Reference', 'Playground', 'UI', 'Releases', 'GitHub', 'npm'])
  await expect(drawer.locator('.td-sidebar-links')).toBeInViewport()
  // Nothing wider than the drawer.
  expect(await drawer.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true)
  // Learn opens your progress, so a returning reader continues rather than starting over
  await drawer.locator('.td-sidebar-switch a', { hasText: 'Learn' }).click()
  await expect(page).toHaveURL(/\/learn\/progress$/)
})

// The section switch wraps onto more rows when a site has more sections than fit: one row of eight pushed the drawer
// (and the page) wider than a phone.
test('the drawer\'s section switch wraps many sections instead of widening the drawer', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/guide/islands')
  await page.locator('.td-local-section').click()
  const drawer = page.locator('#td_sidebar')
  const sw = drawer.locator('.td-sidebar-switch')
  await sw.evaluate((el) => { for (const t of ['Components', 'Reference', 'Deployment guides', 'API', 'Releases', 'Examples']) el.insertAdjacentHTML('beforeend', `<a href="/">${t}</a>`) })
  expect(await drawer.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  const box = (await sw.boundingBox())!
  for (const link of await sw.locator('a').all()) {
    const b = (await link.boundingBox())!
    expect(b.x).toBeGreaterThanOrEqual(box.x - 0.5)
    expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 0.5)
  }
})

test('#916: the phone drawer is modal: the page behind is inert, Tab stays in it, Escape returns to ☰', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/guide/islands')
  await expect(page.locator('#td_sidebar cl-island')).toHaveAttribute('data-cl-ready', '') // the drawer's own island: the header's may attach first
  const menu = page.getByRole('button', { name: 'Open menu' })
  const drawer = page.locator('#td_sidebar')
  const inert = (selector: string) => page.locator(selector).first().evaluate((el) => !!el.closest('[inert]'))
  await menu.click()
  await expect(drawer).toBeVisible()
  // Everything but the drawer is out of reach, for the keyboard and for assistive tech.
  // Polled: inert follows the popover's toggle event, which is queued.
  for (const selector of ['main', '.td-site-header', '.td-skip-link', 'footer']) await expect.poll(() => inert(selector), selector).toBe(true)
  expect(await inert('#td_sidebar a')).toBe(false)
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest('#td_sidebar'))).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(menu).toBeFocused()
  expect(await inert('main')).toBe(false)
  expect(await page.locator('[inert]').count()).toBe(0)
  // Following a link from the drawer: the new page is not inert either.
  await menu.click()
  await drawer.locator('a[href="/guide/components"]').click()
  await expect(page.locator('h1')).toContainText('Components')
  expect(await page.locator('[inert]').count()).toBe(0)
})

test('#916 review: the open phone drawer is a modal dialog named Menu; closed, and from 1024px, it is the Pages navigation', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/guide/islands')
  await expect(page.locator('#td_sidebar cl-island')).toHaveAttribute('data-cl-ready', '') // the drawer's own island: the header's may attach first
  const drawer = page.locator('#td_sidebar')
  await expect(drawer).toHaveAttribute('role', 'navigation')
  await page.getByRole('button', { name: 'Open menu' }).click()
  await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveAttribute('aria-modal', 'true')
  // named by an element of its own, which carries the label's language on a translated site (#1730 review)
  const by = await drawer.getAttribute('aria-labelledby')
  expect(await page.locator(`[id="${by}"]`).textContent()).toBe('Menu')
  const { violations } = await (await axe(page)).include('#td_sidebar').disableRules(['color-contrast']).analyze() // contrast: #122
  expect(violations).toEqual([])
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(drawer).toHaveAttribute('role', 'navigation')
  await expect(drawer).not.toHaveAttribute('aria-modal')
  await expect(drawer).not.toHaveAttribute('aria-labelledby')
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(page.getByRole('navigation', { name: 'Pages' })).toBeVisible()
})

test('#916 review: widening the page to 1024px with the phone drawer open closes it and frees the page', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/guide/islands')
  await expect(page.locator('#td_sidebar cl-island')).toHaveAttribute('data-cl-ready', '') // the drawer's own island: the header's may attach first
  const drawer = page.locator('#td_sidebar')
  await page.getByRole('button', { name: 'Open menu' }).click()
  await expect(drawer).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect.poll(() => page.locator('[inert]').count()).toBe(0)
  expect(await drawer.evaluate((el) => el.matches(':popover-open'))).toBe(false)
  await expect(page.getByRole('navigation', { name: 'Pages' })).toBeVisible()
  await expect(drawer).not.toHaveAttribute('aria-modal')
})

test('#916 review: a phone drawer opened before its island attached is made modal once it attaches', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((done) => { release = done })
  await page.route('**/drawer-modal*.js', async (route) => { await held; await route.continue() })
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/guide/islands')
  await page.getByRole('button', { name: 'Open menu' }).click()
  await expect(page.locator('#td_sidebar')).toBeVisible()
  release()
  await expect.poll(() => page.locator('main').evaluate((el) => !!el.closest('[inert]'))).toBe(true)
  await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveAttribute('aria-modal', 'true')
})

test('#916 review: opening the phone drawer from the keyboard moves focus into it, on its close button; Escape returns to ☰', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/guide/islands')
  await expect(page.locator('#td_sidebar cl-island')).toHaveAttribute('data-cl-ready', '') // the drawer's own island: the header's may attach first
  const menu = page.getByRole('button', { name: 'Open menu' })
  await menu.focus()
  await page.keyboard.press('Enter')
  // At once, before any Tab: the first control in the dialog (the WAI-ARIA modal dialog pattern), not the inert ☰.
  await expect(page.getByRole('button', { name: 'Close the menu' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('#td_sidebar')).toBeHidden()
  await expect(menu).toBeFocused()
})

test('#916 review: a phone drawer opened before its island attached gets focus once it attaches', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((done) => { release = done })
  await page.route('**/drawer-modal*.js', async (route) => { await held; await route.continue() })
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/guide/islands')
  const menu = page.getByRole('button', { name: 'Open menu' })
  await menu.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#td_sidebar')).toBeVisible()
  release()
  await expect(page.getByRole('button', { name: 'Close the menu' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
})

test('#371: a lesson has the Learn path: progress, done / next / locked, XP, its steps following the bar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  // Lessons 1 and 2 done: 3 is the one to do, 4 is next, 5 and 6 are locked.
  await page.addInitScript(() => localStorage.setItem('clarusjs-learn', JSON.stringify({ v: 1, steps: {}, done: ['/learn/first-page', '/learn/templates'], quizzes: {} })))
  await page.goto('/learn/first-island')
  const path = page.locator('.td-learn-path')
  await expect(path).toContainText('Your first site')
  await expect(path).toContainText('2 of 6')
  const lessons = path.locator('> ol > li')
  await expect(lessons).toHaveCount(6)
  await expect(lessons.nth(0)).toHaveAttribute('data-status', 'done')
  await expect(lessons.nth(0)).toContainText('Done')
  await expect(lessons.nth(2).locator('a').first()).toHaveAttribute('aria-current', 'page')
  await expect(lessons.nth(2)).toContainText('5 min')
  await expect(lessons.nth(2)).toContainText(/\+\d+/)
  await expect(lessons.nth(3)).toHaveAttribute('data-status', 'next')
  await expect(lessons.nth(4)).toHaveAttribute('data-status', 'locked')
  await expect(lessons.nth(4)).not.toContainText(/first/) // #1189: every lesson stays open
  await expect(path.locator('.td-path-footer')).toContainText(/\d+ XP · \d+ badges?\b/)
  // The steps follow the bar.
  const steps = path.locator('.td-path-steps li')
  await expect(steps.first()).toHaveAttribute('data-step', 'current')
  await page.locator('.td-lesson-bar').getByRole('button', { name: 'Continue' }).click()
  await expect(steps.nth(0)).toHaveAttribute('data-step', 'done')
  await expect(steps.nth(1)).toHaveAttribute('data-step', 'current')
  // Phones: the header's segments, no path.
  await page.setViewportSize({ width: 390, height: 800 })
  await expect(path).toBeHidden()
})

test('#1190: a quiz question keeps its inline Markdown: code shows as code, braces and tags as text', async ({ page }) => {
  await page.goto('/learn/templates')
  const q = page.locator('.quiz-question')
  await expect(q.locator('code')).toHaveText(['<b>', '{{ post.title }}'])
  await expect(q).toHaveText('A post title contains <b>. What does {{ post.title }} print?')
})

test('#1189: with no progress, a later lesson\'s path never says to finish another first (every lesson stays open)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/learn/ship-it')
  const lessons = page.locator('.td-learn-path > ol > li')
  await expect(lessons.last()).toHaveAttribute('data-status', /./) // progress read
  await expect(page.locator('.td-learn-path')).not.toContainText(/finish/i)
})

test('#372: the home is a bento grid: live islands in cards, columns on desktop, one column on phones', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  const bento = page.getByRole('region', { name: 'What you get' })
  const cards = bento.locator('.bento-card')
  expect(await cards.count()).toBeGreaterThanOrEqual(4) // 4–8 tiles (#1376)
  expect(await cards.count()).toBeLessThanOrEqual(8)
  for (const card of await cards.all()) await expect(card.locator('h3')).toHaveCount(1) // each card is titled
  // The list is a live card (the counter and what ships moved to the hero's console, #1204).
  await expect(bento.locator('.bento-card cl-island[c="todo"]')).toHaveCount(1)
  // Desktop: cards share rows, and the list's card spans more than the small ones.
  const tops = await cards.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)))
  expect(new Set(tops).size).toBeLessThan(tops.length)
  const width = (card: Locator) => card.evaluate((el) => el.getBoundingClientRect().width)
  expect(await width(cards.filter({ has: page.locator('cl-island[c="todo"]') }))).toBeGreaterThan(await width(cards.filter({ hasNot: page.locator('cl-island[c="todo"]') }).first()))
  // Phones: one column, nothing wider than the screen.
  await page.setViewportSize({ width: 390, height: 800 })
  const lefts = await cards.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)))
  expect(new Set(lefts).size).toBe(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('icons: <icon> is inline SVG, 1em high, hidden from screen readers, with no script for it', async ({ page }) => {
  const scripts: string[] = []
  page.on('request', (r) => { if (r.resourceType() === 'script') scripts.push(r.url()) })
  await page.goto('/guide/icons')
  const demo = page.locator('.icon-demo svg').first()
  await expect(demo).toHaveAttribute('aria-hidden', 'true')
  await expect(demo).toHaveAttribute('viewBox', '0 0 24 24')
  // #2137: each svg says which icon it is, and the demo styles the rocket by it
  await expect(demo).toHaveAttribute('data-icon', 'lucide:rocket')
  await expect(page.locator('.icon-demo svg').nth(1)).toHaveAttribute('data-icon', 'lucide:sparkles')
  const [rocket, sparkles] = await page.locator('.icon-demo svg').evaluateAll((els) => els.slice(0, 2).map((el) => getComputedStyle(el).color))
  expect(rocket).not.toBe(sparkles)
  const { svg, text } = await demo.evaluate((el) => ({ svg: el.getBoundingClientRect().height, text: parseFloat(getComputedStyle(el.parentElement!).fontSize) }))
  expect(Math.abs(svg - text)).toBeLessThan(1) // 1em: the size of the text around it
  // The guide's example is what the page shows.
  await expect(page.locator('pre').filter({ hasText: '<icon name="lucide:rocket" />' }).first()).toBeVisible()
  // No script for the icons themselves (the [map] demo below is an island of its own, with state).
  expect(scripts.filter((u) => /icon/i.test(u) && !/icon-map-demo/.test(u))).toEqual([])
  // The home's cards carry icons too.
  await page.goto('/')
  await expect(page.locator('.bento-kicker svg').first()).toHaveAttribute('aria-hidden', 'true')
})

test('sitemap: /releases is dated by the changelog it is built from (its own lastmod), and the marker is gone from the page', async () => {
  const { execFileSync } = await import('node:child_process')
  // The commit's time as a UTC date, as the build writes it (%cs would be the committer's own timezone's date).
  const seconds = Number(execFileSync('git', ['log', '-1', '--format=%ct', '--', '../clarusjs/CHANGELOG.md'], { encoding: 'utf8' }).trim())
  const changelog = new Date(seconds * 1000).toISOString().slice(0, 10)
  const sitemap = readFileSync(new URL('../dist/client/sitemap.xml', import.meta.url), 'utf8')
  expect(sitemap).toContain(`<url><loc>https://clarusjs.com/releases</loc><lastmod>${changelog}</lastmod>`)
  expect(readFileSync(new URL('../dist/client/releases/index.html', import.meta.url), 'utf8')).not.toContain('sitemap:lastmod')
})

test('#2132: a release page is dated by its own tag, not by the template every release page shares', async () => {
  const { execFileSync } = await import('node:child_process')
  const tagged = execFileSync('git', ['for-each-ref', 'refs/tags/clarusjs@0.1.0', '--format=%(creatordate:short)'], { encoding: 'utf8' }).trim()
  test.skip(!tagged, 'this clone has no release tags')
  const sitemap = readFileSync(new URL('../dist/client/sitemap.xml', import.meta.url), 'utf8')
  expect(sitemap).toContain(`<url><loc>https://clarusjs.com/releases/0.1.0</loc><lastmod>${tagged}</lastmod>`)
  expect(readFileSync(new URL('../dist/client/releases/0.1.0/index.html', import.meta.url), 'utf8')).not.toContain('sitemap:lastmod')
  // and no page of the site is left undated (the error pages come through a symlinked folder)
  expect([...sitemap.matchAll(/<url><loc>[^<]*<\/loc>(?!<lastmod>)/g)]).toEqual([])
})

test('getting started: create the project, its scripts and files, run it; from a Vite template too', async ({ page }) => {
  await page.goto('/guide/getting-started')
  const content = page.locator('main')
  await expect(content.getByRole('heading', { name: 'Create a project' })).toBeVisible()
  await expect(content.locator('pre').filter({ hasText: '"dev": "vite"' })).toContainText('"build": "vite build"')
  await expect(content.locator('pre').filter({ hasText: '├── vite.config.ts' }).filter({ hasText: 'index.tscl' }).first()).toBeVisible() // the file tree
  await expect(content.getByRole('heading', { name: 'From a Vite template' })).toBeVisible()
  await expect(content).toContainText('index.html')
})

test("what clarusjs is: no 'early, proving ground' note on the intro or the home", async ({ page }) => {
  for (const path of ['/guide/what-is-clarusjs', '/']) {
    await page.goto(path)
    await expect(page.locator('main')).not.toContainText('proving ground')
  }
})

test('attributes: the guide\'s demo toggles a class, sets a style property and spreads attributes, following state', async ({ page }) => {
  await page.goto('/guide/attributes')
  const button = page.locator('.attr-demo-button')
  await expect(page.locator('cl-island[c="attr-demo"]')).toHaveAttribute('data-cl-ready', '')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect(button).toHaveAttribute('style', '--hue: 180;')
  await expect(button).not.toHaveClass(/\bon\b/)
  await button.click()
  await expect(button).toHaveClass(/\bon\b/)
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await expect(button).toHaveAttribute('title', 'On')
  await page.locator('.attr-demo input[type="range"]').fill('20')
  await expect(button).toHaveAttribute('style', '--hue: 20;')
  // The guide says what isn't supported, and why.
  await expect(page.getByRole('heading', { name: 'Not supported, and why' })).toBeVisible()
})

test('this site, explained: one table to filter, sort by any column, sample and trim to some columns', async ({ page }) => {
  const { readFileSync } = await import('node:fs')
  const routes = Object.entries(JSON.parse(readFileSync(new URL('../dist/clarusjs-manifest.json', import.meta.url), 'utf8')).routes) as [string, { mode: string; js: { initialGzip: number } }][]
  await page.goto('/guide/explained')
  await expect(page.locator('.explained-stats li strong').first()).toHaveText(String(routes.length))
  const table = page.locator('table.explained')
  const rows = table.locator('tbody tr')
  const loads = async () => (await rows.locator('td:nth-child(3)').allTextContents()).map((t) => parseFloat(t))
  // Heaviest first, 10 rows, until JavaScript runs too: the server renders the default view.
  await expect(rows).toHaveCount(10)
  await expect(page.locator('cl-island[c="explained-table"]')).toHaveAttribute('data-cl-ready', '')
  const heavy = await loads()
  expect(heavy).toEqual([...heavy].sort((a, b) => b - a))
  // Smallest first; then a header sorts by its column, and again reverses it.
  await page.getByRole('combobox', { name: 'Show' }).selectOption('smallest')
  const light = await loads()
  expect(light).toEqual([...light].sort((a, b) => a - b))
  await table.getByRole('button', { name: 'Route' }).click()
  await expect(table.locator('th').first()).toHaveAttribute('aria-sort', 'ascending')
  const names = (await rows.locator('td:first-child').allTextContents()).map((t) => t.trim())
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
  await table.getByRole('button', { name: 'Route' }).click()
  await expect(table.locator('th').first()).toHaveAttribute('aria-sort', 'descending')
  // Filters: a section and a search; no JavaScript on load.
  await page.getByLabel('Section').selectOption('Reference')
  await page.getByLabel('Rows').selectOption('all')
  for (const r of (await rows.locator('td:first-child').allTextContents()).map((t) => t.trim())) expect(r).toMatch(/^\/reference/)
  await page.getByLabel('Find').fill('template')
  await expect(rows).toHaveCount(1)
  await page.getByLabel('Find').fill('')
  await page.getByLabel('Section').selectOption('All')
  await page.getByRole('combobox', { name: 'Show' }).selectOption('nojs')
  await expect(rows).toHaveCount(routes.filter(([, r]) => r.mode !== 'server' && r.js.initialGzip === 0).length || 1)
  await expect(page.locator('.explained-count')).toContainText(`(${routes.length} pages)`)
  // Nothing matches: an empty state that says so, with a way back.
  await page.getByRole('combobox', { name: 'Show' }).selectOption('heaviest')
  await page.getByLabel('Find').fill('zzzz')
  const empty = page.locator('.explained-empty')
  await expect(empty).toBeVisible()
  await expect(empty).toContainText('No page matches')
  await expect(empty).toContainText('"zzzz"')
  await empty.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByLabel('Find')).toHaveValue('')
  await expect(rows).toHaveCount(routes.length) // Rows is still All: only the filters were cleared
  // A server route's JavaScript is decided per request: said so, and never counted as none.
  await page.getByRole('combobox', { name: 'Show' }).selectOption('route')
  await page.getByLabel('Find').fill('/server-demo')
  await expect(rows.first()).toContainText('per request')
  await page.getByRole('combobox', { name: 'Show' }).selectOption('nojs')
  await expect(page.locator('.explained-empty')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  // Columns: unchecked, gone.
  await page.getByRole('combobox', { name: 'Show' }).selectOption('heaviest')
  await page.getByRole('checkbox', { name: 'Islands' }).uncheck()
  await expect(table.locator('thead th')).toHaveText(['Route', 'JS on load', 'JS in all'])
})

test('what clarusjs is: where the name comes from, and how to say it', async ({ page }) => {
  await page.goto('/guide/what-is-clarusjs')
  await expect(page.getByRole('heading', { name: 'The name' })).toBeVisible()
  await expect(page.locator('main')).toContainText('KLAIR-us')
  await expect(page.locator('main')).toContainText('Latin for "clear"')
})

test('what clarusjs is: a button says the name (the browser\'s speech, KLAIR-us in English)', async ({ page }) => {
  await page.addInitScript(() => {
    const said: { text: string; lang: string }[] = []
    ;(window as unknown as { __said: typeof said }).__said = said
    // A stand-in for the browser's voice: records what would be said.
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => { said.push({ text: u.text, lang: u.lang }) }
    window.speechSynthesis.cancel = () => {}
  })
  await page.goto('/guide/what-is-clarusjs')
  const button = page.getByRole('button', { name: 'Hear “clarus”' })
  await expect(button).toBeVisible()
  await button.click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __said: unknown[] }).__said)).toEqual([{ text: 'Klair-us', lang: 'en-US' }])
})

test('#431 fetching: a CSV read as text, Cancel aborts without an error, a slow server times out, onSuccess/onError say so', async ({ page }) => {
  await page.goto('/guide/fetching#cancelling-and-timeouts')
  const demo = page.locator('#export')
  await expect(demo.locator('xpath=ancestor::cl-island')).toHaveAttribute('data-cl-ready', '')
  const status = demo.getByRole('status')
  await demo.getByRole('button', { name: 'Export CSV' }).click()
  await expect(status).toHaveText('Exported 3 rows.')
  await expect(demo.locator('.export-csv')).toContainText('1,Ada,12')
  // Cancel while the slow server works: idle again, no error, the last CSV kept.
  await demo.getByLabel('Slow server (4 s)').check()
  await demo.getByRole('button', { name: 'Export CSV' }).click()
  await expect(status).toHaveText('Exporting…')
  await demo.getByRole('button', { name: 'Cancel' }).click()
  await expect(status).toHaveText('Cancelled.')
  await expect(demo.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  await expect(demo.locator('.export-csv')).toContainText('1,Ada,12')
  // Left to run, the slow export hits the 2.5 s timeout: an error, so onError writes the status.
  await demo.getByRole('button', { name: 'Export CSV' }).click()
  await expect(status).toHaveText('Timed out after 2.5 s.', { timeout: 6000 })
})

test('#429 fetching: Rename is an action: pending while it runs, a second click joins it, a failure shows its error', async ({ page }) => {
  let posts = 0
  let fail = false
  await page.route('**/api/demo-records', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    posts++
    await new Promise((done) => setTimeout(done, 400))
    return fail ? route.fulfill({ status: 500, body: 'down' }) : route.continue()
  })
  await page.goto('/guide/fetching#caching')
  const list = page.locator('#record-list')
  await expect(list.locator('xpath=ancestor::cl-island')).toHaveAttribute('data-cl-ready', '')
  // Records matching 77 only: the server keeps renames in memory, and the caching test checks page 1.
  await list.getByLabel('Filter records').fill('77')
  await expect(list.locator('li').first()).toHaveText(/^Record 77/)
  const rename = list.getByRole('button', { name: /Rename the first row|Renaming…/ })
  await rename.click()
  await expect(rename).toHaveText('Renaming…')
  await expect(rename).toBeDisabled()
  await rename.dispatchEvent('click') // a second click while it runs (the button is disabled; the action joins anyway)
  await expect(rename).toHaveText('Rename the first row')
  expect(posts).toBe(1)
  await expect(list.getByRole('alert')).toHaveCount(0)
  fail = true
  await rename.click()
  await expect(list.getByRole('alert')).toHaveText("Couldn't rename it. Try again.")
  await expect(rename).toBeEnabled()
})

test('#430 <script server>: /guide/explained computes its numbers and awaits the build\'s commit on the server; nothing of it ships', async ({ page }) => {
  const html = await (await page.request.get('/guide/explained')).text()
  expect(html).toMatch(/Built from commit <code>[0-9a-f]{7,}<\/code>/)
  expect(html).not.toContain('child_process') // the server script's code and imports stay on the server
  await page.goto('/guide/explained')
  await expect(page.locator('.explained-stats li strong').first()).toHaveText(/^\d+$/)
})

test('#430 @await: the island shows Loading, then the rows; Next page loads again; a failure shows @catch', async ({ page }) => {
  let failNext = false
  await page.route('**/api/demo-records?page=*&size=3', (route) => (failNext ? route.fulfill({ status: 503, body: 'down' }) : route.continue()))
  const html = await (await page.request.get('/guide/fetching')).text()
  expect(html.replace(/<!--.*?-->/g, '')).toContain('Loading page 1…') // the server renders the pending branch
  await page.goto('/guide/fetching#in-an-island-await')
  const demo = page.locator('#await-demo')
  await expect(demo.locator('li')).toHaveCount(3)
  await expect(demo.locator('li').first()).toHaveText(/^Record 1( \(renamed\))?$/)
  await demo.getByRole('button', { name: 'Next page' }).click()
  await expect(demo.locator('li').first()).toHaveText(/^Record 4( \(renamed\))?$/)
  failNext = true
  await demo.getByRole('button', { name: 'Next page' }).click()
  await expect(demo.getByRole('alert')).toHaveText("Couldn't load page 3.")
})

test('combobox: search narrows the list; one pick by keyboard and by click; several as chips, removed by button and Backspace', async ({ page }) => {
  await page.goto('/guide/forms#a-combobox')
  const demo = page.locator('#combobox-demo')
  for (const island of await demo.locator('cl-island').all()) await expect(island).toHaveAttribute('data-cl-ready', '')
  const picked = demo.locator('.picked code')
  await expect(picked).toHaveText('{"country":"","languages":["en"],"city":""}')
  // One pick: type to search, arrows to move, Enter to pick; the field then shows its label.
  const country = demo.getByRole('combobox', { name: 'Country' })
  await expect(country).toHaveAttribute('aria-expanded', 'false')
  await country.fill('an')
  await expect(country).toHaveAttribute('aria-expanded', 'true')
  const countries = demo.getByRole('listbox', { name: 'Country' })
  await expect(countries.getByRole('option')).toHaveText(['Ghana', 'Tanzania', 'Uganda', 'Rwanda'])
  await country.press('ArrowDown')
  await expect(country).toHaveAttribute('aria-activedescendant', 'demo-country-tz')
  await country.press('Enter')
  await expect(picked).toHaveText('{"country":"tz","languages":["en"],"city":""}')
  await expect(country).toHaveValue('Tanzania')
  await expect(countries).toBeHidden()
  // Nothing matches: said so; Esc closes.
  await country.fill('zzz')
  await expect(demo.getByRole('status').first()).toHaveText('No match for "zzz"')
  await country.press('Escape')
  await expect(country).toHaveAttribute('aria-expanded', 'false')
  // By click.
  await country.click()
  await countries.getByRole('option', { name: 'Kenya' }).click()
  await expect(picked).toHaveText('{"country":"ke","languages":["en"],"city":""}')
  // Several: chips, each with a remove button; the list stays open; Backspace removes the last one.
  const languages = demo.getByRole('combobox', { name: 'Languages' })
  await languages.click()
  const list = demo.getByRole('listbox', { name: 'Languages' })
  await expect(list).toHaveAttribute('aria-multiselectable', 'true')
  await list.getByRole('option', { name: 'Swahili' }).click()
  await languages.fill('fr')
  await languages.press('Enter')
  await expect(picked).toHaveText('{"country":"ke","languages":["en","sw","fr"],"city":""}')
  await expect(list.getByRole('option', { name: /English/ })).toHaveAttribute('aria-selected', 'true')
  await demo.getByRole('button', { name: 'Remove English' }).click()
  await expect(picked).toHaveText('{"country":"ke","languages":["sw","fr"],"city":""}')
  await languages.press('Backspace')
  await expect(picked).toHaveText('{"country":"ke","languages":["sw"],"city":""}')
  // Leaving closes it.
  await page.getByRole('heading', { name: 'A combobox' }).click()
  await expect(list).toBeHidden()
})

test('combobox: options from the server, asked once typing pauses, the newest search wins; the pick keeps its label', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname === '/api/demo-cities') asked.push(u.searchParams.get('q')!) })
  await page.goto('/guide/forms#a-combobox')
  const demo = page.locator('#combobox-demo')
  for (const island of await demo.locator('cl-island').all()) await expect(island).toHaveAttribute('data-cl-ready', '')
  expect(asked).toEqual([]) // nothing until it opens
  const city = demo.getByRole('combobox', { name: 'City' })
  await city.pressSequentially('nai', { delay: 30 }) // keys closer than the 200 ms debounce: one search
  await expect(demo.getByRole('listbox', { name: 'City' }).getByRole('option')).toHaveText(['Nairobi'])
  expect(asked.filter((q) => q !== '')).toEqual(['nai'])
  await city.press('Enter')
  await expect(demo.locator('.picked code')).toHaveText('{"country":"","languages":["en"],"city":"nairobi"}')
  await expect(city).toHaveValue('Nairobi') // its label, though no search lists it now
  // Searching: said while the server works.
  await city.click()
  await city.fill('lu')
  await expect(demo.getByRole('status').filter({ hasText: 'Searching…' })).toBeVisible()
  await expect(demo.getByRole('listbox', { name: 'City' }).getByRole('option')).toHaveText(['Luanda', 'Lusaka'])
})

test('form validation: every text field has a placeholder showing what to write', async ({ page }) => {
  const demo = await stepsDemo(page)
  await expect(demo.locator('#signup-name')).toHaveAttribute('placeholder', 'Ada Lovelace')
  await expect(demo.locator('#signup-email')).toHaveAttribute('placeholder', 'ada@example.com')
  await expect(demo.locator('#signup-username')).toHaveAttribute('placeholder', 'ada')
})

test('#455 scoped slots: the page renders each row of the list with the data its slot passes, on the server', async ({ page }) => {
  const html = (await (await page.request.get('/guide/slots')).text()).replace(/<!--.*?-->/g, '')
  await page.goto('/guide/slots#slots-that-pass-data')
  const demo = page.locator('#slots-demo')
  const plain = demo.getByRole('region', { name: 'Unfilled: the list\'s own rows' })
  await expect(plain.getByRole('listitem')).toHaveText(['Make a page', 'Add an island', 'Ship it'])
  const filled = demo.getByRole('region', { name: 'Filled: the page renders each row' })
  await expect(filled.getByRole('listitem')).toHaveText(['1. Make a page first-page', '2. Add an island first-island', '3. Ship it ship-it'])
  await expect(filled.locator('strong').first()).toHaveText('1.')
  const empty = demo.getByRole('region', { name: 'Empty, with the page\'s message' })
  await expect(empty.getByRole('link', { name: 'Start the Learn path' })).toHaveAttribute('href', '/learn/first-page')
  expect(html).toMatch(/<strong[^>]*>1\.<\/strong>\s*Make a page/) // in the server's HTML: no JavaScript involved
})

test('#472 scoped slots in an island: the fill shows the data its slot passes, and follows the island\'s state', async ({ page }) => {
  await page.goto('/guide/slots')
  const demo = page.locator('#slots-island-demo')
  await expect(demo.getByRole('listitem')).toHaveText(['1 of 2. Make a page', '2 of 2. Add an island'])
  await expect(page.locator('cl-island[c="slots-island-demo"]')).toHaveAttribute('data-cl-ready', '')
  await demo.getByRole('button', { name: 'Add a step' }).click()
  await expect(demo.getByRole('listitem')).toHaveText(['1 of 3. Make a page', '2 of 3. Add an island', '3 of 3. Ship it'])
})

// #454: Fetching recipes, each live recipe doing what its code says.
async function recipe(page: import('@playwright/test').Page, id: string) {
  const box = page.locator('#' + id)
  await expect(box.locator('xpath=ancestor::cl-island')).toHaveAttribute('data-cl-ready', '')
  return box
}

test('#454 recipes: search waits for a pause, then shows the matches', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname === '/api/demo-cities') asked.push(u.searchParams.get('q')!) })
  await page.goto('/guide/fetching-recipes#search-as-you-type')
  const box = await recipe(page, 'recipe-search')
  await box.getByRole('searchbox').pressSequentially('nai', { delay: 40 })
  await expect(box.getByRole('listitem')).toHaveText(['Nairobi'])
  expect(asked).toEqual(['nai'])
})

test('#454 recipes: a newer search cancels the request still in flight, and its answer never shows', async ({ page }) => {
  const cancelled: string[] = []
  page.on('requestfailed', (r) => { const u = new URL(r.url()); if (u.pathname === '/api/demo-cities') cancelled.push(u.searchParams.get('q')!) })
  await page.route('**/api/demo-cities?q=na', async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.fulfill({ json: [{ value: 'x', label: 'Stale' }] }).catch(() => {}) })
  await page.goto('/guide/fetching-recipes#search-as-you-type')
  const box = await recipe(page, 'recipe-search')
  await box.getByRole('searchbox').fill('na')
  await page.waitForRequest((r) => r.url().includes('q=na'))
  await box.getByRole('searchbox').fill('nai')
  await expect(box.getByRole('listitem')).toHaveText(['Nairobi'])
  await expect.poll(() => cancelled).toEqual(['na']) // the browser aborted the older request
  await page.waitForTimeout(1600)
  await expect(box.getByRole('listitem')).toHaveText(['Nairobi'])
})

test('#454 recipes: load more appends the next page', async ({ page }) => {
  await page.goto('/guide/fetching-recipes#load-more')
  const box = await recipe(page, 'recipe-load-more')
  await expect(box.getByRole('listitem')).toHaveCount(5)
  await box.getByRole('button', { name: 'Load more' }).click()
  await expect(box.getByRole('listitem')).toHaveCount(10)
  await expect(box.getByRole('listitem').nth(5)).toHaveText(/^Record 6/)
})

test('#454 recipes: load more retries a failed page instead of skipping it', async ({ page }) => {
  let failed = false
  await page.route('**/api/demo-records?page=2*', (route) => (failed ? route.fallback() : ((failed = true), route.fulfill({ status: 503, json: { error: 'busy' } }))))
  await page.goto('/guide/fetching-recipes#load-more')
  const box = await recipe(page, 'recipe-load-more')
  await expect(box.getByRole('listitem')).toHaveCount(5)
  await box.getByRole('button', { name: 'Load more' }).click()
  await expect(box.getByRole('alert')).toHaveText("Couldn't load page 2.")
  await box.getByRole('button', { name: 'Try again' }).click()
  await expect(box.getByRole('listitem')).toHaveCount(10)
  await expect(box.getByRole('listitem').nth(5)).toHaveText(/^Record 6/) // page 2, not page 3
})

test('#454 recipes: polling asks again every 2 seconds', async ({ page }) => {
  await page.goto('/guide/fetching-recipes#polling')
  const box = await recipe(page, 'recipe-poll')
  const asked = box.locator('.asked')
  await expect(asked).toHaveText(/^\d+$/)
  const first = Number(await asked.textContent())
  await expect.poll(async () => Number(await asked.textContent()), { timeout: 6000 }).toBeGreaterThan(first)
})

test('#923 recipes: a resource that failed offline recovers when the connection comes back, nothing else asking', async ({ page, context }) => {
  // the first request fails as it would offline; this resource has no interval and no focus refetch
  await page.route('**/api/demo-clock', (route) => route.abort('internetdisconnected'))
  await page.goto('/guide/fetching-recipes#back-online')
  const box = await recipe(page, 'recipe-reconnect')
  await expect(box.getByRole('status')).toHaveText(/Couldn't reach the server/)
  await page.unroute('**/api/demo-clock')
  await page.waitForTimeout(1000)
  await expect(box.getByRole('status')).toHaveText(/Couldn't reach the server/) // still: nothing else refetches it
  await context.setOffline(true)
  await context.setOffline(false) // the browser's online event
  await expect(box.getByRole('status')).toHaveText(/Server time \d\d:\d\d:\d\d\./)
})

test('#454 recipes: an optimistic like shows at once, and rolls back when the server fails', async ({ page }) => {
  await page.goto('/guide/fetching-recipes#optimistic-update-with-rollback')
  const box = await recipe(page, 'recipe-optimistic')
  const button = box.getByRole('button', { name: /♥/ })
  await expect(button).toHaveText(/♥ \d+/)
  const before = Number((await button.textContent())!.replace(/\D/g, ''))
  await button.click()
  await expect(button).toHaveText(`♥ ${before + 1}`) // at once
  await expect(button).toBeEnabled() // the server answered
  await expect(button).toHaveText(`♥ ${before + 1}`)
  await box.getByLabel('Make the server fail').check()
  await button.click()
  await expect(button).toHaveText(`♥ ${before + 2}`)
  await expect(box.getByRole('alert')).toContainText('The count went back.')
  await expect(button).toHaveText(`♥ ${before + 1}`)
})

/** Holds the next write (POST, PUT) to `url` until `release()`: to see what shows before the server answers. */
async function hold(page: import('@playwright/test').Page, url: string) {
  let release!: () => void
  const gate = new Promise<void>((done) => { release = done })
  await page.route(url, async (route) => {
    if (route.request().method() === 'GET') return route.continue()
    await gate
    await route.continue()
  }, { times: 1 })
  return release
}

test('recipes: a feed shows a post and a like at once; the server\'s answer replaces them, a failure takes them back', async ({ page }) => {
  await page.goto('/guide/fetching-recipes#a-feed-posts-and-likes-optimistic')
  const box = await recipe(page, 'recipe-feed')
  await expect(box.getByRole('listitem').first()).toBeVisible()
  const text = `Hello ${Date.now()}`
  let release = await hold(page, '**/api/demo-posts**')
  await box.getByLabel('New post').fill(text)
  await box.getByRole('button', { name: 'Post' }).click()
  const mine = box.getByRole('listitem').filter({ hasText: text })
  await expect(mine).toContainText('Posting…') // before the server answers
  await expect(box.getByLabel('New post')).toHaveValue('')
  release()
  const like = mine.getByRole('button', { name: `Like: ${text}` })
  await expect(like).toHaveText('♥ 0') // published: the server's copy
  await expect(mine).not.toContainText('Posting…')
  await like.click()
  await expect(like).toHaveAttribute('aria-pressed', 'true')
  await expect(like).toHaveText('♥ 1')
  await expect(like).toBeEnabled() // the server answered
  // A failing unlike: shown at once, and while it's on its way the same post can't be toggled again (the rollback
  // would otherwise race another one); then it goes back.
  await box.getByLabel('Make the server fail').check()
  release = await hold(page, '**/api/demo-posts**')
  await like.click()
  await expect(like).toHaveText('♥ 0')
  await expect(like).toBeDisabled()
  release()
  await expect(box.getByRole('alert')).toHaveText('The like wasn’t saved. It was taken back.')
  await expect(like).toHaveText('♥ 1')
  await expect(like).toHaveAttribute('aria-pressed', 'true')
  // A failing post: taken back, its text back in the box to try again...
  const lost = `Lost ${Date.now()}`
  release = await hold(page, '**/api/demo-posts**')
  await box.getByLabel('New post').fill(lost)
  await box.getByRole('button', { name: 'Post' }).click()
  await expect(box.getByRole('listitem').filter({ hasText: lost })).toContainText('Posting…')
  release()
  await expect(box.getByRole('alert')).toHaveText('The post wasn’t published. It was taken back.')
  await expect(box.getByRole('listitem').filter({ hasText: lost })).toHaveCount(0)
  await expect(box.getByLabel('New post')).toHaveValue(lost)
  // ...unless a newer draft was typed meanwhile: that one stays.
  release = await hold(page, '**/api/demo-posts**')
  await box.getByRole('button', { name: 'Post' }).click()
  await expect(box.getByRole('listitem').filter({ hasText: lost })).toContainText('Posting…')
  await box.getByLabel('New post').fill('Newer draft')
  release()
  await expect(box.getByRole('listitem').filter({ hasText: lost })).toHaveCount(0)
  await expect(box.getByLabel('New post')).toHaveValue('Newer draft')
})

test('recipes: editing a profile shows the save at once; saved, it is the new start; failed, the page goes back', async ({ page }) => {
  await page.goto('/guide/fetching-recipes#editing-a-profile-save-or-roll-back')
  const box = await recipe(page, 'recipe-profile')
  const card = box.getByRole('article', { name: 'Profile' })
  const name = box.getByLabel('Name')
  const save = box.getByRole('button', { name: /Save|Saving…/ })
  await expect(name).not.toHaveValue('') // loaded: the form starts from the profile
  await expect(save).toBeDisabled() // nothing changed yet
  await name.fill('') // required: Save is refused, the field says why, nothing is sent
  await save.click()
  await expect(box.locator('[data-cl-message]')).not.toHaveText('')
  await expect(name).toBeEnabled()
  await expect(box.getByRole('status')).toHaveCount(0)
  const saved = `Grace ${Date.now() % 100000}`
  const release = await hold(page, '**/api/demo-profile**')
  await name.fill(saved)
  await save.click()
  await expect(card.locator('strong')).toHaveText(saved) // before the server answers
  await expect(name).toBeDisabled() // no edits while it saves: the answer would overwrite them
  release()
  await expect(box.getByRole('status')).toHaveText('Saved.')
  await expect(name).toBeEnabled()
  await expect(save).toBeDisabled() // the saved profile is the new starting point
  await box.getByLabel('Make the server fail').check()
  await name.fill('Not saved')
  await save.click()
  await expect(box.getByRole('status')).toContainText('The profile wasn’t saved. The card went back')
  await expect(card.locator('strong')).toHaveText(saved) // rolled back
  await expect(name).toHaveValue('Not saved') // the edits stay, to try again
  await box.getByRole('button', { name: 'Undo changes' }).click()
  await expect(name).toHaveValue(saved)
  await box.getByLabel('Make the server fail').uncheck()
  await name.fill('x'.repeat(41))
  await save.click()
  await expect(name).toHaveAttribute('aria-invalid', 'true') // the server's error, on its field
  await expect(box.locator('[data-cl-message]')).toHaveText('Use 40 characters or fewer.')
  await expect(card.locator('strong')).toHaveText(saved)
})

test('#454 recipes: a chain and parallel requests to an external API (answered here, not by the network)', async ({ page }) => {
  await page.route('https://jsonplaceholder.typicode.com/**', (route) => {
    const u = new URL(route.request().url())
    const id = Number(u.searchParams.get('userId') ?? u.pathname.split('/').pop())
    const headers = { 'access-control-allow-origin': '*' } // as the real API sends
    if (u.pathname.startsWith('/users/')) return route.fulfill({ headers, json: { id, name: id === 1 ? 'Leanne Graham' : 'Ervin Howell' } })
    if (u.pathname === '/posts') return route.fulfill({ headers, json: Array.from({ length: 10 }, (_, i) => ({ id: i, userId: id })) })
    return route.fulfill({ headers, json: [{ completed: false }, { completed: true }, { completed: false }] })
  })
  await page.goto('/guide/fetching-recipes#requests-in-a-chain-and-in-parallel')
  const box = await recipe(page, 'recipe-chain')
  await expect(box.getByRole('status')).toHaveText(/Leanne Graham wrote 10 posts and has\s+2 todos left\./)
  await page.route('https://jsonplaceholder.typicode.com/posts?userId=2', async (route) => {
    await new Promise((r) => setTimeout(r, 800)) // user 2's posts are slow
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: Array.from({ length: 3 }, (_, i) => ({ id: i, userId: 2 })) })
  })
  await box.getByLabel('User').selectOption('2')
  await expect(box.getByRole('status')).toHaveText('Loading…') // never user 2's name with user 1's totals
  await expect(box.getByRole('status')).toHaveText(/Ervin Howell wrote 3 posts/)
})

test('#454 recipes: an expired token is refreshed once, and the request still answers', async ({ page }) => {
  await page.goto('/guide/fetching-recipes#a-token-that-expires')
  const box = await recipe(page, 'recipe-token')
  await box.getByRole('button', { name: 'Ask for the secret' }).click()
  await expect(box.locator('.secret')).toHaveText('The cake is in the fridge.')
  await expect(box.locator('.refreshed')).toHaveText('1')
  await page.waitForTimeout(3300) // the token expires
  const answers: number[] = []
  page.on('response', (r) => { if (r.request().method() === 'GET' && new URL(r.url()).pathname === '/api/demo-auth') answers.push(r.status()) })
  await box.getByRole('button', { name: 'Ask for the secret' }).click()
  await expect(box.locator('.refreshed')).toHaveText('2')
  // Expired, then exactly one retry with the new token. The retry may still be in flight when the count shows 2.
  await expect.poll(() => answers).toEqual([401, 200])
  await expect(box.locator('.secret')).toHaveText('The cake is in the fridge.')
})

test('#454 recipes: a failed token request is shown, not hidden behind an earlier answer', async ({ page }) => {
  await page.goto('/guide/fetching-recipes#a-token-that-expires')
  const box = await recipe(page, 'recipe-token')
  await box.getByRole('button', { name: 'Ask for the secret' }).click()
  await expect(box.locator('.secret')).toHaveText('The cake is in the fridge.')
  await page.route('**/api/demo-auth', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 500, json: { error: 'down' } }) : route.fulfill({ status: 401, json: { error: 'expired' } })))
  await box.getByRole('button', { name: 'Ask for the secret' }).click()
  await expect(box.getByRole('status')).toHaveText("Couldn't get the secret (500).")
})

test('#454 recipes: retry with backoff succeeds on the second attempt', async ({ page }) => {
  await page.goto('/guide/fetching-recipes#retry-with-backoff')
  const box = await recipe(page, 'recipe-retry')
  await expect(box.getByRole('status')).toHaveText(/visits, after 2 attempts\./)
})

test('#454 recipes: prefetch on hover makes the click instant', async ({ page }) => {
  await page.goto('/guide/fetching-recipes#prefetch-on-hover')
  const box = await recipe(page, 'recipe-prefetch')
  await expect(box.getByRole('listitem').first()).toBeVisible()
  const two = box.getByRole('button', { name: 'Page 2' })
  const fetched = page.waitForResponse((r) => r.url().includes('/api/demo-records') && r.url().includes('page=2'))
  await two.hover()
  await fetched
  let requested = false
  page.on('request', (r) => { if (r.url().includes('/api/demo-records') && r.url().includes('page=2')) requested = true })
  await two.click()
  await expect(two).toHaveAttribute('aria-current', 'page')
  await expect(box.getByRole('status')).toHaveText('') // no loading: it came from the cache
  expect(requested).toBe(false)
})

test('#454 recipes: an upload sends the file, and Cancel stops one', async ({ page }) => {
  await page.goto('/guide/fetching-recipes#uploading-a-file')
  const box = await recipe(page, 'recipe-upload')
  await box.getByLabel('A file (up to 1 MB)').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello world') })
  await box.getByRole('button', { name: 'Upload' }).click()
  await expect(box.getByRole('status')).toHaveText('Uploading notes.txt…')
  await expect(box.getByRole('status')).toHaveText('Uploaded notes.txt (11 bytes).')
  await box.getByRole('button', { name: 'Upload' }).click()
  await box.getByRole('button', { name: 'Cancel' }).click()
  await expect(box.getByRole('status')).toHaveText('Uploaded notes.txt (11 bytes).') // the last one; the cancelled one left no error
  await expect(box.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  // Too big after a success: the error shows, not the earlier answer.
  await box.getByLabel('A file (up to 1 MB)').setInputFiles({ name: 'big.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(1_100_000) })
  await box.getByRole('button', { name: 'Upload' }).click()
  await expect(box.getByRole('status')).not.toHaveText(/Uploaded notes\.txt/)
  await expect(box.getByRole('status')).not.toHaveText(/Uploading/)
})

test('#454 recipes: server data first: the number is in the built HTML, then the island fetches it again', async ({ page }) => {
  const html = (await (await page.request.get('/guide/fetching-recipes')).text()).replace(/<!--.*?-->/g, '')
  expect(html).toMatch(/<strong[^>]*>12,400<\/strong> visits,\s*as the server rendered it/)
  await page.goto('/guide/fetching-recipes#server-data-first-then-fresh-in-the-browser')
  await expect(page.locator('#recipe-server-first')).toHaveText(/12,400 visits,\s*fetched again in the browser\./)
})

test('#454 recipes: a server route keeps the API key on the server and trims the answer', async ({ page }) => {
  const seen: string[] = []
  page.on('request', (r) => seen.push(r.url() + ' ' + JSON.stringify(r.headers())))
  await page.goto('/guide/fetching-recipes#external-apis')
  const box = await recipe(page, 'recipe-proxy')
  await expect(box.getByRole('status')).toHaveText('24 °C, sunny spells.')
  await box.getByLabel('City').selectOption('Oslo')
  await expect(box.getByRole('status')).toHaveText('3 °C, light snow.')
  expect(seen.join('\n')).not.toContain('demo-secret-key') // never in the browser
  expect(seen.join('\n')).not.toContain('/api/demo-vendor')
  expect(await (await page.request.get('/api/demo-weather?city=Lima')).json()).toEqual({ temp: 19, summary: 'Overcast' }) // trimmed
  expect((await page.request.get('/api/demo-vendor?city=lima')).status()).toBe(401) // the keyed API refuses without it
})

test('#454 recipes: a rate-limited answer says when to try again (GitHub, answered here)', async ({ page }) => {
  let limited = false
  await page.route('https://api.github.com/repos/forinda/clarusjs', (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-ratelimit-reset' }
    if (limited) return route.fulfill({ status: 403, headers: { ...headers, 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Date.UTC(2026, 0, 1, 13, 5) / 1000) }, json: { message: 'API rate limit exceeded' } })
    return route.fulfill({ headers, json: { full_name: 'forinda/clarusjs', stargazers_count: 42 } })
  })
  await page.goto('/guide/fetching-recipes#external-apis')
  const box = await recipe(page, 'recipe-rate-limit')
  await expect(box.getByRole('status')).toHaveText('forinda/clarusjs has 42 stars.')
  limited = true
  await box.getByRole('button', { name: 'Ask again' }).click()
  await expect(box.getByRole('status')).toHaveText('Rate limited until 13:05:00 UTC.')
})

test('#456 folder layouts: the tour pages are wrapped in tour/+layout.tscl, on the server and by the client router', async ({ page }) => {
  await page.goto('/tour/1')
  await expect(page).toHaveTitle(/^Client tour, step 1/) // the layout's title, from the route's params
  await expect(page.locator('.td-sidebar, nav[aria-label]').first()).toBeVisible() // the docs layout around the page
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.getByRole('link', { name: 'Step 2 →' }).click() // the router renders the next step in the browser
  await expect(page).toHaveURL(/\/tour\/2$/)
  await expect(page).toHaveTitle(/^Client tour, step 2/)
  expect((await page.request.get('/tour/+layout')).status()).toBe(404) // + files are never routes
})

test('#457 folder guards: /members sends signed-out visitors to sign in, and lets signed-in ones through', async ({ page, baseURL }) => {
  await page.goto('/members')
  await expect(page).toHaveURL(/\/guide\/auth\?next=%2Fmembers#islands-and-endpoints$/) // the guard's redirect
  // signed in through the demo's endpoint: its cookie is signed (#896·3), so one set by hand wouldn't do
  const signIn = await page.request.post('/api/demo-session', { data: { name: 'Ada' }, headers: { origin: new URL(baseURL!).origin } })
  expect(signIn.status()).toBe(200)
  await page.goto('/members')
  await expect(page.getByRole('heading', { level: 1, name: 'Members' })).toBeVisible()
  await expect(page.getByText('Hello, Ada.')).toBeVisible() // load() ran after the guard, reading locals.user
  expect((await page.request.get('/members/+guard')).status()).toBe(404) // a guard is never an endpoint or a page
})

test('#458 automatic imports: components used by name render on the server, and an island attaches', async ({ page }) => {
  // <item-list> in the Slots demo and <tour-keys> on the tour pages have no @import.
  const slots = await (await page.request.get('/guide/slots')).text()
  expect(slots).toMatch(/<ul class="item-list[^"]*"/)
  await page.goto('/tour/1')
  await expect(page.locator('cl-island[c*="tour-keys"]')).toHaveCount(1)
})

test('#442 component events: the form hears its fields\' (blur) and the combobox\'s (change), and cancels a fourth language', async ({ page }) => {
  await page.goto('/guide/forms')
  const form = page.locator('cl-island[c="signup-form"]')
  await expect(form).toHaveAttribute('data-cl-ready', '')
  for (const island of await form.locator('cl-island').all()) await expect(island).toHaveAttribute('data-cl-ready', '')
  const activity = form.locator('.signup-activity')
  await form.getByLabel('Name').focus()
  await form.getByLabel('Email').focus() // leaves Name
  await expect(activity).toHaveText('Left the name field.')
  const langs = form.getByRole('combobox', { name: 'Languages' })
  await langs.click()
  await form.getByRole('option', { name: 'Kiswahili' }).click()
  await expect(activity).toHaveText('Added Kiswahili (select).')
  await form.getByRole('option', { name: 'Français' }).click()
  await expect(form.locator('.signup-lists')).toContainText('Languages: en, sw, fr')
  await form.getByRole('option', { name: 'Yorùbá' }).click() // a fourth: the form cancels it
  await expect(activity).toHaveText('Up to 3 languages: Yorùbá was not added.')
  await expect(form.locator('.signup-lists')).toContainText('Languages: en, sw, fr')
  await expect(form.getByRole('option', { name: 'Yorùbá' })).toHaveAttribute('aria-selected', 'false')
  await form.getByRole('button', { name: 'Remove Kiswahili' }).click()
  await expect(activity).toHaveText('Removed Kiswahili (remove).')
})

test('#463 attributes on a component land on its root element', async ({ page }) => {
  const html = await (await page.request.get('/guide/slots')).text()
  expect(html).toMatch(/<ul[^>]*\bid="slots-demo-steps"[^>]*>/)
  await page.goto('/guide/slots#slots-that-pass-data')
  const list = page.getByRole('list', { name: 'Learn steps' }) // aria-label, from the tag
  await expect(list).toHaveAttribute('id', 'slots-demo-steps')
  await expect(list.getByRole('listitem')).toHaveCount(3)
})

test('#464 ui-primitives: roving focus, typeahead, and a popover that positions, dismisses and returns focus', async ({ page }) => {
  await page.goto('/guide/ui-primitives')
  const demo = page.locator('.primitives-demo')
  await expect(demo.locator('xpath=ancestor::cl-island')).toHaveAttribute('data-cl-ready', '')
  const toolbar = demo.getByRole('toolbar', { name: 'Formatting' })
  await expect(toolbar.getByRole('button', { name: /Bold/ })).toHaveAttribute('tabindex', '0')
  await expect(toolbar.getByRole('button', { name: /Italic/ })).toHaveAttribute('tabindex', '-1') // one tab stop
  await toolbar.getByRole('button', { name: /Bold/ }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(toolbar.getByRole('button', { name: /Italic/ })).toBeFocused()
  await page.keyboard.press('ArrowRight') // Underline is disabled: skipped
  await expect(toolbar.getByRole('button', { name: 'Clear' })).toBeFocused()
  const list = demo.getByRole('listbox', { name: 'Fruit' })
  await list.getByRole('option', { name: 'Apple' }).focus()
  await page.keyboard.press('b')
  await expect(list.getByRole('option', { name: 'Banana' })).toBeFocused()
  await page.keyboard.press('b')
  await expect(list.getByRole('option', { name: 'Blueberry' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(demo.locator('.primitives-picked')).toHaveText('Picked: Blueberry')
  const details = demo.getByRole('button', { name: 'Details' })
  await details.click()
  const popup = demo.getByRole('dialog', { name: 'Details' })
  await expect(popup).toHaveAttribute('data-state', 'open')
  await expect(popup).toHaveAttribute('data-side', /^(bottom|top)$/)
  await popup.getByRole('button', { name: 'Done' }).focus()
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await expect(demo.locator('.primitives-closed')).toHaveText('Closed by escape-key.')
  await expect(details).toBeFocused() // focus came back
  await details.click()
  await page.locator('h1').click() // outside
  await expect(demo.getByRole('dialog')).toHaveCount(0)
  await expect(demo.locator('.primitives-closed')).toHaveText('Closed by outside-press.')
})

test('#465 parts: dialog and popover open with no JavaScript of their own, the accordion is exclusive, switch and field are wired', async ({ page }) => {
  await page.goto('/guide/ui-primitives#parts')
  const demo = page.locator('.parts-demo')
  await expect(demo.locator('xpath=ancestor::cl-island')).toHaveAttribute('data-cl-ready', '')
  await demo.getByRole('button', { name: 'Delete file…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete this file?' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused() // modal: focus moved in
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await demo.getByRole('button', { name: 'Share' }).click()
  const popover = demo.locator('#parts-popover')
  await expect(popover).toBeVisible()
  await page.locator('h1').click() // light dismiss
  await expect(popover).toBeHidden()
  const [first, second] = [demo.locator('details').first(), demo.locator('details').nth(1)]
  await expect(first).toHaveAttribute('open', '')
  await second.locator('summary').click()
  await expect(second).toHaveAttribute('open', '')
  await expect(first).not.toHaveAttribute('open', '') // exclusive
  const wifi = demo.getByRole('switch', { name: 'Wi-Fi' })
  await wifi.click()
  await expect(demo.locator('.parts-wifi')).toHaveText('Wi-Fi is off.')
  await expect(demo.locator('[data-part="switch"]')).not.toHaveAttribute('data-checked', '')
  const email = demo.getByLabel('Email', { exact: true })
  await expect(email).toHaveAttribute('aria-describedby', 'parts-email-description')
  await email.fill('ada')
  await email.blur()
  await expect(demo.getByRole('alert')).toHaveText('Enter an email address.')
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  await email.fill('ada@example.com')
  await expect(demo.getByRole('alert')).toHaveCount(0)
  await demo.getByLabel('Size').selectOption('s') // the select part, two-way
  await expect(demo.locator('.parts-size')).toHaveText('Size: s')
  await expect(demo.getByRole('option', { name: 'Large' })).toBeDisabled()
})

// #467: the Components section, a page per part, styled by @clarusjs/ui; axe on every one.
for (const part of ['dialog', 'popover', 'accordion', 'switch', 'field', 'select', 'combobox', 'tabs', 'radio', 'tooltip', 'menu']) {
  test(`#467 components/${part}: the demo works and has no axe violations`, async ({ page }) => {
    await page.goto(`/components/${part}`)
    const gallery = page.locator(`[data-gallery="${part}"]`)
    await expect(gallery.locator('xpath=ancestor::cl-island')).toHaveAttribute('data-cl-ready', '')
    expect((await (await axe(page)).include(`[data-gallery="${part}"]`).analyze()).violations).toEqual([])
  })
}

// #1632, #1633: a page per remaining part. Each demo's islands attach, axe finds nothing, and one interaction works.
const partDemo = async (page: Page, part: string) => {
  await page.goto(`/components/${part}`)
  const demo = page.locator(`[data-gallery="${part}"]`)
  for (const island of await demo.locator('xpath=descendant-or-self::cl-island | ancestor::cl-island').all())
    await expect(island).toHaveAttribute('data-cl-ready', '')
  expect((await (await axe(page)).include(`[data-gallery="${part}"]`).analyze()).violations).toEqual([])
  return demo
}
const partChecks: Record<string, (demo: Locator, page: Page) => Promise<void>> = {
  toast: async (demo, page) => {
    await demo.getByRole('button', { name: 'Archive' }).click()
    const region = page.getByRole('region', { name: 'Demo notifications' })
    await expect(region).toContainText('Archived')
    await region.getByRole('button', { name: 'Undo' }).click()
    await expect(demo.locator('.part-out')).toHaveText('Undone 1 time.')
  },
  slider: async (demo) => {
    const volume = demo.getByRole('slider', { name: 'Volume' })
    await volume.focus()
    await volume.press('ArrowRight')
    await expect(demo.locator('.part-out')).toContainText('Volume 31')
  },
  'file-drop': async (demo) => {
    await demo.locator('input[type=file]').setInputFiles([{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') }])
    await expect(demo.getByRole('status')).toHaveText('notes.txt: not an image or PDF')
    await demo.locator('input[type=file]').setInputFiles([{ name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') }])
    await expect(demo.getByRole('status')).toHaveText('1 file picked.')
  },
  listbox: async (demo) => {
    const q = demo.getByRole('textbox', { name: 'Search commands' })
    await q.fill('rep')
    await expect(demo.getByRole('option')).toHaveCount(1)
    await q.press('ArrowDown')
    await q.press('Enter')
    await expect(demo.locator('.part-out')).toHaveText('Ran: replace')
  },
  'number-field': async (demo) => {
    await demo.getByRole('button', { name: 'Increase Quantity' }).click()
    await expect(demo.getByRole('spinbutton', { name: 'Quantity' })).toHaveValue('2')
    await expect(demo.locator('.part-out')).toContainText('2 at')
  },
  'date-field': async (demo) => {
    const groupDate = demo.getByRole('group', { name: 'Date' })
    await groupDate.getByRole('spinbutton').first().focus()
    await groupDate.getByRole('spinbutton').first().press('ArrowUp')
    await expect(demo.locator('.part-out')).toHaveText('2026-01-17 at 09:30.')
  },
  'otp-field': async (demo) => {
    await demo.getByLabel('Verification code').fill('123456')
    await expect(demo.getByRole('status')).toHaveText('Checking 123456…')
  },
  sidebar: async (demo) => {
    const trigger = demo.getByRole('button', { name: 'Menu' })
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await trigger.click()
  },
  toggle: async (demo) => {
    await demo.getByRole('button', { name: 'Bold' }).click()
    await demo.getByRole('button', { name: 'Left' }).focus()
    await demo.getByRole('button', { name: 'Left' }).press('ArrowRight')
    await expect(demo.getByRole('button', { name: 'Center' })).toBeFocused()
    await demo.getByRole('button', { name: 'Center' }).press('Space')
    await expect(demo.locator('.part-out')).toHaveText('Bold on, aligned center.')
  },
  checkbox: async (demo) => {
    const all = demo.getByRole('checkbox', { name: 'All toppings' })
    await expect(all).toHaveJSProperty('indeterminate', true)
    await all.check()
    await expect(demo.locator('.part-out')).toHaveText('Not agreed; toppings: cheese, ham, olives.')
  },
  'chip-input': async (demo) => {
    const input = demo.getByRole('textbox', { name: 'Tags' })
    await input.fill('forms')
    await input.press('Enter')
    await expect(demo.locator('.part-out')).toHaveText('3 tags: islands, signals, forms')
    await input.press('Backspace')
    await expect(demo.locator('.part-out')).toHaveText('2 tags: islands, signals')
  },
  autocomplete: async (demo) => {
    const city = demo.getByRole('combobox', { name: 'City' })
    await city.pressSequentially('Na')
    await city.press('ArrowDown')
    await city.press('Enter')
    await expect(demo.locator('.part-out')).toHaveText('City: Nairobi')
  },
  'sortable-list': async (demo) => {
    const first = demo.getByRole('option', { name: 'Write the docs' }).or(demo.getByRole('listitem').filter({ hasText: 'Write the docs' })).first()
    await first.focus()
    await first.press('Space')
    await first.press('ArrowDown')
    await first.press('Space')
    await expect(demo.locator('.part-out')).toHaveText('Order: tests, docs, release')
  },
  'context-menu': async (demo, page) => {
    const file = demo.getByText('report.pdf', { exact: true })
    await file.focus()
    await file.press('Shift+F10')
    await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeVisible()
    await page.getByRole('menuitem', { name: 'Rename' }).click()
    await expect(demo.locator('.part-out')).toHaveText('Last: rename')
  },
  menubar: async (demo, page) => {
    const file = demo.getByRole('menuitem', { name: 'File' })
    await file.focus()
    await file.press('ArrowRight')
    await expect(demo.getByRole('menuitem', { name: 'Edit' })).toBeFocused()
    await demo.getByRole('menuitem', { name: 'Edit' }).press('ArrowDown')
    // By keyboard, not a pointer click: a click on an item of an anchored menu still settling can time out (a flake)
    await expect(page.getByRole('menuitem', { name: 'Undo' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitem', { name: 'Redo' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(demo.locator('.part-out')).toHaveText('Last: Edit: redo')
  },
  'nav-menu': async (demo) => {
    await demo.getByRole('button', { name: 'Guides' }).click()
    await expect(demo.getByRole('link', { name: 'API routes' })).toBeVisible()
    await demo.getByRole('button', { name: 'Guides' }).press('Escape')
    await expect(demo.getByRole('link', { name: 'API routes' })).toBeHidden()
  },
  'preview-card': async (demo) => {
    await demo.getByRole('link', { name: 'clarusjs' }).focus()
    await expect(demo.getByText('Components compiled to server HTML and small islands.')).toBeVisible()
  },
  toolbar: async (demo) => {
    await demo.getByRole('button', { name: 'Bold' }).focus()
    await demo.getByRole('button', { name: 'Bold' }).press('ArrowRight')
    await expect(demo.getByRole('button', { name: 'Italic' })).toBeFocused()
    await demo.getByRole('button', { name: 'Italic' }).press('End')
    await expect(demo.getByRole('button', { name: 'Undo' })).toBeFocused()
  },
  fieldset: async (demo) => {
    await expect(demo.getByRole('group', { name: 'Shipping address' })).toHaveAccessibleDescription('Where the parcel goes.')
    await demo.getByRole('checkbox', { name: 'Ship to my billing address' }).check()
    await expect(demo.getByRole('textbox', { name: 'Street' })).toBeDisabled()
  },
  'form-errors': async (demo) => {
    await demo.getByRole('button', { name: 'Sign up' }).click()
    const alert = demo.locator('[data-part="form-errors"]') // a summary, not an alert (#858 A3)
    await expect(alert.getByRole('link')).toHaveText(['Enter your name.', 'Enter an email address.'])
    await expect(alert).toBeFocused() // no forms engine to focus a field: the summary takes focus, so it's read (#1711 review)
    await alert.getByRole('link', { name: 'Enter an email address.' }).click()
    await expect(demo.getByRole('textbox', { name: 'Email' })).toBeFocused()
  },
}
for (const [part, check] of Object.entries(partChecks)) {
  test(`#1632 #1633 components/${part}: the demo works and has no axe violations`, async ({ page }) => {
    await check(await partDemo(page, part), page)
  })
}

test('nav-menu: a pointer leaving just as a panel opens still closes it (its toggle comes a task later)', async ({ page }) => {
  await page.goto('/components/nav-menu')
  const demo = page.locator('[data-gallery="nav-menu"]')
  await expect(demo.getByRole('button', { name: 'Guides' }).locator('xpath=ancestor::cl-island[1]')).toHaveAttribute('data-cl-ready', '')
  await demo.evaluate((g) => {
    const nav = g.querySelector('[data-part="nav-menu"]')!
    ;(g.querySelector('[data-part="nav-menu"] [popover]') as HTMLElement).showPopover()
    nav.dispatchEvent(new PointerEvent('pointerleave')) // before the panel's toggle event
  })
  await expect(demo.getByRole('link', { name: 'API routes' })).toBeHidden({ timeout: 2000 })
})

test('nav-menu: a hover still waiting to open does not reopen a panel the keyboard opened and closed', async ({ page }) => {
  await page.goto('/components/nav-menu')
  const demo = page.locator('[data-gallery="nav-menu"]')
  const guides = demo.getByRole('button', { name: 'Guides' })
  await expect(guides.locator('xpath=ancestor::cl-island[1]')).toHaveAttribute('data-cl-ready', '')
  // The pointer arrives (its open waits 150 ms), and within that the keyboard opens and closes the panel
  await guides.evaluate((t) => {
    t.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
    ;(t as HTMLElement).click()
    t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    ;(document.querySelector('[data-gallery="nav-menu"] [popover]:popover-open') as HTMLElement | null)?.hidePopover()
  })
  await page.waitForTimeout(400)
  await expect(demo.getByRole('link', { name: 'API routes' })).toBeHidden()
})

test('#465 tabs: Radix-shaped on context, server-rendered ARIA; click, arrow keys, Home and End select, panels follow', async ({ page }) => {
  await page.goto('/components/tabs')
  const gallery = page.locator('[data-gallery="tabs"]')
  const list = gallery.getByRole('tablist', { name: 'Install' })
  const panel = (name: string) => gallery.getByRole('tabpanel', { name })
  // Before any script: the server already hid the other panels, so nothing jumps.
  const html = await (await page.request.get('/components/tabs')).text()
  expect(html).toMatch(/id="gallery-install-panel-pnpm"[^>]*hidden/)
  await expect(list.locator('xpath=ancestor::cl-island')).toHaveAttribute('data-cl-ready', '')
  await expect(panel('npm')).toBeVisible()
  await list.getByRole('tab', { name: 'pnpm' }).click()
  await expect(list.getByRole('tab', { name: 'pnpm' })).toHaveAttribute('aria-selected', 'true')
  await expect(panel('pnpm')).toBeVisible()
  await expect(page.locator('#gallery-install-panel-npm')).toBeHidden()
  await page.keyboard.press('ArrowRight')
  await expect(list.getByRole('tab', { name: 'yarn' })).toBeFocused()
  await expect(panel('yarn')).toBeVisible()
  await page.keyboard.press('Home')
  await expect(panel('npm')).toBeVisible()
  await expect(page.locator('#gallery-install-panel-yarn')).toBeHidden()
})

test('#465 tabs bound two ways in an island: [(value)], a cancelling (change), and the page\'s own handlers in a panel', async ({ page }) => {
  await page.goto('/components/tabs')
  const demo = page.locator('.tabs-bound-demo')
  await expect(demo.locator('xpath=ancestor::cl-island').first()).toHaveAttribute('data-cl-ready', '')
  const list = demo.getByRole('tablist', { name: 'Package manager' })
  await list.getByRole('tab', { name: 'pnpm' }).click()
  await expect(demo.locator('.bound-out')).toHaveText('Selected: pnpm')
  await expect(demo.getByRole('tabpanel', { name: 'pnpm' })).toBeVisible()
  await list.getByRole('tab', { name: 'npm', exact: true }).click()
  await demo.locator('.bound-inc').click()
  await demo.locator('.bound-inc').click()
  await expect(demo.locator('.bound-count')).toHaveText('2')
  await demo.getByLabel('Locked').check()
  await list.getByRole('tab', { name: 'yarn' }).click()
  await expect(list.getByRole('tab', { name: 'npm', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(demo.locator('.bound-out')).toHaveText('Selected: npm')
  expect((await (await axe(page)).include('.tabs-bound-demo').analyze()).violations).toEqual([])
})

test('#465 radio group: native radios bound two ways from an island; arrow keys select; the server checked one', async ({ page }) => {
  const html = await (await page.request.get('/components/radio')).text()
  expect(html).toMatch(/value="m" checked/)
  await page.goto('/components/radio')
  const group = page.getByRole('group', { name: 'Size' })
  await expect(page.locator('[data-gallery="radio"]').locator('xpath=ancestor::cl-island').first()).toHaveAttribute('data-cl-ready', '')
  await group.getByRole('radio', { name: 'Small' }).check()
  await expect(page.locator('.gallery-out')).toHaveText('Size: s')
  await page.keyboard.press('ArrowDown')
  await expect(group.getByRole('radio', { name: 'Medium' })).toBeChecked()
  await expect(page.locator('.gallery-out')).toHaveText('Size: m')
  await expect(group.locator('[data-part="radio"][data-checked]')).toHaveCount(1)
})

test('#465 tooltip: shown on hover and on focus, described by its trigger, closed by Escape', async ({ page }) => {
  await page.goto('/components/tooltip')
  const trigger = page.getByRole('button', { name: 'Copy link' })
  const tip = page.getByRole('tooltip')
  await expect(trigger).toHaveAccessibleDescription('Copies the page\'s address')
  await expect(page.locator('[data-gallery="tooltip"]').locator('xpath=ancestor::cl-island').first()).toHaveAttribute('data-cl-ready', '')
  await trigger.hover()
  await expect(tip).toBeVisible()
  await page.mouse.move(0, 0)
  await expect(tip).toBeHidden()
  await trigger.focus()
  await expect(tip).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tip).toBeHidden()
})

test('#465 menu: the trigger opens the list and focus moves in; arrows, typeahead and Enter pick; Escape closes', async ({ page }) => {
  await page.goto('/components/menu')
  await expect(page.locator('[data-gallery="menu"]').locator('xpath=ancestor::cl-island').first()).toHaveAttribute('data-cl-ready', '')
  const trigger = page.getByRole('button', { name: 'Actions' })
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await trigger.click()
  const menu = page.getByRole('menu', { name: 'Actions' })
  await expect(menu).toBeVisible()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(menu.getByRole('menuitem', { name: 'Copy' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('menuitem', { name: 'Rename' })).toBeFocused()
  await page.keyboard.press('ArrowDown') // Archive is disabled: skipped
  await expect(menu.getByRole('menuitem', { name: 'Delete' })).toBeFocused()
  await page.keyboard.press('r')
  await expect(menu.getByRole('menuitem', { name: 'Rename' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.gallery-out')).toHaveText('Picked: rename')
  await expect(menu).toBeHidden()
  await trigger.click()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
})

test('#467 components: @clarusjs/ui styles the parts in the site\'s tokens; interactions on a few pages', async ({ page }) => {
  await page.goto('/components/dialog')
  const trigger = page.getByRole('button', { name: 'Delete file…' })
  // the site's own radius token (0 under the Bridge look, #1352), not a fixed value
  const radius = await trigger.evaluate((el) => [getComputedStyle(el).borderRadius, getComputedStyle(el).getPropertyValue('--ui-radius').trim()])
  expect(radius[0]).toBe(radius[1])
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Delete this file?' })
  await expect(dialog).toBeVisible()
  expect((await (await axe(page)).include('dialog[open]').analyze()).violations).toEqual([]) // open, too
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await page.goto('/components/switch')
  await page.getByRole('switch', { name: 'Notifications' }).click()
  await expect(page.locator('.gallery-out')).toHaveText('Notifications off, terms not agreed.')
  await page.goto('/components/combobox')
  await page.getByRole('combobox', { name: 'Fruit' }).click()
  await page.getByRole('option', { name: 'Banana' }).click()
  await expect(page.locator('.gallery-out')).toHaveText('Fruit: banana')
})

test('events fallthrough: (click) on a component without that @event listens on what it renders', async ({ page }) => {
  await page.goto('/guide/events#events-on-what-a-component-renders')
  const demo = page.locator('cl-island[c="fallthrough-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  await demo.getByRole('button', { name: 'Like' }).click()
  await demo.getByRole('button', { name: 'Like' }).click()
  await expect(demo.locator('.likes')).toHaveText('2 likes')
})

test('version badges: a feature says when it came; the heading id and contents leave the badge out', async ({ page }) => {
  await page.goto('/guide/components')
  const heading = page.locator('h3#a-component-that-stands-for-an-element-extends')
  await expect(heading.locator('.version[data-version="since"]')).toHaveText('Since 0.16.0')
  const toc = page.locator('aside.td-toc a[href="#a-component-that-stands-for-an-element-extends"]')
  await expect(toc).toHaveText('A component that stands for an element: @extends')
})

test('#373: the version menu (a slot of the theme): the current version, release notes; no JavaScript needed', async ({ browser }) => {
  const version = JSON.parse(readFileSync(new URL('../../clarusjs/package.json', import.meta.url), 'utf8')).version
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/guide/lists')
  // In the header, with search: where readers look for them, not at the foot of the sidebar.
  const header = page.locator('.td-site-header')
  const button = header.getByRole('button', { name: `Version: v${version}` })
  await expect(button).toBeVisible()
  const menu = header.locator('#td_version-menu')
  await expect(menu.getByRole('link', { name: 'Release notes' })).toBeHidden()
  await button.click()
  await expect(menu.getByRole('link', { name: `v${version} (latest)` })).toHaveAttribute('aria-current', 'true')
  // #129: each archived version, at the same page
  // The served ones only: a retired version leaves the menu. The menu holds the newest five (menu: 5 in
  // vite.config.ts); older ones are on All versions (the next test).
  const served = JSON.parse(readFileSync(new URL('../versions.json', import.meta.url), 'utf8')).versions.filter((x: { retired?: boolean }) => !x.retired)
  for (const { version: v } of served.slice(0, 5)) {
    await expect(menu.getByRole('link', { name: `v${v}`, exact: true })).toHaveAttribute('href', `/v${v}/guide/lists`)
  }
  for (const { version: v } of served.slice(5)) await expect(menu.getByRole('link', { name: `v${v}`, exact: true })).toHaveCount(0)
  await menu.getByRole('link', { name: 'Release notes' }).click()
  await expect(page).toHaveURL(/\/releases$/)
  await context.close()
})

test('search and the version menu are in the header at every width; the wide sidebar repeats neither', async ({ page }) => {
  for (const width of [1440, 1024, 800]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/guide/lists')
    const header = page.locator('.td-site-header')
    await expect(header.getByRole('button', { name: /Search/ }), `${width}`).toBeVisible()
    await expect(header.getByRole('button', { name: /^Version: / }), `${width}`).toBeVisible()
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.locator('.td-sidebar .td-sidebar-search')).toHaveCount(0)
  await expect(page.locator('.td-sidebar .td-version-menu')).toBeHidden()
  // Ctrl/⌘K and the header's button still open search.
  await page.locator('.td-site-header').getByRole('button', { name: /Search/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('#129: All versions: the menu links a page listing the latest docs and each archived version, with its release', async ({ page }) => {
  const { versions } = JSON.parse(readFileSync(new URL('../versions.json', import.meta.url), 'utf8'))
  await page.goto('/guide/lists')
  await page.locator('.td-site-header').getByRole('button', { name: /^Version: / }).click()
  await page.locator('#td_version-menu').getByRole('link', { name: 'All versions' }).click()
  await expect(page).toHaveURL(/\/versions$/)
  const table = page.locator('table.version-list')
  await expect(table.getByRole('link', { name: /\(latest\)/ }).or(table.locator('a[href="/"]'))).toHaveCount(1)
  for (const v of versions.filter((x: { retired?: boolean }) => !x.retired)) {
    await expect(table.getByRole('link', { name: `v${v.version}`, exact: true })).toHaveAttribute('href', `/v${v.version}/`)
    await expect(table).toContainText(v.tag)
  }
})

test('#373: the phone drawer ends with the site\'s own links, those its links row doesn\'t have; not on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/guide/lists')
  await page.getByRole('button', { name: 'Open menu' }).click()
  const drawer = page.locator('.td-sidebar')
  await expect(drawer.locator('.td-version-menu summary')).toBeVisible()
  const own = drawer.locator('.drawer-footer')
  await expect(own.getByRole('link', { name: 'For AI agents' })).toBeVisible()
  await expect(own.getByRole('link', { name: 'GitHub' })).toHaveCount(0) // already in the links row
  await expect(own).toContainText('MIT licensed')
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(own).toBeHidden()
})

test('navigation guide: the query demo keeps its search in the URL (setSearch replaces the entry), and a reload shows the same results', async ({ page }) => {
  await page.goto('/guide/navigation')
  const demo = page.locator('.query-demo')
  await expect(page.locator('cl-island[c="query-demo"]')).toHaveAttribute('data-cl-ready', '')
  await expect(demo.getByRole('listitem')).toHaveCount(8)
  const depth = await page.evaluate(() => history.length)
  await demo.getByRole('searchbox', { name: 'Search' }).fill('s')
  await demo.getByLabel('Tag').selectOption('templates')
  await demo.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page).toHaveURL(/\?q=s&tag=templates$/)
  await expect(page.locator('.query-demo').getByRole('listitem')).toHaveText([/Lists/, /Conditionals/, /Slots/])
  expect(await page.evaluate(() => history.length)).toBe(depth) // replaced, not pushed
  await page.reload()
  await expect(page.locator('cl-island[c="query-demo"]')).toHaveAttribute('data-cl-ready', '')
  await expect(page.locator('.query-demo').getByRole('listitem')).toHaveCount(3)
  await page.locator('.query-demo').getByRole('button', { name: 'Clear' }).click()
  await expect(page).toHaveURL(/\/guide\/navigation$/)
  await expect(page.locator('.query-demo').getByRole('listitem')).toHaveCount(8)
})

test('navigation guide: a search from the query demo keeps the scroll position; Back after a link restores it', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/guide/navigation')
  await expect(page.locator('cl-island[c="query-demo"]')).toHaveAttribute('data-cl-ready', '')
  await page.locator('.query-demo').scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => scrollY)
  expect(before).toBeGreaterThan(200)
  await page.locator('.query-demo').getByRole('searchbox', { name: 'Search' }).fill('s')
  await page.locator('.query-demo').getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page).toHaveURL(/\?/)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before - 40)
  const at = await page.evaluate(() => scrollY)
  // A slow machine (CI): Back comes before the link's page change has swapped (its view transition still snapshots).
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document)
    document.startViewTransition = ((update: () => Promise<void>) => start(() => new Promise((r) => setTimeout(r, 300)).then(update))) as typeof start
  })
  await page.getByRole('link', { name: 'Fetching', exact: true }).first().click()
  await expect(page).toHaveURL(/\/guide\/fetching/)
  await page.goBack()
  await expect(page).toHaveURL(/\/guide\/navigation/)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(at - 40)
  expect(errors).toEqual([]) // Back while the last page change still animates skips its view transition, quietly
})

test('animations guide: what @if and @for insert animates in with @starting-style; reduced motion drops the movement', async ({ page }) => {
  await page.goto('/guide/animations')
  await expect(page.locator('cl-island[c="enter-demo"]')).toHaveAttribute('data-cl-ready', '')
  // Transitions started, as they start (transitionrun), so a slow runner can't miss one that has already ended.
  const started = async (click: () => Promise<void>, sel: string) => {
    await page.evaluate(() => { (window as { runs?: string[] }).runs = []; addEventListener('transitionrun', (e) => (window as { runs?: string[] }).runs!.push(`${(e.target as Element).matches(document.body.dataset.sel!) ? '' : 'other:'}${e.propertyName}`)) })
    await page.evaluate((s) => (document.body.dataset.sel = s), sel)
    await click()
    await expect.poll(() => page.evaluate(() => (window as { runs?: string[] }).runs!.filter((r) => !r.startsWith('other:')).length)).toBeGreaterThan(0)
    return page.evaluate(() => [...new Set((window as { runs?: string[] }).runs!.filter((r) => !r.startsWith('other:')))].sort())
  }
  expect(await started(() => page.getByRole('button', { name: 'Show the panel' }).click(), '.enter-panel')).toEqual(['opacity', 'translate'])
  expect(await started(() => page.getByRole('button', { name: 'Add a row' }).click(), '.enter-rows li')).toEqual(['opacity', 'translate'])
  // Reduced motion: no movement (this site's theme also shortens every transition to nothing).
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: 'Add a row' }).click()
  expect(await page.locator('.enter-rows li').last().evaluate((el) => getComputedStyle(el).translate)).toBe('none')
})

test('animations guide: @transition plays the leave before removing the panel, and out-in waits for the old step', async ({ page }) => {
  await page.goto('/guide/animations')
  const demo = page.locator('cl-island[c="transition-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  // Leaving: still there, inert and in its leave classes, then gone once its 200 ms transition ends.
  await demo.getByRole('button', { name: 'Hide the panel' }).click()
  const panel = demo.locator('.transition-panel')
  await expect(panel).toHaveClass(/fade-leave-active/)
  await expect(panel).toHaveAttribute('inert', '')
  await expect(panel).toHaveCount(0)
  // Entering again: the enter classes, then none.
  await demo.getByRole('button', { name: 'Show the panel' }).click()
  await expect(demo.locator('.transition-panel')).toHaveClass(/fade-enter-active/)
  await expect(demo.locator('.transition-panel')).toHaveClass('transition-panel')
  // out-in: the next step is inserted only once the current one has left.
  await page.evaluate(() => {
    const seen: string[] = []
    ;(window as { seen?: string[] }).seen = seen
    new MutationObserver(() => seen.push([...document.querySelectorAll('.transition-step')].map((s) => s.getAttribute('data-step')).join(','))).observe(document.querySelector('.transition-steps')!, { childList: true, subtree: true })
  })
  await demo.getByRole('button', { name: 'Next step' }).click()
  await expect(demo.locator('.transition-step')).toHaveAttribute('data-step', '2')
  await expect(demo.locator('.transition-step')).toHaveCount(1)
  expect(await page.evaluate(() => (window as { seen?: string[] }).seen!.includes('1,2'))).toBe(false) // never both at once
  // Reduced motion: nothing to wait for, so the panel goes at once. Its normal leave is made 2 s first, so a leave that
  // still animated would miss the 500 ms below (under reduced motion the demo's `transition: none` still wins).
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await demo.locator('.transition-panel').evaluate((el) => ((el as HTMLElement).style.transitionDuration = '2s'))
  await demo.getByRole('button', { name: 'Hide the panel' }).click()
  await expect(demo.locator('.transition-panel')).toHaveCount(0, { timeout: 500 })
})

test('animations guide: @transition on a list: rows enter, leave before they go, and slide into place when reversed', async ({ page }) => {
  await page.goto('/guide/animations')
  const demo = page.locator('cl-island[c="transition-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  const rows = demo.locator('.transition-list li')
  await demo.getByRole('button', { name: 'Add a fruit' }).click()
  await expect(demo.locator('li[data-fruit="Date"]')).toHaveClass(/list-enter-active/)
  await expect(demo.locator('li[data-fruit="Date"]')).toHaveClass('')
  await demo.getByRole('button', { name: 'Remove the first' }).click()
  const apple = demo.locator('li[data-fruit="Apple"]')
  await expect(apple).toHaveClass(/list-leave-active/)
  await expect(apple).toHaveAttribute('inert', '')
  await expect(apple).toHaveCount(0)
  await demo.getByRole('button', { name: 'Reverse' }).click()
  await expect(demo.locator('li.list-move').first()).toBeAttached()
  await expect(rows).toHaveText(['Date', 'Cherry', 'Banana'])
  await expect(demo.locator('li.list-move')).toHaveCount(0)
})

// #912 P8: a row moved again while it's still moving slides to its new place. The first move's end used to take the
// -move class off once the second move cancelled its transition, so the row jumped there (Chromium and Firefox alike).
test('#912 P8: a row moved again while it is still moving slides again: the first move\'s end leaves the second\'s class on', async ({ page }) => {
  await page.goto('/guide/animations')
  const demo = page.locator('cl-island[c="transition-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  await page.addStyleTag({ content: '.list-move { transition-duration: 3s !important }' }) // slow: no timing is tight
  const reverse = demo.getByRole('button', { name: 'Reverse' })
  const apple = demo.locator('li[data-fruit="Apple"]')
  await reverse.click()
  await expect(apple).toHaveClass(/list-move/)
  await reverse.click() // Apple back to the top, from wherever it got to
  // past the first move's end (its transition is cancelled by the second), the second is still running
  await page.waitForTimeout(500)
  await expect(apple).toHaveClass(/list-move/)
  expect(await apple.evaluate((e) => e.getAnimations().length)).toBe(1)
  expect(await apple.evaluate((e) => getComputedStyle(e).transform)).not.toBe('none')
})

test('#912 P6: with data-cl-still on the list, rows come and go at once; a row still entering when it goes has its enter cancelled', async ({ page }) => {
  await page.goto('/guide/animations')
  const demo = page.locator('cl-island[c="transition-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  // a row entering, slowed so it's still entering when it goes
  await page.addStyleTag({ content: '.list-enter-active { transition-duration: 5s !important }' })
  await demo.getByRole('button', { name: 'Add a fruit' }).click()
  const date = demo.locator('li[data-fruit="Date"]')
  await expect(date).toHaveClass(/list-enter-active/)
  await demo.getByRole('checkbox', { name: /Swap at once/ }).check()
  await expect(demo.locator('ul.transition-list')).toHaveAttribute('data-cl-still', '')
  for (let i = 0; i < 4; i++) await demo.getByRole('button', { name: 'Remove the first' }).click()
  await expect(date).toHaveCount(0) // gone at once, not after its 5 s enter
  await expect(demo.locator('.transition-list li')).toHaveCount(0)
  await demo.getByRole('button', { name: 'Add a fruit' }).click()
  await expect(demo.locator('li[data-fruit="Date"]')).toHaveClass('') // no enter classes
  await demo.getByRole('checkbox', { name: /Swap at once/ }).uncheck()
  await demo.getByRole('button', { name: 'Add a fruit' }).click()
  await expect(demo.locator('li[data-fruit="Elderberry"]')).toHaveClass(/list-enter-active/)
})

test('#912 review: in a scaled list, a leaving row keeps the box it had (pinned at its own width, not the scaled one)', async ({ page }) => {
  await page.goto('/guide/animations')
  const demo = page.locator('cl-island[c="transition-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  await page.addStyleTag({ content: '.transition-list { transform: scale(2); transform-origin: 0 0 } li.list-leave-active { transition-delay: 5s }' })
  const apple = demo.locator('li[data-fruit="Apple"]')
  // Its box within the list, as drawn (scaled): the page may scroll to click.
  const box = async () => (await apple.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const list = el.parentElement!.getBoundingClientRect()
    return [r.left - list.left, r.top - list.top, r.width]
  }))
  const before = await box()
  await demo.getByRole('button', { name: 'Remove the first' }).click()
  await expect(apple).toHaveClass(/list-leave-active/)
  await expect(apple).toHaveCSS('position', 'absolute')
  const during = await box()
  for (const i of [0, 1, 2]) expect(Math.abs(during[i]! - before[i]!), `left, top, width: ${before} → ${during}`).toBeLessThan(1)
})

test('animations guide: the flip clock shows the time and flips only the digits that change', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 26, 10, 59, 58) })
  await page.goto('/guide/animations')
  const clock = page.getByRole('timer')
  await expect(page.locator('cl-island[c="flip-clock"]')).toHaveAttribute('data-cl-ready', '')
  await expect(clock).toHaveAttribute('aria-label', 'The time is 10:59:58')
  // What turns when the time moves on: watched as it starts (transitions end on their own).
  await page.evaluate(() => {
    const w = window as unknown as { __flipped: string[] }
    w.__flipped = []
    const seen = new WeakSet<Node>() // a new row is inserted, then moved into place: count each once
    new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if (n instanceof HTMLElement && n.matches('.digit') && !seen.has(n)) {
        seen.add(n)
        if (n.querySelector('.fold')!.getAnimations().length) w.__flipped.push(n.querySelector('.top')!.textContent!)
      }
    }).observe(document.querySelector('.flip-clock')!, { childList: true, subtree: true })
  })
  await page.clock.runFor(2000)
  await expect(clock).toHaveAttribute('aria-label', 'The time is 11:00:00')
  // 10:59:58 → 10:59:59 → 11:00:00: the last digit twice, then 1·0 → 1·1 (hour's second digit), 5 → 0, 9 → 0, 5 → 0.
  expect((await page.evaluate(() => (window as unknown as { __flipped: string[] }).__flipped)).sort()).toEqual(['0', '0', '0', '0', '1', '9'].sort())
})

test('animations guide: the flip clock takes the theme\'s colours, light and dark', async ({ page }) => {
  await page.goto('/guide/animations')
  const colours = () => page.locator('.flip-clock .digit .top').first().evaluate((el) => {
    const s = getComputedStyle(el), root = getComputedStyle(document.documentElement)
    return { card: s.backgroundColor, text: s.color, bg: root.getPropertyValue('--bg').trim(), scheme: document.documentElement.dataset.theme ?? '' }
  })
  await page.emulateMedia({ colorScheme: 'light' })
  const light = await colours()
  await page.emulateMedia({ colorScheme: 'dark' })
  const dark = await colours()
  expect(light.card).not.toBe(dark.card)
  expect(light.text).not.toBe(dark.text)
})

test('editor: the composer is a textarea until used; its code loads on first focus, and nothing typed is lost', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.goto('/guide/editor-composer')
  const demo = page.locator('.composer-demo')
  await expect(demo.locator('textarea')).toHaveCount(1)
  const composerCode = () => requests.filter((u) => /\/editor\/src\/components\/field-[\w-]+\.js$/.test(u)) // the editor's field (ui-primitives has a field chunk too)
  expect(composerCode()).toEqual([])
  await demo.getByRole('textbox', { name: 'Message' }).click()
  await page.keyboard.type('Hi all')
  const editable = demo.locator('[contenteditable=true]')
  await expect(editable).toHaveText('Hi all')
  expect(composerCode()).toHaveLength(1)
  await expect(demo.locator('textarea')).toHaveCount(0)
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('@ma')
  await page.getByRole('option', { name: 'Mara Okafor' }).waitFor()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(demo.locator('.messages li')).toHaveText(/^Hi all\s*@Mara Okafor\s*$/)
  await expect(demo.locator('.messages li [data-mention="mara"]')).toHaveText('@Mara Okafor') // as typed: the mention, not just its text
  await expect(editable).toHaveText('')
})

test('user: in the guide, long words and code lines wrap inside the composer; nothing overflows the page', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/guide/editor-composer')
    const demo = page.locator('.composer-demo')
    await demo.getByRole('textbox', { name: 'Message' }).click()
    const editable = demo.locator('[contenteditable=true]')
    await expect(editable).toBeFocused()
    await page.keyboard.type('x'.repeat(160))
    await page.keyboard.press('Shift+Enter')
    await demo.getByRole('button', { name: 'Code block' }).click()
    await page.keyboard.type('const longLine = "' + 'y'.repeat(160) + '"')
    for (let i = 0; i < 20; i++) await page.keyboard.press('Enter')
    // the editable while it holds the long lines (sending clears it)
    const editing = await demo.locator('[contenteditable=true]').evaluate((box) => box.scrollWidth - box.clientWidth)
    expect(editing).toBe(0)
    // sent too: the long word in the message list (CodeRabbit on #647)
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(demo.locator('.messages li').first()).toContainText('xxxx')
    const sizes = await demo.locator('form.composer').evaluate((el, width) => {
      const box = el.querySelector('[contenteditable]')!
      const rect = el.getBoundingClientRect(), demoRect = el.closest('.composer-demo')!.getBoundingClientRect()
      return { width, editable: box.scrollWidth - box.clientWidth, composer: el.scrollWidth - el.clientWidth, right: Math.max(0, Math.round(Math.max(rect.right, el.closest('.composer-demo')!.querySelector('.messages')!.getBoundingClientRect().right) - demoRect.right)), page: document.documentElement.scrollWidth - innerWidth }
    }, width)
    expect(sizes).toEqual({ width, editable: 0, composer: 0, right: 0, page: 0 })
  }
})

test('#914·12: a flowchart loads at most 560 KB of JavaScript for Mermaid (472 KB with Mermaid 13), and none before it shows', async ({ page }) => {
  const bytes: number[] = []
  page.on('response', async (r) => { if (r.url().endsWith('.js')) bytes.push((await r.body().catch(() => Buffer.alloc(0))).length) })
  await page.goto('/docs-sites/versioned-docs')
  await expect(page.locator('.mermaid-diagram')).toHaveCount(1)
  await page.waitForLoadState('networkidle')
  const before = bytes.length
  await page.locator('.mermaid-diagram').scrollIntoViewIfNeeded()
  await expect(page.locator('.mermaid-diagram')).toHaveAttribute('data-state', 'drawn')
  await page.waitForLoadState('networkidle')
  const diagram = bytes.slice(before).reduce((a, n) => a + n, 0)
  expect(diagram).toBeGreaterThan(100_000) // Mermaid did load here, not before
  expect(diagram).toBeLessThan(560_000) // an upgrade that brings back the old weight (2.28 MB with Mermaid 11) fails
})

test('a ```mermaid block is drawn as a diagram when it scrolls into view, every load, after navigation, and again in dark mode', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const box = page.locator('.mermaid-diagram').first()
  const drawn = async () => {
    await box.scrollIntoViewIfNeeded()
    await expect(box).toHaveAttribute('data-state', 'drawn')
    await expect(box.locator('.td-mermaid-svg svg')).toBeVisible()
    await expect(box.locator('pre.mermaid')).toBeHidden()
    // named for assistive tech: mermaid 13 draws role="img" with no name unless the diagram has an accTitle
    await expect(box.locator('.td-mermaid-svg svg')).toHaveAccessibleName(/page\.md, \.tscl, server module, island modules, HTML/)
    await readable()
  }
  // every label is there, visible, and reads against the page: contrast at least 4.5:1 (WCAG AA)
  const readable = async () => {
    for (const label of ['page.md', '.tscl', 'server module', 'island modules', 'HTML', '@clarusjs/content', 'compile']) {
      await expect(box.locator('.td-mermaid-svg').getByText(label, { exact: true }).first()).toBeVisible()
    }
    const worst = await box.evaluate((el) => {
      // any CSS colour as 0–255 sRGB: mermaid 13's SVG text reports its fill as color(srgb 0.9 0.91 0.97), not rgb()
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
      const rgb = (c: string) => {
        ctx.clearRect(0, 0, 1, 1)
        ctx.fillStyle = c
        ctx.fillRect(0, 0, 1, 1)
        return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]
      }
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!)
      }
      // the colour behind a label: the nearest node or edge-label shape's fill, else the page's background
      const behind = (node: Element) => {
        const shape = node.closest('.node, .edgeLabel')?.querySelector('rect, polygon, circle, path, .labelBkg, span')
        const fill = shape && getComputedStyle(shape).getPropertyValue(shape.tagName === 'SPAN' ? 'background-color' : 'fill')
        return fill && !/none|rgba\(0, 0, 0, 0\)|transparent/.test(fill) ? fill : getComputedStyle(document.body).backgroundColor
      }
      let min = Infinity
      for (const node of el.querySelectorAll('.td-mermaid-svg .nodeLabel, .td-mermaid-svg .edgeLabel span, .td-mermaid-svg text')) {
        if (!node.textContent?.trim()) continue
        const text = lum(rgb(getComputedStyle(node).getPropertyValue(node.tagName === 'text' ? 'fill' : 'color')))
        const back = lum(rgb(behind(node)))
        min = Math.min(min, (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05))
      }
      return min
    })
    expect(worst).toBeGreaterThanOrEqual(4.5)
  }
  // reached by navigation (a fragment swap), then reloaded: drawn each time
  await page.goto('/docs-sites/overview')
  await page.locator('.td-sidebar a[href="/docs-sites/diagrams"]').click()
  await expect(page).toHaveURL(/\/docs-sites\/diagrams$/)
  await drawn()
  for (let i = 0; i < 2; i++) {
    await page.reload()
    await drawn()
  }
  // the theme changes: drawn again, in the other theme
  const light = await box.locator('.td-mermaid-svg').innerHTML()
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  await expect.poll(() => box.locator('.td-mermaid-svg').innerHTML()).not.toBe(light)
  await readable()
  expect(errors).toEqual([])
})

test('without JavaScript a ```mermaid diagram shows its source', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/docs-sites/diagrams')
  await expect(page.locator('.mermaid-diagram pre.mermaid').first()).toContainText('flowchart LR')
  await context.close()
})

test('on a phone a wide diagram keeps its text readable: full size, scrolled sideways (keyboard too), not shrunk', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/docs-sites/diagrams')
  const box = page.locator('.mermaid-diagram').first()
  await box.scrollIntoViewIfNeeded()
  await expect(box).toHaveAttribute('data-state', 'drawn')
  const label = box.locator('.td-mermaid-svg').getByText('server module', { exact: true }).first()
  expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(14)
  const region = box.locator('.td-mermaid-svg')
  expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  await expect(region).toHaveAttribute('tabindex', '0')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true) // the page itself doesn't scroll sideways
})

test('synced code tabs: picking a language switches every group of that name, keeps the tab in place, and is remembered', async ({ page }) => {
  await page.goto('/docs-sites/code-blocks')
  const groups = page.locator('.heading-wrap:has(> #synced-tabs) ~ .code-group[data-sync="sdk"]')
  await expect(groups).toHaveCount(2)
  const shown = (n: number) => groups.nth(n).locator('input:checked + label')
  await expect(shown(0)).toHaveText('TypeScript')
  // a named group's code-tabs attaches at once (unnamed groups' attach when in view, #1849)
  await expect(groups.first().locator('> cl-island')).toHaveAttribute('data-cl-ready', '')
  // the second group: its tab stays where it was on screen while the first changes too
  const python = groups.nth(1).getByText('Python', { exact: true })
  await python.scrollIntoViewIfNeeded()
  const before = (await python.boundingBox())!.y
  await python.click()
  await expect(shown(0)).toHaveText('Python')
  await expect(shown(1)).toHaveText('Python')
  await expect(groups.nth(0).locator('.code-block:visible')).toContainText('client = Acme(key=os.environ["ACME_KEY"])')
  expect(Math.abs((await python.boundingBox())!.y - before)).toBeLessThan(2)
  // the keyboard: arrows move between tabs, and the other group follows
  await groups.nth(0).locator('input:checked').focus()
  await page.keyboard.press('ArrowRight')
  await expect(shown(1)).toHaveText('Go')
  // remembered on the next visit
  await page.reload()
  await expect(page.locator('cl-island[c*="code-tabs"]:not([a])').first()).toHaveAttribute('data-cl-ready', '')
  await expect(shown(0)).toHaveText('Go')
  await expect(shown(1)).toHaveText('Go')
  // Ruby is only in the second group: the first keeps its tab
  await groups.nth(1).getByText('Ruby', { exact: true }).click()
  await expect(shown(1)).toHaveText('Ruby')
  await expect(shown(0)).toHaveText('Go')
  // an unnamed group isn't touched
  await expect(page.locator('.code-group:not([data-sync]) input:checked + label').first()).toHaveText('pnpm')
})

test('review (#660): a tab picked before the tabs island loads is kept (and remembered), not replaced by the stored one', async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('clarusjs-tabs', JSON.stringify({ sdk: 'Go' })); sessionStorage.setItem('seeded', '1') } })
  let release!: () => void
  const held = new Promise<void>((r) => { release = r })
  await page.route(/code-tabs/, async (route) => { await held; await route.continue() })
  await page.goto('/docs-sites/code-blocks')
  const groups = page.locator('.heading-wrap:has(> #synced-tabs) ~ .code-group[data-sync="sdk"]')
  await groups.nth(0).getByText('Python', { exact: true }).click() // works without JavaScript: the island isn't there yet
  release()
  await expect(page.locator('cl-island[c*="code-tabs"]:not([a])').first()).toHaveAttribute('data-cl-ready', '')
  await expect(groups.nth(0).locator('input:checked + label')).toHaveText('Python')
  await expect(groups.nth(1).locator('input:checked + label')).toHaveText('Python')
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('clarusjs-tabs') ?? '{}').sdk)).toBe('Python')
})

test('<script lang="ts">: the star rating island is written in TypeScript and ships as JavaScript', async ({ page }) => {
  await page.goto('/guide/events')
  const island = page.locator('cl-island[c="star-rating"]').first()
  await expect(island).toHaveAttribute('data-cl-ready', '')
  const js = await (await page.request.get(new URL((await island.getAttribute('src'))!, page.url()).href)).text()
  expect(js).not.toMatch(/n: number|: string|lang="ts"/)
  await island.locator('button').nth(2).hover()
  await expect(island.locator('button.on')).toHaveCount(3) // hovered = 3, from the stripped script
  await expect(island.locator('button').first()).toHaveAttribute('aria-label', '1 star') // label(), typed
})

test('component API recipes (#694): each recipe works live, below the code it is', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const res = await page.goto('/guide/component-api-recipes')
  const html = (await res!.text()).replace(/<pre[\s\S]*?<\/pre>/g, '') // the page, without the source it shows
  // the code shown is the component's own source
  await expect(page.locator('.code-block').filter({ hasText: 'const props = defProps<Props>(() => ({ tone: \'neutral\' }))' })).toHaveCount(1)
  // documented props: static badges (a script that only declares ships nothing)
  const badges = page.locator('.api-badge')
  await expect(badges).toHaveCount(4)
  await expect(badges.nth(1)).toContainText('Inbox')
  await expect(badges.nth(1).locator('b')).toHaveText('3')
  await expect(badges.nth(2)).toHaveAttribute('data-tone', 'success')
  expect(html).not.toMatch(/<cl-island c="[^"]*api-badge/)
  // the form field: the parent's value follows, and the events say valid or not
  const field = page.locator('.api-field input')
  await expect(page.locator('cl-island[c*="api-email-demo"]')).toHaveAttribute('data-cl-ready', '')
  await field.fill('ada')
  await expect(page.locator('.api-bound')).toHaveText('ada')
  await field.blur()
  await expect(page.locator('.api-field [role="alert"]')).toContainText('needs an @')
  await expect(page.locator('.api-status')).toHaveText('Invalid: That address needs an @ and a domain.')
  await field.fill('ada@example.com')
  await field.blur()
  await expect(page.locator('.api-status')).toHaveText('Valid: ada@example.com')
  // context: the readers get the theme and the name; the token never reaches the page
  await expect(page.locator('.api-section .api-note strong')).toHaveText('dark')
  await expect(page.locator('.api-section .api-greeting strong')).toHaveText('Ada')
  expect(html).not.toContain('never-in-the-page')
  expect(html).not.toMatch(/<cl-island c="[^"]*api-section/) // provided on the server: the section ships nothing
  expect(html).not.toMatch(/<cl-island c="[^"]*api-(themed-note|greeting)/)
  // TypeScript island: add, toggle, filter
  await expect(page.locator('cl-island[c*="api-todo"]')).toHaveAttribute('data-cl-ready', '')
  const input = page.getByRole('textbox', { name: 'New to-do' })
  for (const text of ['Write docs', 'Ship']) { await input.fill(text); await page.getByRole('button', { name: 'Add' }).click() }
  await page.locator('.api-list label', { hasText: 'Ship' }).locator('input').check()
  await page.locator('.api-filters button', { hasText: 'done' }).click()
  await expect(page.locator('.api-list li')).toHaveText(['Ship'])
  // plain JavaScript: inputs and JSDoc
  await expect(page.locator('.api-counter output')).toHaveText('10')
  await expect(page.locator('.api-counter')).toContainText('in three clicks: 25')
  await page.locator('.api-counter button').click()
  await expect(page.locator('.api-counter output')).toHaveText('15')
  // the accordion: the server opens the item its parent names, the items read it from context, nothing ships
  const items = page.locator('.api-accordion-item')
  await expect(items).toHaveCount(3)
  await expect(items.nth(1)).toHaveAttribute('open', '')
  await expect(items.nth(0)).not.toHaveAttribute('open')
  expect(html).not.toMatch(/<cl-island c="[^"]*api-accordion/)
  await items.nth(0).locator('summary').click() // the browser's own toggle
  await expect(items.nth(0)).toHaveAttribute('open', '')
  // converting from directives: the after is the converted component's own source
  await expect(page.locator('.code-block').filter({ hasText: "let value = defModel<string>(() => '')" }).filter({ hasText: 'text-field.tscl' })).toHaveCount(1)
  expect(errors).toEqual([])
})

test('component API recipes (#694): updating context: the reader asks with an event, the provider sets it, the note follows', async ({ page }) => {
  await page.goto('/guide/component-api-recipes#updating-context-the-provider-owns-it')
  const sw = page.locator('.api-switch')
  await expect(page.locator('cl-island[c*="api-theme-switch"]')).toHaveAttribute('data-cl-ready', '')
  await expect(sw.locator('.api-note strong')).toHaveText('light')
  await sw.getByRole('button', { name: 'Dark' }).click()
  await expect(sw).toHaveAttribute('data-theme', 'dark')
  await expect(sw.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true')
  await expect(sw.locator('.api-note strong')).toHaveText('dark')
})

test('deploying under a path (#695): the island fetches through withBase(); at the root the URL has no base', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/guide/deploy-under-a-path')
  await expect(page.locator('.code-block').filter({ hasText: "withBase('/recipes/changelog.json')" })).toHaveCount(1)
  await expect(page.locator('cl-island[c*="base-fetch"]')).toHaveAttribute('data-cl-ready', '')
  await page.getByRole('button', { name: 'Load the changelog' }).click()
  await expect(page.locator('.base-fetch-url')).toHaveText('/recipes/changelog.json')
  await expect(page.locator('.base-fetch li')).toHaveCount(3)
  expect(errors).toEqual([])
})

test('tabs and diagram variants (#696): package-manager groups switch together and are remembered; OS tabs; sequence and state diagrams draw', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/docs-sites/code-blocks')
  const pm = page.locator('.code-group[data-sync="pm"]')
  await expect(pm).toHaveCount(2)
  await expect(page.locator('cl-island[c*="code-tabs"]:not([a])').first()).toHaveAttribute('data-cl-ready', '')
  await pm.nth(0).locator('label', { hasText: /^npm$/ }).click()
  await expect(pm.nth(1).locator('input:checked + label')).toHaveText('npm')
  await expect(pm.nth(1).locator('.code-block:visible')).toContainText('npm install --save-dev @acme/cli')
  await page.reload()
  await expect(page.locator('cl-island[c*="code-tabs"]:not([a])').first()).toHaveAttribute('data-cl-ready', '')
  await expect(pm.nth(0).locator('input:checked + label')).toHaveText('npm')
  // the source shown for the recipe is text, not a group
  await expect(page.locator('.code-block').filter({ hasText: '::: code-group pm' })).toHaveCount(1)
  const os = page.locator('.code-group[data-sync="os"]')
  await os.locator('label', { hasText: /^Windows$/ }).click()
  await expect(os.locator('.code-block:visible')).toContainText('$env:ACME_KEY')
  // the sequence and state diagrams are drawn
  await page.goto('/docs-sites/diagrams')
  for (const label of ['GET /account', 'rejected']) {
    const box = page.locator('.mermaid-diagram').filter({ hasText: label }).first()
    await box.scrollIntoViewIfNeeded()
    await expect(box).toHaveAttribute('data-state', 'drawn')
    await expect(box.locator('.td-mermaid-svg svg')).toBeVisible()
  }
  expect(errors).toEqual([])
})

test('lesson layouts (#697): the guide pictures both; a lesson is split from 1024px (code beside the text) and stacked on a phone', async ({ page }) => {
  await page.goto('/docs-sites/lessons#split-or-stacked')
  await expect(page.locator('.lesson-layouts figure')).toHaveCount(4) // split, split-reverse, stacked, stacked-reverse (#658)
  await expect(page.locator('.lesson-layouts figcaption').first()).toContainText("'split'")
  expect(await page.locator('cl-island[c*="lesson-layouts"]').count()).toBe(0) // a picture: static
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/learn/first-page')
  await expect(page.locator('main .step.split').first()).toBeAttached()
  // the lesson shows one step at a time: open the first step with code
  const id = await page.locator('main .step.split').first().evaluate((el) => el.id || el.querySelector('[id]')!.id)
  await page.goto('/learn/first-page#' + id)
  const step = page.locator('main .step.split:visible').first()
  await expect(step).toBeVisible()
  const text = (await step.locator('.td-step-text').boundingBox())!
  const side = (await step.locator('.td-step-side').boundingBox())!
  expect(side.x).toBeGreaterThan(text.x + text.width - 1) // beside it
  await page.setViewportSize({ width: 390, height: 800 })
  const narrowText = (await step.locator('.td-step-text').boundingBox())!
  const narrowSide = (await step.locator('.td-step-side').boundingBox())!
  expect(narrowSide.y).toBeGreaterThanOrEqual(narrowText.y + narrowText.height - 1) // under it
})

test('#658: a lesson picks its layout in frontmatter (split-reverse, stacked-reverse), over the site\'s split', async ({ page }) => {
  const box = async (sel: string) => (await page.locator(`main .step.split:visible ${sel}`).first().boundingBox())!
  /** Opens a lesson at its first step with code, by the step heading's #id. */
  const open = async (path: string) => {
    await page.goto(path)
    await expect(page.locator('main .step.split').first()).toBeAttached()
    const id = await page.locator('main .step.split h2').first().getAttribute('id')
    await page.goto(`${path}#${id}`)
    await expect(page.locator('main .step.split:visible')).toBeVisible()
    return id!
  }
  // templates: split-reverse. Wide: the code is on the left, level with the text; phone: text, then code.
  await page.setViewportSize({ width: 1280, height: 900 })
  await open('/learn/templates')
  await expect(page.locator('main .step.split:visible')).toHaveClass(/\breverse\b/)
  let text = await box('.td-step-text'), side = await box('.td-step-side')
  expect(side.x + side.width).toBeLessThanOrEqual(text.x + 1)
  expect(Math.abs(side.y - text.y)).toBeLessThan(40)
  await page.setViewportSize({ width: 390, height: 800 })
  text = await box('.td-step-text'); side = await box('.td-step-side')
  expect(side.y).toBeGreaterThanOrEqual(text.y + text.height - 1)
  // pages-and-data: stacked-reverse. At every width: heading, then code, then text; the #heading still takes focus.
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const id = await open('/learn/pages-and-data')
    await expect(page.locator(`#${id}`)).toBeFocused()
    const h2 = await box('> .heading-wrap')
    side = await box('.td-step-side'); text = await box('.td-step-text')
    expect(side.y, `${width}px`).toBeGreaterThanOrEqual(h2.y + h2.height - 1)
    expect(text.y, `${width}px`).toBeGreaterThanOrEqual(side.y + side.height - 1)
  }
  // A ::: code-group is code too: it moves whole (radios, labels, blocks) to the side column, under the heading (#706).
  await page.goto('/learn/pages-and-data#run')
  const run = page.locator('main .step:visible')
  await expect(run.locator('.td-step-side > .code-group')).toHaveCount(1)
  await expect(run.locator('.td-step-text .code-group')).toHaveCount(0)
  await run.locator('.td-step-side .code-group label', { hasText: /^npm$/ }).click()
  await expect(run.locator('.td-step-side .code-group .code-block:visible')).toContainText('npx vite build')
  // first-page: no lessonLayout, the site's split: code on the right.
  await page.setViewportSize({ width: 1280, height: 900 })
  await open('/learn/first-page')
  text = await box('.td-step-text'); side = await box('.td-step-side')
  expect(side.x).toBeGreaterThan(text.x + text.width - 1)
})

test('code groups: :scroll keeps many tabs on one row that scrolls, the code stays in place, and arrow keys bring a tab into view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/docs-sites/code-blocks#many-tabs-one-row')
  const group = page.locator('.code-group.scroll').first()
  const labels = group.locator('> label')
  await expect(labels).toHaveCount(8)
  const tops = await labels.evaluateAll((ls) => ls.map((l) => Math.round(l.getBoundingClientRect().top)))
  expect(new Set(tops).size).toBe(1) // one row
  expect(await group.evaluate((g) => g.scrollWidth > g.clientWidth)).toBe(true)
  const at = async () => (await group.locator('> .code-block:visible').boundingBox())!.x
  const start = await at()
  // Keyboard: focus the first tab, then arrow to the last: it scrolls into view, and the code doesn't move
  await group.locator('> input').first().focus()
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight')
  await expect(group.locator('> input').last()).toBeChecked()
  const box = (await group.boundingBox())!
  const last = (await labels.last().boundingBox())!
  expect(last.x).toBeGreaterThanOrEqual(box.x - 1)
  expect(last.x + last.width).toBeLessThanOrEqual(box.x + box.width + 1)
  expect(await group.evaluate((g) => g.scrollLeft)).toBeGreaterThan(0)
  expect(Math.abs((await at()) - start)).toBeLessThan(2)
  await expect(group.locator('> .code-block:visible')).toContainText('server.zig')
})

test('#1849: a :scroll group takes the mouse wheel over its tabs, until its row ends, and brings a picked tab to the middle', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/docs-sites/code-blocks#many-tabs-one-row')
  const group = page.locator('.code-group.scroll').first()
  await expect(group.locator('> cl-island')).toHaveAttribute('data-cl-ready', '') // the code-tabs island, attached once in view
  const labels = group.locator('> label')
  const row = (await labels.first().boundingBox())!
  const scrolled = () => group.evaluate((g) => g.scrollLeft)
  const pageY = () => page.evaluate(() => scrollY)
  // the wheel over the tabs scrolls them, not the page
  await page.mouse.move(row.x + 20, row.y + row.height / 2)
  const y = await pageY()
  await page.mouse.wheel(0, 120)
  await expect.poll(scrolled).toBeGreaterThan(0)
  expect(await pageY()).toBe(y)
  // at the row's end, the page scrolls on
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 200)
  await expect.poll(() => group.evaluate((g) => g.scrollWidth - g.clientWidth - g.scrollLeft)).toBeLessThan(1)
  await page.mouse.wheel(0, 200)
  await expect.poll(pageY).toBeGreaterThan(y)
  // a picked tab comes to the middle of the row (here the third, half hidden at the start)
  await group.evaluate((g) => { g.scrollLeft = 0 })
  await page.evaluate(() => scrollTo(0, 0))
  await group.scrollIntoViewIfNeeded()
  await labels.nth(2).click()
  await expect.poll(async () => {
    const [g, l] = [(await group.boundingBox())!, (await labels.nth(2).boundingBox())!]
    return Math.abs(l.x + l.width / 2 - (g.x + g.width / 2))
  }).toBeLessThan(2)
})

test('code groups: :scroll shows an arrow at each end with tabs past it, which scrolls the row without picking a tab', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/docs-sites/code-blocks#many-tabs-one-row')
  const group = page.locator('.code-group.scroll').first()
  await group.scrollIntoViewIfNeeded()
  const picked = () => group.locator('> input:checked').getAttribute('id')
  const first = await picked()
  const box = (await group.boundingBox())!
  const row = (await group.locator('> label').first().boundingBox())!
  const y = row.y + row.height / 2
  const scrolled = () => group.evaluate((g) => g.scrollLeft)
  // at the start: no arrow back (the first tab is under the pointer), an arrow on, over the row's end
  await page.mouse.click(box.x + box.width - 6, y)
  await expect.poll(scrolled).toBeGreaterThan(0)
  expect(await picked()).toBe(first)
  // on to the end: the arrow on goes, the arrow back is there
  for (let i = 0; i < 10 && (await group.evaluate((g) => g.scrollLeft < g.scrollWidth - g.clientWidth - 1)); i++) {
    await page.mouse.click(box.x + box.width - 6, y)
    await page.waitForTimeout(400)
  }
  const end = await scrolled()
  await page.mouse.click(box.x + 6, y)
  await expect.poll(scrolled).toBeLessThan(end)
  expect(await picked()).toBe(first)
})

test('Docs sites: sections that moved to pages of their own forward their old #anchors', async ({ page }) => {
  // An old link to a section that moved to a page of its own (the 301 keeps the #anchor) goes on to that page
  await page.goto('/docs-sites/markdown-pages#head-tags')
  await expect(page).toHaveURL(/\/docs-sites\/head-and-seo$/)
  await page.goto('/docs-sites/docs-theme#search')
  await expect(page).toHaveURL(/\/docs-sites\/search$/)
  // A section still on the page stays
  await page.goto('/docs-sites/markdown-pages#a-page')
  await expect(page.locator('#a-page')).toBeVisible()
  await expect(page).toHaveURL(/\/docs-sites\/markdown-pages#a-page$/)
  // The section is in the header's menu, with its five groups in the sidebar
  await page.goto('/docs-sites/overview')
  const groups = await page.getByRole('navigation', { name: 'Pages' }).locator(':scope > details[data-group]').evaluateAll((ds) => ds.map((d) => d.getAttribute('data-group')))
  expect(groups).toEqual(['Getting started', 'Writing', 'Theme', 'Versions', 'Deploying'])
})

test('the header links to the UI site on a wide screen (theme config links), after the sections', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/guide/lists')
  const nav = page.getByRole('navigation', { name: 'Main' })
  const ui = nav.getByRole('link', { name: /^UI/ })
  await expect(ui).toBeVisible()
  await expect(ui).toHaveAttribute('href', 'https://ui.clarusjs.com')
  // After the section links
  const labels = await nav.getByRole('link').allTextContents()
  expect(labels.at(-1)).toMatch(/^UI/)
})

test('navigation guide: a search from the query demo keeps focus in the search field and announces nothing (#802)', async ({ page }) => {
  await page.goto('/guide/navigation')
  await expect(page.locator('cl-island[c="query-demo"]')).toHaveAttribute('data-cl-ready', '')
  const box = page.locator('.query-demo').getByRole('searchbox', { name: 'Search' })
  await box.fill('s')
  await box.press('Enter')
  await expect(page).toHaveURL(/\?q=s$/)
  await expect(page.locator('.query-demo').getByRole('listitem')).toHaveCount(6)
  await page.waitForTimeout(150) // past the browser's focus reset and the loader's 50 ms announcement
  await expect(page.locator('.query-demo').getByRole('searchbox', { name: 'Search' })).toBeFocused()
  expect(await page.evaluate(() => document.getElementById('cl-live')?.textContent ?? '')).toBe('') // the loader's announcer
  // A page change still moves focus to its heading
  await page.getByRole('link', { name: 'Fetching', exact: true }).first().click()
  await expect(page).toHaveURL(/\/guide\/fetching/)
  await expect(page.locator('main h1')).toBeFocused()
})

test('attributes guide: an iframe shows a page of the site whose path comes from data, each value encoded (#800)', async ({ page }) => {
  await page.goto('/guide/attributes')
  await expect(page.locator('cl-island[c="frame-demo"]')).toHaveAttribute('data-cl-ready', '')
  const frame = page.locator('.frame-demo iframe')
  await expect(frame).toHaveAttribute('src', '/demos/swatch/teal')
  await frame.scrollIntoViewIfNeeded() // loading="lazy": it loads near the viewport
  await expect(page.frameLocator('.frame-demo iframe').getByRole('heading', { name: 'teal' })).toBeVisible()
  await page.locator('.frame-demo').getByLabel('Color').selectOption('amber')
  await expect(frame).toHaveAttribute('src', '/demos/swatch/amber')
  await expect(page.frameLocator('.frame-demo iframe').getByRole('heading', { name: 'amber' })).toBeVisible()
  // A value that tries to leave the path is text inside it: this site's 404, not another site
  await page.locator('.frame-demo').getByLabel('Color').selectOption({ label: '//example.com' })
  await expect(frame).toHaveAttribute('src', '/demos/swatch/%2F%2Fexample.com')
  await expect.poll(() => page.frames().map((f) => f.url())).toContain(new URL('/demos/swatch/%2F%2Fexample.com', page.url()).href)
})

test('navigation guide: a search started elsewhere leaves focus on a control the swap keeps (data-cl-persist) (#802)', async ({ page }) => {
  await page.goto('/guide/navigation')
  await expect(page.locator('cl-island[c="query-demo"]')).toHaveAttribute('data-cl-ready', '')
  const toggle = page.locator('[data-cl-persist="theme"] button').first()
  await toggle.focus()
  await page.evaluate(() => { (window as { __kept?: Element | null }).__kept = document.activeElement })
  await page.locator('.query-demo').getByRole('searchbox', { name: 'Search' }).evaluate((el: HTMLInputElement) => { el.value = 's'; el.form!.requestSubmit() })
  await expect(page).toHaveURL(/\?q=s$/)
  await expect(page.locator('.query-demo').getByRole('listitem')).toHaveCount(6)
  await page.waitForTimeout(150) // past the browser's focus reset
  // The same element, kept through the swap, still has focus
  expect(await page.evaluate(() => document.activeElement === (window as { __kept?: Element | null }).__kept && document.activeElement !== document.body)).toBe(true)
})

test('#905: Back after a fragment navigation lands where the visitor was, not near the top', async ({ page }) => {
  await page.goto('/guide/styles')
  await expect(page.locator('cl-island').first()).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => window.scrollTo(0, 2000))
  await page.waitForFunction(() => Math.abs(scrollY - 2000) < 2)
  // A link the page has, followed as a click would (the fragment navigator intercepts it).
  await page.evaluate(() => (document.querySelector('a[href="/guide/components"]') as HTMLAnchorElement).click())
  await expect(page).toHaveURL(/\/guide\/components$/)
  await expect(page.locator('h1')).toContainText('Components')
  await page.evaluate(() => window.scrollTo(0, 600))
  await page.goBack()
  await expect(page).toHaveURL(/\/guide\/styles$/)
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBeGreaterThan(1900)
})

// The first navigation to a page whose islands haven't loaded yet: the browser's scroll used to wait for them, so the new
// page showed at the old page's position (often its footer) before jumping to the top.
test('a page swapped in is in place from its first frame (top, or its #hash), while its islands still load; Back restores the position', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((r) => (release = r))
  let served = false
  await page.route('**/pronounce-*.js', async (route) => { await held; served = true; await route.continue() })
  for (const [href, hash] of [['/guide/what-is-clarusjs', false], ['/guide/what-is-clarusjs#the-name', true]] as const) {
    await page.goto('/guide/getting-started')
    await expect(page.locator('cl-island').first()).toHaveAttribute('data-cl-ready', '')
    await page.evaluate(() => window.scrollTo({ top: 1200, behavior: 'instant' }))
    await page.waitForFunction(() => Math.abs(scrollY - 1200) < 2)
    // The position in the first frame drawn with the new page in.
    await page.evaluate(() => {
      const w = window as { __first?: number }
      new MutationObserver(() => {
        if (w.__first == null && document.querySelector('h1')?.textContent?.includes('What is')) requestAnimationFrame(() => (w.__first ??= Math.round(scrollY)))
      }).observe(document.documentElement, { childList: true, subtree: true })
    })
    await page.evaluate((href) => { const a = Object.assign(document.createElement('a'), { href }); document.body.append(a); a.click() }, href)
    await page.waitForFunction(() => (window as { __first?: number }).__first != null)
    expect(served).toBe(false) // its island's chunk is still on its way
    const first = await page.evaluate(() => (window as { __first?: number }).__first!)
    if (!hash) expect(first).toBe(0)
    else {
      expect(first).toBeGreaterThan(0)
      // where the heading is once everything has loaded: the same spot, no jump
      release()
      await expect(page.locator('cl-island[c="pronounce"]')).toHaveAttribute('data-cl-ready', '')
      expect(Math.abs(await page.evaluate(() => Math.round(scrollY)) - first)).toBeLessThan(2)
      await expect(page.locator('#the-name')).toBeInViewport() // its target
    }
  }
  await page.goBack()
  await expect(page).toHaveURL(/\/guide\/getting-started$/)
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBeGreaterThan(1190)
})

test('#905: with scroll-behavior: smooth on <html>, navigations (Back included) scroll at once and the page keeps it otherwise', async ({ page }) => {
  await page.goto('/guide/styles')
  await expect(page.locator('cl-island').first()).toHaveAttribute('data-cl-ready', '')
  // The author's smooth scrolling (Tailwind's scroll-smooth), and every position the page scrolls through: a jump has
  // none between where it starts and where it lands, a smooth scroll has many.
  await page.evaluate(() => {
    document.head.append(Object.assign(document.createElement('style'), { textContent: 'html { scroll-behavior: smooth }' }))
    window.scrollTo({ top: 2000, behavior: 'instant' })
  })
  await page.waitForFunction(() => Math.abs(scrollY - 2000) < 2)
  const track = () => page.evaluate(() => {
    const w = window as { __ys?: number[] }
    w.__ys = []
    addEventListener('scroll', () => w.__ys!.push(Math.round(scrollY)))
  })
  const between = (lo: number, hi: number) => page.evaluate(([lo, hi]) => (window as { __ys?: number[] }).__ys!.filter((y) => y > lo + 2 && y < hi - 2), [lo, hi])
  await track()
  await page.evaluate(() => (document.querySelector('a[href="/guide/components"]') as HTMLAnchorElement).click())
  await expect(page.locator('h1')).toContainText('Components')
  await page.waitForFunction(() => scrollY === 0)
  await page.waitForTimeout(300) // a smooth scroll would still be passing through
  expect(await between(0, 2000)).toEqual([])
  await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }))
  await track()
  await page.goBack()
  await page.waitForFunction(() => scrollY > 1900)
  await page.waitForTimeout(300)
  expect(await between(600, 1900)).toEqual([])
  // The author's smooth scrolling is back for everything else.
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('smooth')
})

test('#904: offline, a link stays on the page (no browser error page); back online, it works', async ({ page, context }) => {
  await page.goto('/guide/styles')
  await expect(page.locator('cl-island').first()).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => { (window as { __same?: boolean }).__same = true })
  const failed = page.evaluate(() => new Promise<string>((done) => (globalThis as unknown as { navigation: EventTarget }).navigation.addEventListener('navigateerror', (e) => done(String((e as ErrorEvent).message)), { once: true })))
  await context.setOffline(true)
  await page.evaluate(() => (document.querySelector('a[href="/guide/components"]') as HTMLAnchorElement).click())
  expect(await failed).not.toBe('') // reported (onNavigateError)
  await page.waitForTimeout(300) // a fallback load would have started by now
  await expect(page).toHaveURL(/\/guide\/styles$/)
  await expect(page.locator('h1')).toContainText('Styles')
  expect(await page.evaluate(() => (window as { __same?: boolean }).__same)).toBe(true) // the same document
  await context.setOffline(false)
  await page.evaluate(() => (document.querySelector('a[href="/guide/components"]') as HTMLAnchorElement).click())
  await expect(page.locator('h1')).toContainText('Components')
  expect(await page.evaluate(() => (window as { __same?: boolean }).__same)).toBe(true) // swapped in, not loaded
})

test('#1054: offline, a Back that fails puts the URL back where the page is; back online, Back works', async ({ page, context }) => {
  await page.goto('/guide/components')
  await expect(page.locator('cl-island').first()).toHaveAttribute('data-cl-ready', '')
  await page.evaluate(() => { (window as { __same?: boolean }).__same = true })
  await page.evaluate(() => (document.querySelector('a[href="/guide/styles"]') as HTMLAnchorElement).click())
  await expect(page.locator('h1')).toContainText('Styles')
  await page.route('**/guide/components/**', (route) => route.abort('internetdisconnected')) // its fragment, uncached
  await context.setOffline(true)
  await page.evaluate(() => history.back())
  await page.waitForTimeout(500)
  // The page didn't change, and neither does the URL in the end: they agree.
  await expect(page.locator('h1')).toContainText('Styles')
  await expect(page).toHaveURL(/\/guide\/styles$/)
  expect(await page.evaluate(() => (window as { __same?: boolean }).__same)).toBe(true)
  await page.unroute('**/guide/components/**')
  await context.setOffline(false)
  await page.evaluate(() => history.back())
  await expect(page.locator('h1')).toContainText('Components')
  await expect(page).toHaveURL(/\/guide\/components$/)
})

test('#923: a tab from another build loads the next page normally instead of swapping in its fragment', async ({ page }) => {
  await page.goto('/guide/styles')
  await expect(page.locator('cl-island').first()).toHaveAttribute('data-cl-ready', '')
  // This tab's page now looks like it came from an earlier deploy.
  await page.evaluate(() => {
    document.querySelector('meta[name="cl-build"]')!.setAttribute('content', 'earlier')
    ;(window as { __old?: boolean }).__old = true
  })
  await page.evaluate(() => (document.querySelector('a[href="/guide/components"]') as HTMLAnchorElement).click())
  await expect(page).toHaveURL(/\/guide\/components$/)
  await expect(page.locator('h1')).toContainText('Components')
  expect(await page.evaluate(() => (window as { __old?: boolean }).__old)).toBeUndefined() // a new document
  expect(await page.locator('meta[name="cl-build"]').getAttribute('content')).not.toBe('earlier')
})

test('#898: under a strict style-src (no unsafe-inline), style bindings still apply', async ({ page }) => {
  // The island style's hash is the only inline style allowed: style="" attributes from the server are not applied.
  await page.route('**/guide/attributes', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': "style-src 'self' 'sha256-PsVgZyNoKa02lu+CiZOlNNAw6t25tUX615OjUd7aCZg='" } })
  })
  await page.goto('/guide/attributes')
  const button = page.locator('.attr-demo-button')
  await expect(page.locator('cl-island[c="attr-demo"]')).toHaveAttribute('data-cl-ready', '')
  await expect.poll(() => button.evaluate((el) => getComputedStyle(el).getPropertyValue('--hue').trim())).toBe('180')
  await page.locator('.attr-demo input[type="range"]').fill('90')
  await expect.poll(() => button.evaluate((el) => getComputedStyle(el).getPropertyValue('--hue').trim())).toBe('90')
})

test('#898: the site\'s Content-Security-Policy (report only) is sent, and pages with islands, code and navigation break none of it', async ({ page }) => {
  const violations: string[] = []
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) violations.push(m.text()) })
  const response = await page.goto('/guide/attributes')
  expect(response!.headers()['content-security-policy-report-only']).toContain("script-src 'self'")
  await expect(page.locator('cl-island[c="attr-demo"]')).toHaveAttribute('data-cl-ready', '')
  await page.locator('.attr-demo-button').click()
  await page.evaluate(() => (document.querySelector('a[href="/guide/components"]') as HTMLAnchorElement).click())
  await expect(page.locator('h1')).toContainText('Components')
  await page.goto('/')
  await page.goto('/tour/1') // a client route's shell
  await expect(page.locator('h1')).toBeVisible()
  expect(violations).toEqual([])
})

test('context in rows and branches (#864): items an island adds inside a menu island read the menu\'s context', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/guide/context')
  const demo = page.locator('cl-island[c="context-list-demo"]')
  await expect(demo).toHaveAttribute('data-cl-ready', '')
  const items = demo.locator('.context-list-item')
  await expect(items).toHaveText(['File: Open'])
  await demo.locator('.context-list-add').click()
  await demo.locator('.context-list-more').click()
  await expect(items).toHaveText(['File: Open', 'File: Item 2', 'File: Settings'])
  expect(errors).toEqual([])
})

test('cancellation (#868): a visitor who leaves during a page\'s guard stops its load() on the server', async ({ page }) => {
  await page.goto('/reference/server')
  // Run ids of this attempt's own: a retry (or --repeat-each) on the same server starts from no steps.
  const id = (name: string) => `${name}-${test.info().retry}-${test.info().repeatEachIndex}-${Date.now()}`
  const [stay, again, leave] = [id('stay'), id('again'), id('leave')]
  const steps = async (run: string) => (await (await page.request.get(`/api/demo-report-run?run=${run}`)).json()) as string[]
  // Stays: the guard, then load().
  expect((await page.request.get(`/demos/slow-report?run=${stay}`)).ok()).toBe(true)
  expect(await steps(stay)).toEqual(['guard', 'load'])
  // A long run id is cut the same way when recorded, linked and looked up; a run reused keeps only its last steps.
  const long = id('long').padEnd(50, 'x') // past the 40-character cut
  await page.goto(`/demos/slow-report?run=${long}`)
  await page.getByRole('link', { name: '/api/demo-report-run' }).click()
  await expect(page.locator('body')).toContainText('["guard","load"]')
  for (let i = 0; i < 6; i++) await page.request.get(`/demos/slow-report?run=${again}`)
  expect((await steps(again)).length).toBe(10)
  await page.goto('/reference/server')
  // Leaves while the guard runs (opens the page, then stops loading it once the guard has started, within its second):
  // the browser drops the connection, and the server never starts load().
  await page.evaluate((run) => { location.href = `/demos/slow-report?run=${run}` }, leave)
  await expect.poll(() => steps(leave), { timeout: 5000, intervals: [50] }).toEqual(['guard'])
  await page.evaluate(() => window.stop())
  await page.waitForTimeout(1500) // past the guard's second: load() would have run by now
  expect(await steps(leave)).toEqual(['guard'])
})

test('the Zen of Clarus (/guide/zen): 14 principles, each link resolves, in the sidebar', async ({ page }) => {
  await page.goto('/guide/zen')
  const items = page.locator('ol.zen > li')
  await expect(items).toHaveCount(14)
  await expect(items.first().locator('strong')).toHaveText('Clear beats clever.')
  for (const href of await page.locator('ol.zen a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!))) {
    expect((await page.request.get(href)).ok(), href).toBe(true)
  }
  await expect(page.locator('#td_sidebar a[href="/guide/zen"]').first()).toBeAttached()
})

test('#1375: the home hero\'s glowing rockets drift with the scroll, at different speeds, and stay still for reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto('/')
  const rockets = page.locator('.hero .rockets')
  await expect(rockets).toHaveAttribute('aria-hidden', 'true')
  const svgs = rockets.locator('svg')
  expect(await svgs.count()).toBeGreaterThanOrEqual(3)
  expect(await rockets.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none')
  const y = () => svgs.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top + scrollY))
  const before = await y()
  await page.evaluate(() => scrollTo(0, 400))
  await page.waitForTimeout(100)
  const moved = (await y()).map((v, i) => Math.round(before[i] - v))
  expect(moved.every((d) => d > 0), `rose: ${moved}`).toBe(true) // each rises as the page scrolls
  expect(new Set(moved).size, `speeds: ${moved}`).toBe(moved.length) // each at its own speed
  // Decoration never makes the page scroll sideways, on a desktop or a phone
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.evaluate(() => scrollTo(0, 0))
  const still = await y()
  await page.evaluate(() => scrollTo(0, 400))
  await page.waitForTimeout(100)
  expect((await y()).map((v, i) => Math.round(v - still[i]))).toEqual(still.map(() => 0))
})

test('#1376: the home mixes layouts: a number strip, a bento sized by importance, alternating rows, then two cards', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto('/')
  // A borderless number strip right after the hero: real figures, no card frames
  const strip = page.getByRole('region', { name: 'clarusjs in numbers' })
  await expect(strip).toBeVisible()
  expect(await page.evaluate(() => document.querySelector('.hero')!.nextElementSibling!.matches('.proof'))).toBe(true)
  const figures = strip.locator('dd')
  expect(await figures.count()).toBeGreaterThanOrEqual(3)
  await expect(figures.first()).toHaveText('7.4 KB')
  for (const item of await strip.locator('dl > div').all()) {
    expect(await item.evaluate((el) => getComputedStyle(el).borderTopWidth + getComputedStyle(el).borderBottomWidth)).toBe('0px0px')
    expect(await item.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  }
  // The bento: tile size carries importance, the live list is the largest by area
  const area = (el: Element) => { const r = el.getBoundingClientRect(); return Math.round(r.width * r.height) }
  const areas = await page.locator('.bento .bento-card').evaluateAll((els, f) => els.map((el) => ({ live: !!el.querySelector('cl-island[c="todo"]'), a: new Function('el', `return (${f})(el)`)(el) as number })), area.toString())
  const live = areas.find((t) => t.live)!.a
  expect(areas.filter((t) => !t.live).every((t) => t.a < live), JSON.stringify(areas)).toBe(true)
  expect(new Set(areas.map((t) => Math.round(t.a / 1000))).size).toBeGreaterThan(1) // not all equal
  // Alternating rows: text beside its visual, sides swapped, no card frame
  const rows = page.locator('.feature-row')
  expect(await rows.count()).toBeGreaterThanOrEqual(2)
  const side = (i: number) => rows.nth(i).evaluate((el) => {
    const text = el.querySelector('.feature-text')!.getBoundingClientRect(), visual = el.querySelector('.feature-visual')!.getBoundingClientRect()
    return { textLeft: text.left < visual.left, sameRow: Math.abs(text.top - visual.top) < text.height }
  })
  const [first, second] = [await side(0), await side(1)]
  expect(first.sameRow && second.sameRow).toBe(true)
  expect(first.textLeft).not.toBe(second.textLeft)
  for (const row of await rows.all()) expect(await row.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('0px')
  // Phones: everything stacks, nothing scrolls sideways
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  const stacked = await rows.first().evaluate((el) => el.querySelector('.feature-text')!.getBoundingClientRect().bottom <= el.querySelector('.feature-visual')!.getBoundingClientRect().top + 1)
  expect(stacked).toBe(true)
})

test('#1377: the home points to clarusjs-inspo, ui.clarusjs.com and every published package', async ({ page }) => {
  await page.goto('/')
  const family = page.getByRole('region', { name: 'The clarusjs family' })
  await expect(family).toBeVisible()
  // The two sites, each with what it's for
  await expect(family.locator('a[href="https://inspo.clarusjs.com"]')).toHaveCount(1)
  await expect(family.locator('a[href="https://ui.clarusjs.com"]')).toHaveCount(1)
  await expect(family).toContainText('inspo.clarusjs.com/mcp')
  // Every published package (not private), by name, each linking to npm
  const { readdirSync, readFileSync, existsSync } = await import('node:fs')
  const root = new URL('../../', import.meta.url).pathname
  const published = readdirSync(root).map((d) => `${root}${d}/package.json`).filter((f) => existsSync(f))
    .map((f) => JSON.parse(readFileSync(f, 'utf8'))).filter((p) => !p.private).map((p) => p.name as string)
  expect(published.length).toBeGreaterThanOrEqual(10)
  for (const name of published) await expect(family.locator(`a[href="https://www.npmjs.com/package/${name}"]`), name).toHaveCount(1)
  // A list, not cards: rows without frames; on a phone nothing scrolls sideways
  expect(await family.locator('.packages li').first().evaluate((el) => getComputedStyle(el).borderLeftWidth + getComputedStyle(el).backgroundColor)).toBe('0pxrgba(0, 0, 0, 0)')
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
})

// #1547: the auth guide's session store: one store for the page's islands, kept in step across the visitor's tabs.
test('#1547: signing in or out in one tab updates the session store in another', async ({ page, context }) => {
  const other = await context.newPage()
  await page.goto('/guide/auth')
  await other.goto('/guide/auth')
  const here = page.locator('.sign-in-demo')
  const there = other.locator('.sign-in-demo')
  await expect(there.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await here.getByLabel('Name').fill('Ada')
  await here.getByRole('button', { name: 'Sign in' }).click()
  await expect(there.locator('.signed-in')).toHaveText('Signed in as Ada.')
  await there.getByRole('button', { name: 'Sign out' }).click()
  await expect(here.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await other.close()
})

// #1545: a guarded client route: its shell is a public file, its data answers per request after the folder's guard.
test('#1545: a guarded client route sends signed-out visitors to sign in, and renders signed-in ones from private data', async ({ page, request }) => {
  const shell = await request.get('/demos/client-members')
  expect(shell.status()).toBe(200)
  expect(await shell.text()).toContain('id="cl-routes"') // public markup: nobody's data in it
  expect((await request.get('/demos/client-members/__data.json', { maxRedirects: 0 })).status()).toBe(302)
  await page.goto('/demos/client-members')
  await expect(page).toHaveURL(/\/guide\/auth\?next=%2Fdemos%2Fclient-members/) // the router followed the guard
  const demo = page.locator('.sign-in-demo')
  await demo.getByLabel('Name').fill('Ada')
  await demo.getByRole('button', { name: 'Sign in' }).click()
  await expect(demo.locator('.signed-in')).toHaveText('Signed in as Ada.')
  const data = await page.request.get('/demos/client-members/__data.json')
  // [build id, props] (#1043): the router loads the page normally for data from another deploy
  expect([data.status(), (await data.text()).replace(/^\["[\w-]{12}",/, '[ID,').slice(0, 80)]).toEqual([200, '[ID,{"name":"Ada"}]'])
  expect(data.headers()['cache-control']).toBe('private, no-store')
  await page.goto('/demos/client-members')
  await expect(page.locator('.client-members')).toContainText('Hello, Ada.')
})

test('#1200: /components lists every component page, and the Components links go to it', async ({ page }) => {
  const section = sections.find((s) => s.href.startsWith('/components'))!
  expect(section.href).toBe('/components')
  const all = (items: { href?: string; items?: unknown[] }[]): string[] => items.flatMap((i) => [...(i.href ? [i.href] : []), ...all((i.items ?? []) as never)])
  const parts = all(section.groups as never).filter((href) => href !== '/components')
  expect(parts.length).toBeGreaterThanOrEqual(12)
  expect((await page.goto('/components'))?.status()).toBe(200)
  const listed = await page.locator('main a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))
  for (const href of parts) expect(listed, href).toContain(href)
  await expect(page.locator('main a[href="https://ui.clarusjs.com/components"]')).toHaveCount(1)
})

test('#1615 uploads: a file is checked by its schema, named by the server, and its progress shown', async ({ page }) => {
  await page.goto('/guide/uploads')
  const box = await recipe(page, 'upload-demo')
  const input = box.getByLabel(/A PNG, JPEG, PDF or text file/)
  // 1.5 MB: above the site's 1 MB limit, inside the route's own 2 MB.
  await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.alloc(1_500_000, 120) })
  await box.getByRole('button', { name: 'Upload' }).click()
  await expect(box.getByRole('status')).toHaveText(/^Stored as uploads\/[0-9a-f-]{36}\.txt \(1500000 bytes\)\.$/)
  await expect(box.getByRole('progressbar', { name: 'Upload progress' })).toBeVisible()
  // The schema's checks: the type, then the size (past the route's limit the answer is a 413).
  await input.setInputFiles({ name: 'page.html', mimeType: 'text/html', buffer: Buffer.from('<h1>hi</h1>') })
  await box.getByRole('button', { name: 'Upload' }).click()
  await expect(box.getByRole('status')).toHaveText('PNG, JPEG, PDF or text files only.')
  await input.setInputFiles({ name: 'big.txt', mimeType: 'text/plain', buffer: Buffer.alloc(2_500_000, 120) })
  await box.getByRole('button', { name: 'Upload' }).click()
  await expect(box.getByRole('status')).toHaveText('Payload too large')
})

test('#1616 storage: the endpoint signs, the browser PUTs straight to the (simulated) bucket; a bad signature or another size is refused', async ({ page }) => {
  await page.goto('/guide/storage')
  const box = await recipe(page, 'storage-demo')
  await box.getByLabel('A file (up to 256 KB)').setInputFiles({ name: 'hello.txt', mimeType: 'text/plain', buffer: Buffer.from('hello bucket') })
  const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().includes('/api/demo-bucket/'))
  await box.getByRole('button', { name: 'Upload' }).click()
  await expect(box.getByRole('status')).toHaveText(/^Uploaded straight to the bucket as [0-9a-f-]{36}\.$/)
  const signed = new URL((await put).url())
  const download = await page.request.get(await box.getByRole('link', { name: 'Download it' }).getAttribute('href') as string)
  expect(await download.text()).toBe('hello bucket')
  expect(download.headers()['content-disposition']).toBe('attachment')
  // #1813: the size is signed too, so the bucket refuses a file of another size on the same URL
  expect((await page.request.put(signed.href, { data: 'hello bucket, and more', headers: { 'content-type': 'text/plain' } })).status()).toBe(403)
  expect(await (await page.request.get(await box.getByRole('link', { name: 'Download it' }).getAttribute('href') as string)).text()).toBe('hello bucket')
  signed.searchParams.set('sig', '0'.repeat(64))
  expect((await page.request.put(signed.href, { data: 'x', headers: { 'content-type': 'text/plain' } })).status()).toBe(403)
  signed.searchParams.delete('sig')
  expect((await page.request.put(signed.href, { data: 'x', headers: { 'content-type': 'text/plain' } })).status()).toBe(403)
})

test('#921 offline: the demo service worker saves its pages; offline, a link swaps in the next one, its island works, a reload opens it', async ({ page, context }) => {
  await page.goto('/demos/offline/one')
  await expect(page.getByRole('status')).toHaveText('Saved: these pages now open offline.')
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await context.setOffline(true)
  await page.getByRole('link', { name: /^Next page/ }).click()
  await expect(page).toHaveURL(/\/demos\/offline\/two$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Offline demo, page two')
  await page.getByRole('button', { name: 'Clicked 0 times' }).click()
  await expect(page.getByRole('button', { name: 'Clicked 1 time' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Offline demo, page two')
  // the rest of the site has no worker: offline, its pages aren't there
  await expect(page.goto('/guide/offline')).rejects.toThrow()
  await context.setOffline(false)
  await page.goto('/guide/offline')
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull()
})

// #923·4: a page rendered for the visitor (it reads a cookie) is sent private, no-store, and the worker never keeps it:
// signed out and offline, nobody opens it with the last visitor's name on it
test('#923·4 offline: the worker never keeps a personal page; signed out and offline, it isn\'t there', async ({ page, context, baseURL }) => {
  await page.goto('/demos/offline/one')
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await context.addCookies([{ name: 'offline-demo-name', value: 'alice', url: baseURL! }])
  const answer = await page.goto('/demos/offline/me')
  expect(answer!.headers()['cache-control']).toBe('private, no-store')
  await expect(page.locator('.who')).toHaveText('Signed in as alice.')
  await context.clearCookies()
  await context.setOffline(true)
  await expect(page.goto('/demos/offline/me')).rejects.toThrow()
  await context.setOffline(false)
})

test('#921 offline: arrived by a link from the guide (a swapped-in page), the demo still ends up saved and controlled', async ({ page, context }) => {
  await page.goto('/guide/offline')
  await page.getByRole('link', { name: 'offline demo' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Offline demo')
  await expect(page.getByRole('status')).toHaveText('Saved: these pages now open offline.')
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Offline demo')
})

test('#921 offline: arrived by a link from the guide a second time in the same tab, the demo is controlled again', async ({ page }) => {
  for (let visit = 1; visit <= 2; visit++) {
    await page.goto('/guide/offline') // a new document each time, outside the worker's folder
    await page.getByRole('link', { name: 'offline demo' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Offline demo')
    await expect(page.getByRole('status'), `visit ${visit}`).toHaveText('Saved: these pages now open offline.')
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { message: `visit ${visit}` }).toBe(true)
  }
})

test('#1620 route folders: a page from src/more-pages, with an island, at /demos/folder, an endpoint from src/endpoints at /api', async ({ page, request }) => {
  await page.goto('/demos/folder')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A page from another folder')
  await expect(page.locator('cl-island[c="folder-counter"][data-cl-ready]')).toBeAttached()
  await page.getByRole('button', { name: /^Clicked/ }).click()
  await expect(page.getByRole('button', { name: /^Clicked/ })).toHaveText('Clicked 1 time')
  const rows = await request.get('/api/demo-rows')
  expect(rows.headers()['content-type']).toContain('application/x-ndjson')
  expect((await rows.text()).trim().split('\n').map((l) => JSON.parse(l).name)).toEqual(['Ada', 'Grace', 'Alan', 'Edsger', 'Barbara'])
})

test('#1612 streaming: ndjson() and events() read values as they arrive; Stop aborts the request and ends the loop', async ({ page }) => {
  await page.goto('/guide/streaming')
  const box = await recipe(page, 'reader-demo')
  await box.getByRole('button', { name: 'Read rows' }).click()
  await expect(box.getByRole('status')).toHaveText(/^Receiving… Ada(, Grace)?$/)
  await expect(box.getByRole('status')).toHaveText('Received Ada, Grace, Alan, Edsger, Barbara.')
  await box.getByRole('button', { name: 'Read events' }).click()
  await expect(box.getByRole('status')).toHaveText(/^Receiving… tick 1/)
  await box.getByRole('button', { name: 'Stop' }).click()
  await expect(box.getByRole('status')).toHaveText(/^Stopped after tick 1(, tick 2)?\.$/)
  await expect(box.getByRole('button', { name: 'Read events' })).toBeEnabled()
  // The loop ended: nothing more arrives after Stop.
  const text = await box.getByRole('status').textContent()
  await page.waitForTimeout(1000)
  await expect(box.getByRole('status')).toHaveText(text!)
})

test('#1617 streaming: server-sent events arrive one by one, then the stream says done', async ({ page }) => {
  await page.goto('/guide/streaming')
  const box = await recipe(page, 'events-demo')
  await box.getByRole('button', { name: 'Start' }).click()
  await expect(box.getByRole('status')).toHaveText(/^Receiving… 1(, 2)?$/)
  await expect(box.getByRole('status')).toHaveText('Received 1, 2, 3, 4, 5.')
  await expect(box.getByRole('button', { name: 'Start' })).toBeEnabled()
})

test('#1631 API routes: the guide\'s island calls /api/demo-greet with api(); a refused body shows its issue; other methods get 405', async ({ page, request }) => {
  await page.goto('/guide/api-routes')
  const box = await recipe(page, 'greet-demo')
  await box.getByRole('button', { name: 'Send' }).click()
  await expect(box.getByRole('status')).toHaveText('Hello, Ada!')
  await box.getByLabel('Name').fill('')
  await box.getByRole('button', { name: 'Send' }).click()
  await expect(box.getByRole('status')).toHaveText('Enter a name.')
  const refused = await request.post('/api/demo-greet', { data: { name: '' } })
  expect(refused.status()).toBe(400)
  expect(refused.headers()['content-type']).toContain('application/problem+json')
  expect(await refused.json()).toMatchObject({ status: 400, part: 'body', issues: [{ message: 'Enter a name.', path: ['name'] }] })
  const get = await request.get('/api/demo-greet')
  expect(get.status()).toBe(405)
  expect(get.headers()['allow']).toContain('POST')
})

test('#1649: a file starting with _ is private: /guide/_private is 404, its public neighbour is served', async ({ page }) => {
  expect((await page.request.get('/guide/_private')).status()).toBe(404)
  expect((await page.request.get('/guide/routing')).status()).toBe(200)
})

test('#1191: a fence\'s {.error} is a class on its block, for CSS to style', async ({ page }) => {
  await page.goto('/docs-sites/code-blocks')
  const block = page.locator('.code-block.language-text.error')
  await expect(block).toHaveCount(1)
  await expect(block).toContainText('clicks is not defined')
})

test('#2135: a map imported from a module draws the same icons, and ships nothing either', async ({ page }) => {
  const scripts: string[] = []
  page.on('request', (r) => { if (r.resourceType() === 'script') scripts.push(r.url()) })
  await page.goto('/guide/icons')
  const shared = page.locator('.icon-map-shared svg')
  await expect(shared).toHaveCount(3)
  // the module's map is the script const's: the same three icons, in the same order
  const bodies = (l: typeof shared) => l.evaluateAll((els) => els.map((el) => el.innerHTML))
  expect(await bodies(shared)).toEqual(await bodies(page.locator('.icon-map-static svg')))
  await expect(page.locator('cl-island[c="icon-map-shared"]')).toHaveCount(0)
  expect(scripts.filter((u) => /icon-map-shared|status-icons/.test(u))).toEqual([])
})

test('#2134: a stateless component whose [map] is a const in its script ships no JavaScript', async ({ page }) => {
  const scripts: string[] = []
  page.on('request', (r) => { if (r.resourceType() === 'script') scripts.push(r.url()) })
  await page.goto('/guide/icons')
  const badges = page.locator('.icon-map-static')
  await expect(badges).toHaveCount(3)
  // each draws its own icon, and none is an island
  const bodies = await badges.locator('svg').evaluateAll((els) => els.map((el) => el.innerHTML))
  expect(new Set(bodies).size).toBe(3)
  await expect(page.locator('cl-island[c="icon-map-static"]')).toHaveCount(0)
  expect(scripts.filter((u) => /icon-map-static/.test(u))).toEqual([])
})

test('icons: <icon [map]> draws the icon for the picked key (#1669 review)', async ({ page }) => {
  await page.goto('/guide/icons')
  await expect(page.locator('cl-island[c="icon-map-demo"]')).toHaveAttribute('data-cl-ready', '')
  const shown = page.locator('.icon-map-demo-shown')
  const drawn = () => shown.locator('svg').evaluate((el) => el.innerHTML)
  await expect(shown).toContainText('overview')
  const overview = await drawn()
  await page.getByRole('button', { name: 'vendors' }).click()
  await expect(shown).toContainText('vendors')
  await expect(shown.locator('svg')).toHaveCount(1)
  await expect(shown.locator('svg')).toHaveAttribute('aria-hidden', 'true')
  const vendors = await drawn()
  expect(vendors).not.toBe(overview)
  await page.getByRole('button', { name: 'overview' }).click()
  await expect.poll(drawn).toBe(overview)
})

test('#916·5: the current page is scrolled into view in the sidebar, and in the drawer when it opens; the page itself stays at the top', async ({ page }) => {
  const inView = () => page.evaluate(() => {
    const bar = document.querySelector('.td-sidebar')!.getBoundingClientRect()
    const at = document.querySelector('.td-sidebar a[aria-current="page"]')!.getBoundingClientRect()
    return at.top >= bar.top && at.bottom <= bar.bottom
  }).catch(() => false) // mid-navigation
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/docs-sites/writing-a-theme')
  await expect.poll(inView).toBe(true)
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.setViewportSize({ width: 375, height: 740 })
  await page.goto('/guide/islands')
  await page.locator('.td-local-section').first().click()
  await expect.poll(inView).toBe(true)
  // Opened from the keyboard, far down the list: the focused close button stays in view too (the head is sticky)
  await page.keyboard.press('Escape')
  await page.goto('/guide/explained')
  await page.locator('.td-local-section').first().focus()
  await page.keyboard.press('Enter')
  await expect.poll(inView).toBe(true)
  expect(await page.evaluate(() => {
    const bar = document.querySelector('.td-sidebar')!
    const box = bar.getBoundingClientRect(), at = document.activeElement!.getBoundingClientRect()
    return [bar.scrollTop > 0, document.activeElement!.getAttribute('aria-label'), at.top >= box.top && at.bottom <= box.bottom]
  })).toEqual([true, 'Close the menu', true])
})

test('#1709: at 320px no page scrolls sideways (long headings and their code wrap)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  for (const path of ['/reference/content', '/reference/navigation']) {
    await page.goto(path)
    const wide = await page.evaluate(() => {
      const W = document.documentElement.clientWidth
      // Anything past the right edge that no scroll box of its own holds
      const scrolls = (e: Element) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) return true; return false }
      return [...document.body.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > W + 1 && !scrolls(e))
        .slice(0, 3).map((e) => `${e.tagName.toLowerCase()}#${e.id}.${e.className}: ${(e.textContent ?? '').slice(0, 40)}`)
    })
    expect(wide, path).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(320)
  }
})

test('#1708: opening and closing the phone drawer leaves the page where it was (by pointer and by keyboard)', async ({ page }) => {
  // A real pointer and keys: locator.click() and .press() scroll their element into view first, a jump of their own
  await page.setViewportSize({ width: 375, height: 740 })
  await page.goto('/guide/components')
  await page.evaluate(() => scrollTo(0, 3000))
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(3000)
  const box = (await page.locator('.td-local-section').first().boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.locator('#td_sidebar')).toBeVisible()
  expect(await page.evaluate(() => Math.round(scrollY))).toBe(3000)
  await page.keyboard.press('Escape')
  await expect(page.locator('#td_sidebar')).toBeHidden()
  expect(await page.evaluate(() => Math.round(scrollY))).toBe(3000)
  await page.evaluate(() => document.querySelector<HTMLElement>('.td-local-section')!.focus({ preventScroll: true }))
  await page.keyboard.press('Enter')
  await expect(page.locator('#td_sidebar')).toBeVisible()
  expect(await page.evaluate(() => Math.round(scrollY))).toBe(3000)
})

test('$slots: an island\'s actions row exists only where its slot is filled, and the island still works', async ({ page }) => {
  const html = await (await page.request.get('/guide/slots')).text()
  expect(html.match(/class="actions[^"]*"/g)).toHaveLength(1) // chosen on the server
  await page.goto('/guide/slots#is-a-slot-filled')
  const demo = page.locator('#slots-filled-demo')
  const withActions = demo.getByRole('region', { name: 'With actions' })
  const without = demo.getByRole('region', { name: 'Without actions' })
  await expect(withActions.getByRole('link', { name: 'Open it' })).toBeVisible()
  await expect(without.locator('.actions')).toHaveCount(0)
  for (const island of await demo.locator('cl-island').all()) await expect(island).toHaveAttribute('data-cl-ready', '')
  await without.getByRole('button', { name: 'Dismiss' }).click()
  await expect(without).toBeHidden()
  await expect(withActions).toBeVisible()
})

test('#1261 rovingFocus activeDescendant: focus stays on the list while arrows and typing move the highlight', async ({ page }) => {
  await page.goto('/guide/ui-primitives#rovingfocus')
  const demo = page.locator('#roving-active-demo')
  await expect(demo.locator('xpath=ancestor::cl-island')).toHaveAttribute('data-cl-ready', '')
  const list = demo.getByRole('listbox', { name: 'Fruit' })
  await list.focus()
  await page.keyboard.press('ArrowDown')
  await expect(list).toHaveAttribute('aria-activedescendant', 'fruit-apple')
  await expect(list).toBeFocused()
  await page.keyboard.press('End')
  await expect(list).toHaveAttribute('aria-activedescendant', 'fruit-cherry')
  await page.keyboard.press('b')
  await expect(list).toHaveAttribute('aria-activedescendant', 'fruit-banana')
  await page.keyboard.press('b')
  await expect(list).toHaveAttribute('aria-activedescendant', 'fruit-blueberry')
  await expect(demo.locator('[data-highlighted]')).toHaveText('Blueberry')
  await page.keyboard.press('Enter')
  await expect(demo.getByRole('status')).toHaveText('Picked Blueberry')
})

test('#1011 computed values: the total is checked by the schema, its error shows beside it, and submit gets it', async ({ page }) => {
  await page.goto('/guide/form-validation#computed-values')
  const demo = page.locator('#computed-total-demo')
  await expect(demo.locator('xpath=ancestor::cl-island')).toHaveAttribute('data-cl-ready', '')
  await expect(demo.locator('output')).toHaveText('$14')
  await demo.getByLabel('Pads ($8)').fill('5')
  await expect(demo.locator('output')).toHaveText('$46')
  const box = demo.locator('[data-cl-message="total"]')
  await expect(box).toBeHidden()
  await demo.getByRole('button', { name: 'Order' }).click()
  await expect(box).toHaveText('Keep the total at $40 or less.')
  await expect(box).toBeFocused()
  await expect(demo.locator('.sent')).toHaveText('')
  await demo.getByLabel('Pads ($8)').fill('4')
  await demo.getByRole('button', { name: 'Order' }).click()
  await expect(box).toBeHidden()
  await expect(demo.locator('.sent')).toHaveText('Sent {"pens":2,"pads":4,"total":38}')
})

test.describe('#1754 a failed post re-renders its page, without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('the values come back and each error shows by its field; a server-only check too; a good post redirects', async ({ page }) => {
    await page.goto('/demos/signup')
    const form = page.locator('#signup-post-form')
    await form.getByLabel('Email').fill('ada')
    const [answer] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), form.getByRole('button', { name: 'Sign up' }).click()])
    expect(answer.status()).toBe(400)
    await expect(form.getByLabel('Email')).toHaveValue('ada')
    await expect(form.locator('[data-cl-field]').nth(0).locator('small')).toHaveText('Enter an email like ada@example.com.')
    await expect(form.locator('[data-cl-field]').nth(1).locator('small')).toHaveText('Enter a city.')
    expect(page.url()).toMatch(/\/demos\/signup$/) // nothing in the URL
    await form.getByLabel('Email').fill('taken@example.com')
    await form.getByLabel('City').fill('Nairobi')
    await form.getByRole('button', { name: 'Sign up' }).click()
    await expect(form.locator('[data-cl-field]').nth(0).locator('small')).toHaveText('That email already has an account.')
    await expect(form.getByLabel('City')).toHaveValue('Nairobi')
    await form.getByLabel('Email').fill('ada@example.com')
    await form.getByRole('button', { name: 'Sign up' }).click()
    await expect(page.locator('.signup-done')).toHaveText('Signed up, in Nairobi. Nothing was saved: this is a demo.')
  })
})

test('#1754 with JavaScript: the engine checks first, and shows the server\'s errors after a post it let through', async ({ page }) => {
  await page.goto('/demos/signup')
  const form = page.locator('#signup-post-form')
  await expect(form.locator('xpath=ancestor::cl-island')).toHaveAttribute('data-cl-ready', '')
  await form.getByRole('button', { name: 'Sign up' }).click() // checked first: nothing posts
  await expect(form.getByLabel('Email')).toBeFocused()
  await expect(form.locator('[data-cl-field]').nth(0).locator('small')).toHaveText('Enter an email like ada@example.com.')
  // Valid for the engine, refused by the server: the form posts, and the page comes back with the server's error
  await form.getByLabel('Email').fill('taken@example.com')
  await form.getByLabel('City').fill('Mombasa')
  const [answer] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), form.getByRole('button', { name: 'Sign up' }).click()])
  expect(answer.status()).toBe(409)
  const again = page.locator('#signup-post-form')
  await expect(again.locator('xpath=ancestor::cl-island')).toHaveAttribute('data-cl-ready', '')
  await expect(again.getByLabel('City')).toHaveValue('Mombasa')
  await expect(again.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true')
  await expect(again.locator('[data-cl-field]').nth(0).locator('small')).toHaveText('That email already has an account.')
})

test('#833 defModel() options: the quantity reads get(-3) = 0, keeps set(1.4) = 1 in the parent, and refuses one past 10', async ({ page }) => {
  await page.goto('/reference/runtime')
  const demo = page.locator('#model-options-demo')
  await expect(demo.locator('cl-island').first()).toHaveAttribute('data-cl-ready', '')
  await expect(demo.locator('.count')).toHaveText('0')
  await expect(demo.locator('.parent')).toHaveText('-3')
  await demo.getByRole('button', { name: 'Add 1.4' }).click()
  await expect(demo.locator('.count')).toHaveText('1')
  await expect(demo.locator('.parent')).toHaveText('1')
  await demo.getByRole('button', { name: 'Add 20' }).click()
  await expect(demo.locator('.note')).toHaveText('At most 10')
  await expect(demo.locator('.count')).toHaveText('1')
  await expect(demo.locator('.parent')).toHaveText('1')
})

test('endpoint examples show both forms, defineHandler() and RequestHandler, and the pick follows to other pages', async ({ page }) => {
  const pages = ['/guide/api-routes', '/guide/forms-without-js', '/guide/uploads', '/guide/fetching-recipes', '/guide/fetching', '/guide/routing', '/guide/streaming', '/guide/auth', '/reference/server']
  for (const path of pages) {
    await page.goto(path)
    const groups = page.locator('.code-group[data-sync="handler"]')
    expect(await groups.count(), path).toBeGreaterThan(0)
    for (const g of await groups.all()) {
      await expect(g.locator('label'), path).toHaveText(['defineHandler()', 'RequestHandler'])
      await expect(g.locator('.code-block').nth(0), path).toContainText('defineHandler')
      await expect(g.locator('.code-block').nth(1), path).toContainText('RequestHandler')
    }
  }
  await page.goto('/guide/api-routes')
  await expect(page.locator('cl-island[c*="code-tabs"]:not([a])').first()).toHaveAttribute('data-cl-ready', '')
  const first = page.locator('.code-group[data-sync="handler"]').first()
  await first.locator('label', { hasText: 'RequestHandler' }).click()
  const picked = page.locator('.code-group[data-sync="handler"] input:checked + label')
  await expect(picked).toHaveText(Array(await page.locator('.code-group[data-sync="handler"]').count()).fill('RequestHandler'))
  await page.goto('/guide/streaming')
  await expect(page.locator('cl-island[c*="code-tabs"]:not([a])').first()).toHaveAttribute('data-cl-ready', '')
  await expect(picked).toHaveText(Array(await page.locator('.code-group[data-sync="handler"]').count()).fill('RequestHandler')) // remembered
})

// #914·15: steps and a file tree from Markdown, styled by the theme: numbered circles, folder and file glyphs
test('#914·15: ::: steps and ::: file-tree render as styled steps and a named tree', async ({ page }) => {
  await page.goto('/docs-sites/containers')
  const steps = page.locator('.steps > ol > li')
  await expect(steps).toHaveCount(3)
  expect(await steps.first().evaluate((li) => getComputedStyle(li, '::before').content)).toBe('counter(list-item)') // the list's own numbers: start and value count (#1872 review)
  const tree = page.getByRole('group', { name: 'Files' })
  await expect(tree.locator('li')).toHaveCount(4)
  const folder = tree.locator('li').first()
  const glyph = (el: Element) => getComputedStyle(el, '::before').maskImage
  expect(await folder.evaluate(glyph)).not.toBe(await tree.locator('li').last().evaluate(glyph))
  expect(await tree.evaluate((t) => t.scrollWidth <= t.clientWidth + 1 || getComputedStyle(t).overflowX === 'auto')).toBe(true)
})
