// #472/#457: which guards cover each page, as `clarusjs explain` lists them (outer first): the same files the handler
// runs, x.tscl counted inside x/, and +guard.js like +guard.ts.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { routeParts, type Files } from '../../src/vite/graph.ts'

test('each page lists the guards over it, outer first', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-route-parts-'))
  const pages = ['src/pages/index.tscl', 'src/pages/billing.tscl', 'src/pages/billing/invoices.tscl', 'src/pages/ops/index.tscl', 'src/pages/open.tscl']
  for (const path of [...pages, 'src/pages/+guard.ts', 'src/pages/billing/+guard.ts', 'src/pages/ops/+guard.js']) {
    mkdirSync(resolve(root, path, '..'), { recursive: true })
    writeFileSync(resolve(root, path), path.endsWith('.tscl') ? '<p>x</p>\n' : 'export function guard() {}\n')
  }
  const files = { pages: () => pages.map((p) => resolve(root, p)), layouts: () => [], names: () => undefined, read: (f: string) => readFileSync(f, 'utf8') } as unknown as Files
  const guards = Object.fromEntries(routeParts(root, files).map((r) => [r.route, r.guards]))
  expect(guards).toEqual({
    '/': ['src/pages/+guard.ts'],
    '/billing': ['src/pages/+guard.ts', 'src/pages/billing/+guard.ts'],
    '/billing/invoices': ['src/pages/+guard.ts', 'src/pages/billing/+guard.ts'],
    '/ops': ['src/pages/+guard.ts', 'src/pages/ops/+guard.js'],
    '/open': ['src/pages/+guard.ts'],
  })
})

test('#1649: an endpoint lists the guards the handler runs for it, and no layouts', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-route-parts-'))
  for (const path of ['src/pages/index.tscl', 'src/pages/api/items.ts', 'src/pages/+guard.ts', 'src/pages/api/+guard.ts']) {
    mkdirSync(resolve(root, path, '..'), { recursive: true })
    writeFileSync(resolve(root, path), path.endsWith('.tscl') ? '<p>x</p>\n' : 'export const GET = () => new Response()\n')
  }
  const files = { pages: () => [resolve(root, 'src/pages/index.tscl')], layouts: () => [], names: () => undefined, read: (f: string) => readFileSync(f, 'utf8') } as unknown as Files
  const parts = routeParts(root, files, ['src/pages/api/items.ts'])
  expect(parts.find((p) => p.route === '/api/items')).toEqual({ route: '/api/items', layouts: [], guards: ['src/pages/+guard.ts', 'src/pages/api/+guard.ts'], endpoint: true })
})
