// #53 and the dev soft reload: in dev, editing an island swaps it in place with its state; editing a page, a layout or
// a Markdown page renders it again and updates it in place, keeping what the visitor did. The other tests run against
// the built site, so this one starts its own dev server, edits files and puts them back.
import { expect, test, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer, type ViteDevServer } from 'vite'

const root = resolve(import.meta.dirname, '..')
const counter = resolve(root, 'src/components/counter.tscl')
const recipes = resolve(root, 'src/pages/guide/component-api-recipes.md')
const layout = resolve(root, 'src/layouts/docs.tscl')
const slots = resolve(root, 'src/pages/guide/slots.md')
const originals = new Map([counter, recipes, layout, slots].map((f) => [f, readFileSync(f, 'utf8')]))
const edit = (file: string, from: string, to: string) => {
  const text = originals.get(file)!
  if (!text.includes(from)) throw new Error(`${file} no longer has ${from}`)
  writeFileSync(file, text.replace(from, to))
}
let server: ViteDevServer
let base: string

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  server = await createServer({ root, configFile: resolve(root, 'vite.config.ts'), logLevel: 'silent', server: { port: 0 } })
  await server.listen()
  const address = server.httpServer!.address()
  base = `http://localhost:${typeof address === 'object' && address ? address.port : 0}`
})
test.afterEach(() => { for (const [file, text] of originals) if (readFileSync(file, 'utf8') !== text) writeFileSync(file, text) })
test.afterAll(async () => {
  for (const [file, text] of originals) writeFileSync(file, text)
  await server?.close()
})

// The page is loaded, its islands attached and the dev script registered; `stayed` tells an update from a reload.
const warnings: string[] = []
async function open(page: Page, path: string) {
  warnings.length = 0
  page.on('console', (m) => { if (m.text().includes('[clarusjs] reloading')) warnings.push(m.text()) })
  await page.goto(base + path)
  await page.waitForFunction(() => document.querySelector('[data-cl-ready]'))
  await page.waitForTimeout(300) // the dev client's socket is open, so the server knows the tab
  await page.evaluate(() => { (window as { stayed?: boolean }).stayed = true })
}
// Updated in place: not reloaded, and no fallback to a reload said so.
const stayed = async (page: Page) => (await page.evaluate(() => (window as { stayed?: boolean }).stayed === true)) && !warnings.length

test('editing an island swaps it in place and keeps its count', async ({ page }) => {
  await page.goto(`${base}/`)
  const button = page.locator('.demo button.counter')
  await expect(page.locator('.demo cl-island[data-cl-ready]')).toHaveCount(1)
  await button.click()
  await button.click()
  await expect(button).toHaveText('Clicked 2 times (double: 4)')
  await page.evaluate(() => { (window as { stayed?: boolean }).stayed = true })

  writeFileSync(counter, originals.get(counter)!.replace('Clicked {{ count }}', 'Pressed {{ count }}'))
  await expect(button).toHaveText('Pressed 2 times (double: 4)')
  expect(await page.evaluate(() => (window as { stayed?: boolean }).stayed)).toBe(true) // not reloaded
  await button.click()
  await expect(button).toHaveText('Pressed 3 times (double: 6)') // the new version is wired, once
})

test('editing a page updates it in place: island state, typed text, focus, open <details> and the scroll position stay', async ({ page }) => {
  await open(page, '/guide/component-api-recipes')
  const todo = page.getByRole('textbox', { name: 'New to-do' })
  await todo.fill('milk')
  await page.locator('.api-todo button[type=submit]').click()
  await expect(page.locator('.api-todo-app li')).toHaveCount(1) // the island's state: one to-do
  await page.locator('details[data-group="Site quality"] > summary').click() // the sidebar, outside any island
  await page.locator('details.api-accordion-item > summary').first().click()
  await todo.fill('eggs')
  await todo.focus()
  const y = await page.evaluate(() => scrollY)
  expect(y).toBeGreaterThan(500)

  edit(recipes, 'Each recipe is a real component', 'Each recipe is a live component')
  await expect(page.locator('.td-lead')).toContainText('Each recipe is a live component')
  expect(await stayed(page)).toBe(true)
  await expect(page.locator('.api-todo-app li')).toHaveCount(1)
  await expect(todo).toHaveValue('eggs')
  await expect(todo).toBeFocused()
  await expect(page.locator('details[data-group="Site quality"]')).toHaveAttribute('open', '')
  await expect(page.locator('details.api-accordion-item').first()).toHaveAttribute('open', '')
  expect(Math.abs((await page.evaluate(() => scrollY)) - y)).toBeLessThan(5)
})

test('editing the layout updates every part of the page it renders, in place', async ({ page }) => {
  await open(page, '/guide/layouts')
  edit(layout, '  <slot />\n', '  <slot />\n  <p id="layout-edit">from the layout</p>\n')
  await expect(page.locator('#layout-edit')).toHaveText('from the layout')
  expect(await stayed(page)).toBe(true)
  await expect(page.locator('h1')).toHaveCount(1)
})

test('after a fragment navigation, editing the new page updates it in place', async ({ page }) => {
  await open(page, '/guide/layouts')
  await page.locator('a[href="/guide/slots"]').first().click()
  await expect(page).toHaveURL(/\/guide\/slots$/)
  await expect(page.locator('h1')).toHaveText('Slots')
  expect(await stayed(page)).toBe(true) // a fragment swap, not a load
  edit(slots, 'A component can wrap content', 'A component can hold content')
  await expect(page.locator('.td-lead')).toContainText('A component can hold content')
  expect(await stayed(page)).toBe(true)
  await expect(page.locator('h1')).toHaveCount(1)
  await expect(page.locator('main')).toHaveCount(1)
})

test('a broken page shows the error page (a full reload); fixed, the page comes back (a full reload again)', async ({ page }) => {
  await open(page, '/guide/slots')
  const reloaded = page.waitForEvent('framenavigated')
  edit(slots, 'title: "Slots"', 'title: ["Slots"')
  await reloaded // the soft render answered 500: a full reload, into Vite's error page
  await expect(page.locator('vite-error-overlay')).toBeAttached({ timeout: 15_000 })
  writeFileSync(slots, originals.get(slots)!)
  await expect(page.locator('h1')).toHaveText('Slots', { timeout: 15_000 })
  await expect(page.locator('vite-error-overlay')).toHaveCount(0)
})

test("localStorage['clarusjs:full-reload'] turns it off: an edit reloads the page", async ({ page }) => {
  await page.goto(`${base}/guide/slots`)
  await page.evaluate(() => localStorage.setItem('clarusjs:full-reload', '1'))
  await open(page, '/guide/slots')
  const reloaded = page.waitForEvent('framenavigated')
  edit(slots, 'A component can wrap content', 'A component can hold content')
  await reloaded
  await expect(page.locator('.td-lead')).toContainText('A component can hold content')
  expect(await page.evaluate(() => (window as { stayed?: boolean }).stayed)).toBeUndefined()
})
