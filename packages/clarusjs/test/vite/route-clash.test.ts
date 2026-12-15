// #847: two files that are the same route fail the build (and the dev server's pages) naming both, instead of one
// winning silently.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer } from 'vite'
import { expect, test } from 'vitest'
import { routeClash } from '../../src/vite/server-entry.ts'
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
