// #184: typed routes: clarusjs check writes .clarusjs/routes.d.ts; href() builds a route's URL from its params.
import { expect, test } from 'vitest'
import { routesDeclaration } from '../../src/check/generate.ts'
import { href } from '../../src/runtime/navigation.ts'

test('routesDeclaration: every page under src/pages (any page source), its [params]; scripts, styles, data and _files are not pages', () => {
  const out = routesDeclaration([
    'src/pages/index.tscl', 'src/pages/guide/holes.md', 'src/pages/releases/[version].tscl', 'src/pages/releases/[version].load.ts',
    'src/pages/users/[org]/[id].tscl', 'src/pages/playground.load.ts', 'src/pages/_partial.md', 'src/pages/data.json', 'src/pages/site.css', 'src/pages/guide/index.md',
  ])
  expect(out).toContain("declare module 'clarusjs/navigation' {")
  expect(out).toContain('    "/": {}')
  expect(out).toContain('    "/guide": {}')
  expect(out).toContain('    "/guide/holes": {}')
  expect(out).toContain('    "/releases/[version]": { version: string }')
  expect(out).toContain('    "/users/[org]/[id]": { org: string; id: string }')
  expect(out).not.toMatch(/load|_partial|data|site/)
})

test('href(): the route with its params put in (encoded), under the site base', () => {
  // This package has no generated routes: any path, params optional.
  expect(href('/releases/[version]', { version: '0.8.0' })).toBe('/releases/0.8.0')
  expect(href('/users/[org]/[id]', { org: 'a b', id: 'x/y' })).toBe('/users/a%20b/x%2Fy')
  expect(href('/guide/holes')).toBe('/guide/holes')
})

test('#1347: a catch-all param is a string in routes.d.ts; href() fills it segment by segment', () => {
  const out = routesDeclaration(['src/pages/docs/[...slug].tscl', 'src/pages/blog/[[...path]].tscl', 'src/pages/[lang]/[...rest].tscl'])
  expect(out).toContain('    "/docs/[...slug]": { slug: string }')
  expect(out).toContain('    "/blog/[[...path]]": { path?: string | undefined }') // #1599: an optional catch-all may be left out
  expect(out).toContain('    "/[lang]/[...rest]": { lang: string; rest: string }')
  expect(href('/docs/[...slug]', { slug: 'guide/a b' })).toBe('/docs/guide/a%20b')
  expect(href('/blog/[[...path]]', { path: '2026/x' })).toBe('/blog/2026/x')
  expect(href('/blog/[[...path]]', { path: '' })).toBe('/blog')
  expect(href('/[[...all]]', { all: '' })).toBe('/')
})

test('#1347: href() refuses empty, "." and ".." catch-all segments; the rest stays inside its route', () => {
  for (const bad of ['a/../b', '../x', '/evil.com', 'a//b', '.', '..', 'a/']) {
    expect(() => href('/docs/[...slug]', { slug: bad }), bad).toThrow(`route '/docs/[...slug]': "${bad}" for slug`)
    expect(() => href('/docs/[[...slug]]', { slug: bad }), bad).toThrow(/for slug/)
  }
  expect(() => href('/docs/[...slug]', { slug: '' })).toThrow(/for slug/) // [...slug] needs a segment
  expect(href('/docs/[...slug]', { slug: 'a/b/c' })).toBe('/docs/a/b/c')
  expect(href('/docs/[...slug]', { slug: 'a b/%/?#' })).toBe('/docs/a%20b/%25/%3F%23')
  expect(href('/[...all]', { all: 'evil.com' })).toBe('/evil.com')
})

test("href() refuses '.' and '..' as a param value", () => {
  for (const bad of ['.', '..', '']) expect(() => href('/users/[id]', { id: bad }), bad).toThrow(`route '/users/[id]': "${bad}" for id`)
  expect(href('/users/[id]', { id: '...' })).toBe('/users/...')
  expect(href('/users/[id]', { id: '../x' })).toBe('/users/..%2Fx')
})

test('#1725: each route folder gets a ./$types; one whose folder loses its routes is removed', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { resolve } = await import('node:path')
  const { writeRouteTypes } = await import('../../src/check/route-types.ts')
  const root = mkdtempSync(resolve(tmpdir(), 'cl-1725-'))
  mkdirSync(resolve(root, 'src/pages/blog'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/blog/[slug].tscl'), '<h1>post</h1>\n')
  const types = resolve(root, '.clarusjs/types/src/pages/blog/$types.d.ts')
  expect(writeRouteTypes(root)).toBe(true)
  expect(existsSync(types)).toBe(true)
  expect(writeRouteTypes(root)).toBe(false) // nothing changed
  rmSync(resolve(root, 'src/pages/blog/[slug].tscl'))
  expect(writeRouteTypes(root)).toBe(true)
  expect(existsSync(types)).toBe(false)
})
