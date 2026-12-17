// #925: writeManifest matched each route against every part's pattern inside a find over the parts: cubic, 18 s at
// 1,072 pages. Which parts a route gets must not change: its own page's, else the first pattern in the server's order.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { writeManifest, type RouteParts } from '../../src/vite/manifest.ts'

function dist(): string {
  const dir = mkdtempSync(resolve(tmpdir(), 'clarus-manifest-parts-'))
  mkdirSync(resolve(dir, 'client/.vite'), { recursive: true })
  writeFileSync(resolve(dir, 'client/.vite/manifest.json'), '{}')
  return dir
}
const server = (routes: string[]) => routes.map((route) => ({ route, loader: false }))

test('a route gets its own page parts, else the first pattern in the server order', () => {
  const parts: RouteParts[] = [
    { route: '/blog/[slug]', layouts: ['param'], guards: [] },
    { route: '/blog/featured', layouts: ['own'], guards: ['g'] },
    { route: '/[section]/[slug]', layouts: ['two params'], guards: [] },
  ]
  const { routes } = writeManifest(dist(), [], '/', [], server(['/blog/featured', '/blog/hello', '/docs/intro', '/none']), parts)
  expect(routes['/blog/featured']!.layouts).toEqual(['own'])
  expect(routes['/blog/featured']!.guards).toEqual(['g'])
  expect(routes['/blog/hello']!.layouts).toEqual(['param'])
  expect(routes['/docs/intro']!.layouts).toEqual(['two params'])
  expect(routes['/none']!.layouts).toBeUndefined()
})

test('1,000 routes over 1,000 patterns take a few seconds at most', () => {
  const parts = Array.from({ length: 1000 }, (_, i): RouteParts => ({ route: `/s${i}/[id]`, layouts: [`l${i}`], guards: [] }))
  const routes = Array.from({ length: 1000 }, (_, i) => `/s${i}/x`)
  const start = performance.now()
  const manifest = writeManifest(dist(), [], '/', [], server(routes), parts)
  const ms = performance.now() - start
  expect(manifest.routes['/s999/x']!.layouts).toEqual(['l999'])
  expect(ms).toBeLessThan(3000) // about 0.4 s on a loaded machine; 84 s before
})

test('#1557 review: a catch-all comes after routes with more params, as in the server order', () => {
  const parts: RouteParts[] = [
    { route: '/docs/[...slug]', layouts: ['catch-all'], guards: [] },
    { route: '/docs/[id]/[x]', layouts: ['two params'], guards: ['g'] },
  ]
  const { routes } = writeManifest(dist(), [], '/', [], server(['/docs/a/b', '/docs/a/b/c']), parts)
  expect(routes['/docs/a/b']!.layouts).toEqual(['two params'])
  expect(routes['/docs/a/b']!.guards).toEqual(['g'])
  expect(routes['/docs/a/b/c']!.layouts).toEqual(['catch-all'])
})

test('#1649: a server route records the islands it may ship', () => {
  const ships: Record<string, string[]> = { '/admin/[id]': ['src/components/counter.tscl'], '/plain': [] }
  const { routes } = writeManifest(dist(), [], '/', [], server(['/admin/[id]', '/plain']), [], (route) => ships[route] ?? [])
  expect(routes['/admin/[id]']!.mayShip).toEqual(['src/components/counter.tscl'])
  expect(routes['/plain']!.mayShip).toEqual([])
})

test('#1657 review: a prerendered page keeps its own parts when an endpoint has the same path', () => {
  const dir = dist()
  mkdirSync(resolve(dir, 'client/users/new'), { recursive: true })
  writeFileSync(resolve(dir, 'client/users/new/index.html'), '<!doctype html><p>new</p>')
  const parts: RouteParts[] = [
    { route: '/users/[id]', layouts: ['page layout'], guards: [] },
    { route: '/users/new', layouts: [], guards: ['endpoint guard'], endpoint: true },
  ]
  const { routes } = writeManifest(dir, ['/users/new'], '/', [], [], parts)
  expect(routes['/users/new']!.layouts).toEqual(['page layout'])
  expect(routes['/users/new']!.guards).toBeUndefined()
})
