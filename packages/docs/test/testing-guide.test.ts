// /guide/testing shows the tested files themselves (with <<<), so its samples can't drift from what runs.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const read = (path: string) => readFileSync(resolve(import.meta.dirname, '..', path), 'utf8')

test('the guide shows the tested files with <<<', () => {
  const page = read('src/pages/guide/testing.md')
  const c = 'test/guide/src/components'
  for (const f of ['test/guide/vite.config.ts', 'e2e/playwright.config.example.ts', `${c}/greeting.tscl`, `${c}/greeting.test.ts`, `${c}/counter.tscl`, `${c}/mount.ts`, `${c}/counter.test.ts`, `${c}/testing.test.ts`, 'test/guide/src/routes.test.ts', 'e2e/guide-testing.spec.ts']) {
    expect(page, f).toMatch(new RegExp(`^<<< \\.\\./\\.\\./\\.\\./${f.replace(/\./g, '\\.')}`, 'm'))
  }
})

test('it has the sections', () => {
  const page = read('src/pages/guide/testing.md')
  for (const h of ['## Set up', '## Test what a component renders', '## Test islands in Vitest', '## Test pages and endpoints', '## Test islands in a browser', '## In CI', '## Not covered yet']) expect(page).toContain(h)
})

test('#892: the example config is the site\'s own vite.config.ts, with Vitest\'s settings in it', () => {
  const config = read('test/guide/vite.config.ts')
  expect(config).toMatch(/clarusjs\(\{ routes:/)
  expect(config).toContain("test: { include: ['src/**/*.test.ts'] }")
  expect(config).not.toContain('projects')
})

test('#review: the Playwright example config is complete; the page says to keep the node environment', () => {
  const config = read('e2e/playwright.config.example.ts')
  for (const k of ['testDir', 'baseURL', 'webServer', 'vite build', 'vite preview']) expect(config).toContain(k)
  const page = read('src/pages/guide/testing.md')
  expect(page).toContain("Keep Vitest's default `node` environment")
  expect(page).not.toMatch(/third argument[^.]*\b(id|aria|data)/)
})

test('#893: islands are tested in Vitest too; what needs a browser is said', () => {
  const page = read('src/pages/guide/testing.md')
  expect(page).not.toContain("isn't available to Vitest")
  expect(page).toContain('@vitest-environment happy-dom')
  expect(page).toContain('?render')
  expect(page).toMatch(/nested ones included/) // clarusjs/testing wires nested islands (#893 P2)
  expect(page).toMatch(/\*\*Navigation\*\*: happy-dom has no Navigation API/) // what still needs a browser
  expect(page).toContain("attach: 'modes'") // attach modes are tested in Vitest since #2197
  expect(read('test/guide/src/components/counter.test.ts')).toMatch(/^\/\/ @vitest-environment happy-dom/)
})

test('#892: routes are tested through the built handler; the page says what that covers', () => {
  const page = read('src/pages/guide/testing.md')
  expect(read('test/guide/src/routes.test.ts')).toContain("new URL('../dist/server/index.mjs'")
  for (const t of ['dist/server/index.mjs', 'no `Origin` is refused', "`vi.mock()` doesn't reach", '`redirects` option']) expect(page).toContain(t)
})
