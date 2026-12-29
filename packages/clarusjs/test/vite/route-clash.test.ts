// #847: two files that are the same route fail the build (and the dev server's pages) naming both, instead of one
// winning silently.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer } from 'vite'
import { expect, test } from 'vitest'
import * as entry from '../../src/vite/server-entry.ts'
import { routeFromFile } from '../../src/server/handler.ts'
const { routeClash, segmentWarnings } = entry
const routeGroupWarnings = (entry as Record<string, unknown>).routeGroupWarnings
import clarusjs from '../../src/vite/plugin.ts'

test('routeClash names the two files of one route', () => {
  expect(routeClash(['src/pages/index.tscl', 'src/pages/admin.tscl', 'src/pages/admin/index.tscl'])).toBe(
    'clarusjs: src/pages/admin.tscl and src/pages/admin/index.tscl are both the page /admin: rename or remove one',
  )
  // A page and a Markdown page.
  expect(routeClash(['src/pages/about.tscl', 'src/pages/about.md'])).toMatch(/src\/pages\/about\.tscl and src\/pages\/about\.md are both the page \/about/)
  // Two parameters in one place match the same addresses, whatever they are named.
  expect(routeClash(['src/pages/blog/[id].tscl', 'src/pages/blog/[slug].tscl'])).toMatch(/src\/pages\/blog\/\[id\]\.tscl and src\/pages\/blog\/\[slug\]\.tscl are both the page \/blog\/\[id\]/)
  expect(routeClash(['src/pages/index.tscl', 'src/pages/blog/[id].tscl', 'src/pages/blog/new.tscl', 'src/pages/[id]/edit.tscl'])).toBeUndefined()
})

function app(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-route-clash-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(resolve(root, path, '..'), { recursive: true })
    writeFileSync(resolve(root, path), text)
  }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}

const clash = { 'src/pages/index.tscl': '<h1>Home</h1>\n', 'src/pages/admin.tscl': '<h1>A</h1>\n', 'src/pages/admin/index.tscl': '<h1>B</h1>\n' }

test('the build fails naming both files', async () => {
  const root = app(clash)
  const builder = await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })
  await expect(builder.buildApp()).rejects.toThrow('src/pages/admin.tscl and src/pages/admin/index.tscl are both the page /admin')
}, 120_000)

test('the dev server answers with the error naming both files', async () => {
  const root = app(clash)
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  try {
    const page = await fetch(new URL('/admin', server.resolvedUrls!.local[0]!))
    expect(page.status).toBe(500)
    expect(await page.text()).toContain('src/pages/admin.tscl and src/pages/admin/index.tscl are both the page /admin')
  } finally {
    await server.close()
  }
}, 60_000)

test('#1347: [...a] and [[...b]] in one folder clash; [id] beside [...slug] does not; a catch-all not last is refused', () => {
  expect(routeClash(['src/pages/docs/[...a].tscl', 'src/pages/docs/[[...b]].tscl'])).toBe(
    'clarusjs: src/pages/docs/[...a].tscl and src/pages/docs/[[...b]].tscl are both catch-alls of /docs: remove one',
  )
  expect(routeClash(['src/pages/docs/[...a].tscl', 'src/pages/docs/[...b]/index.tscl'])).toMatch(/both catch-alls of \/docs/)
  expect(routeClash(['src/pages/docs/[id].tscl', 'src/pages/docs/[...slug].tscl', 'src/pages/docs/index.tscl', 'src/pages/[[...all]].tscl'])).toBeUndefined()
  expect(routeClash(['src/pages/[...slug]/edit.tscl'])).toBe('clarusjs: src/pages/[...slug]/edit.tscl: [...slug] must be the last segment of /[...slug]/edit (a catch-all takes the rest of the path)')
})

test('#847·3 (0.38): a (name) folder is a route group: it leaves the URL; a name with other text around it stays a segment', () => {
  expect(routeFromFile('/src/pages/(marketing)/pricing.tscl')).toBe('/pricing')
  expect(routeFromFile('/src/pages/(marketing)/index.tscl')).toBe('/')
  expect(routeFromFile('/src/pages/docs/(guides)/(deep)/intro.md')).toBe('/docs/intro')
  expect(routeFromFile('/src/pages/(a)b/x.tscl')).toBe('/(a)b/x')
  expect(routeGroupWarnings).toBeUndefined()
})

test('#847·3: a page in a group and one outside it at the same URL are a clash', () => {
  expect(routeClash(['src/pages/pricing.tscl', 'src/pages/(marketing)/pricing.tscl'])).toBe('clarusjs: src/pages/pricing.tscl and src/pages/(marketing)/pricing.tscl are both the page /pricing: rename or remove one')
  expect(routeClash(['src/pages/index.tscl', 'src/pages/(app)/index.tscl'])).toMatch(/are both the page \/:/)
})

test('#847·3: a build serves a group\'s pages without the group, inside the group\'s +layout.tscl', async () => {
  const root = app({ 'src/pages/index.tscl': '<h1>Home</h1>\n', 'src/pages/(marketing)/+layout.tscl': '<div class="mk"><slot /></div>\n', 'src/pages/(marketing)/pricing.tscl': '<h1>Pricing</h1>\n' })
  const builder = await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })
  await builder.buildApp()
  const html = readFileSync(resolve(root, 'dist/client/pricing/index.html'), 'utf8')
  expect(html).toMatch(/<div class="mk[^"]*"><h1[^>]*>Pricing<\/h1>/)
  expect(existsSync(resolve(root, 'dist/client/(marketing)'))).toBe(false)
}, 120_000)

// #1724: a [param] takes a whole segment. A file named in another framework's dotted style ([id].task.create.ts) is one
// literal segment, /api/[id].task.create: warned, with the folders to use instead.
test('#1724: a segment mixing a [param] with other text is warned, once per file, with the folders to use', () => {
  const w = segmentWarnings(['src/pages/api/[id].task.create.ts', 'src/pages/items/[id]-old.tscl', 'src/pages/api/[id].ts', 'src/pages/docs/[...path].tscl', 'src/pages/a.b.tscl'])
  expect(w.map((x) => x.file)).toEqual(['src/pages/api/[id].task.create.ts', 'src/pages/items/[id]-old.tscl'])
  expect(w[0]!.message).toMatch(/\/api\/\[id\]\.task\.create.*not a param.*\[id\]\/task\/create/)
})

// #1730 review: what the router takes as a param decides (unbalanced brackets are literal there), and the folders
// suggested keep a [...rest] whole
test('#1724: unbalanced brackets are warned; the suggested folders keep [...rest] whole', () => {
  const w = segmentWarnings(['src/pages/a/[id]].tscl', 'src/pages/b/[[id]].tscl', 'src/pages/c/[[...all]].tscl', 'src/pages/api/file.[...path].ts'])
  expect(w.map((x) => x.file)).toEqual(['src/pages/a/[id]].tscl', 'src/pages/b/[[id]].tscl', 'src/pages/api/file.[...path].ts'])
  expect(w[2]!.message).toMatch(/use folders: file\/\[\.\.\.path\]$/)
})

test('#2026: a route naming one param twice is refused (the router would keep only the last value)', () => {
  expect(routeClash(['src/pages/[id]/[id].tscl'])).toBe('clarusjs: src/pages/[id]/[id].tscl: /[id]/[id] names the param id twice: only the last value would be kept; rename one')
  expect(routeClash(['src/pages/[id]/[...id].tscl'])).toMatch(/names the param id twice/)
  expect(routeClash(['src/pages/[org]/[id].tscl'])).toBeUndefined()
})
