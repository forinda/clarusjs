// #659: paths that start with the base itself (base /about/, route /about) can't be told from links under the base.
import { expect, test } from 'vitest'
import { baseClashes } from '../../src/vite/base-clash.ts'

test('routes and public files that start with the base are named; others, and a base of /, are not', () => {
  expect(baseClashes('/about/', ['/', '/about', '/about/team', '/aboutus'], [])).toEqual([
    'route /about starts with the base /about/',
    'route /about/team starts with the base /about/',
  ])
  expect(baseClashes('/docs/', [], ['/docs/logo.png', '/favicon.svg'])).toEqual(['public file /docs/logo.png starts with the base /docs/'])
  expect(baseClashes('/', ['/about'], ['/about/x.png'])).toEqual([])
  expect(baseClashes('https://cdn.example.com/', ['/about'], [])).toEqual([]) // a CDN base: page links stay at the root
})

test('a route whose first segment is a parameter may start with the base, for one of its values', () => {
  expect(baseClashes('/en/', ['/[lang]/guide', '/[...rest]', '/blog/[slug]'], [])).toEqual([
    'route /[lang]/guide starts with the base /en/ when lang is "en"',
    'route /[...rest] starts with the base /en/ when rest starts with "en"',
  ])
})

test('a base of several segments is matched whole', () => {
  expect(baseClashes('/a/b/', ['/a', '/a/b', '/a/b/c', '/a/bc'], [])).toEqual([
    'route /a/b starts with the base /a/b/',
    'route /a/b/c starts with the base /a/b/',
  ])
})

test('a redirect\'s old path is named as a redirect, not a route', () => {
  expect(baseClashes('/docs/', ['/guide'], [], ['/docs/old', '/old'])).toEqual(['redirect from /docs/old starts with the base /docs/'])
})

test('review: parameters anywhere across a base of several segments, matched segment by segment', () => {
  expect(baseClashes('/en/guide/', ['/[lang]/[section]', '/en/[section]', '/[lang]/guide/x', '/en/other', '/[lang]', '/[...rest]'], [])).toEqual([
    'route /[lang]/[section] starts with the base /en/guide/ when lang is "en" and section is "guide"',
    'route /en/[section] starts with the base /en/guide/ when section is "guide"',
    'route /[lang]/guide/x starts with the base /en/guide/ when lang is "en"',
    'route /[...rest] starts with the base /en/guide/ when rest starts with "en/guide"',
  ])
})

test('a public file under a guarded folder is named: it is served before any route, so the guard never sees it', async () => {
  const { publicUnderGuards } = await import('../../src/vite/base-clash.ts')
  const guards = ['src/pages/+guard.ts', 'src/pages/members/+guard.ts', 'src/pages/shop/admin/+guard.mjs']
  const files = ['/favicon.svg', '/members/report.pdf', '/members.css', '/shop/admin/x/y.json', '/shop/logo.png']
  // The site-wide guard is left out: every public file would be under it, and that is what public/ is for.
  expect(publicUnderGuards(files, guards)).toEqual(['/members/report.pdf (members/+guard.ts)', '/shop/admin/x/y.json (shop/admin/+guard.mjs)'])
})

test('a public file at exactly a guarded folder\'s path is named too (an extensionless public/members)', async () => {
  const { publicUnderGuards } = await import('../../src/vite/base-clash.ts')
  expect(publicUnderGuards(['/members', '/membership'], ['src/pages/members/+guard.ts'])).toEqual(['/members (members/+guard.ts)'])
})

test('#847·3: a guard in a route group guards its folder\'s URLs, group left out; one at a group\'s top, its pages\' URLs', async () => {
  const { publicUnderGuards } = await import('../../src/vite/base-clash.ts')
  const guards = ['src/pages/(app)/members/+guard.ts', 'src/pages/(shop)/+guard.ts']
  const routes = ['src/pages/(shop)/cart.tscl', 'src/pages/(shop)/orders/[id].tscl', 'src/pages/(shop)/+layout.tscl', 'src/pages/about.tscl']
  const files = ['/members/a.pdf', '/cart', '/orders/1.json', '/orders.css', '/about/x.png', '/(app)/members/b.pdf']
  expect(publicUnderGuards(files, guards, undefined, routes)).toEqual(['/members/a.pdf ((app)/members/+guard.ts)', '/cart ((shop)/+guard.ts)', '/orders/1.json ((shop)/+guard.ts)'])
})

test('#1347: [[...rest]] clashes like [...rest]; a bracketed literal (v[2]) is not a param, as in the router', () => {
  expect(baseClashes('/en/', ['/[[...all]]', '/x[1]/a'], [])).toEqual(['route /[[...all]] starts with the base /en/ when all starts with "en"'])
  expect(baseClashes('/[a-b]/', ['/[a-b]/x'], [])).toEqual(['route /[a-b]/x starts with the base /[a-b]/'])
  expect(baseClashes('/en/', ['/[a-b]'], [])).toEqual([])
})

test('#1791 review: a guarded group page covers what is served under its URL: its __data.json, its fragment', async () => {
  const { publicUnderGuards } = await import('../../src/vite/base-clash.ts')
  const found = publicUnderGuards(['/feed/__data.json', '/feed/index.frag.html', '/feeds.json'], ['src/pages/(app)/+guard.ts'], undefined, ['src/pages/(app)/feed.tscl'])
  expect(found).toEqual(['/feed/__data.json ((app)/+guard.ts)', '/feed/index.frag.html ((app)/+guard.ts)'])
})

test('#1791 review: only real route files count; a colocated catalog.json is neither page nor endpoint', async () => {
  const { checkPublicGuards } = await import('../../src/vite/base-clash.ts')
  const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const root = mkdtempSync(join(tmpdir(), 'cl-guard-'))
  mkdirSync(join(root, 'src/pages/(shop)'), { recursive: true })
  mkdirSync(join(root, 'public'))
  writeFileSync(join(root, 'src/pages/(shop)/+guard.ts'), '')
  writeFileSync(join(root, 'src/pages/(shop)/catalog.json'), '{}')
  writeFileSync(join(root, 'src/pages/(shop)/orders.ts'), '')
  writeFileSync(join(root, 'public/catalog'), '')
  expect(() => checkPublicGuards(root, join(root, 'public'))).not.toThrow()
  writeFileSync(join(root, 'public/orders'), '')
  expect(() => checkPublicGuards(root, join(root, 'public'))).toThrow(/\/orders \(\(shop\)\/\+guard\.ts\)/)
  expect(() => checkPublicGuards(root, join(root, 'public'), undefined, ['src/pages/(shop)/catalog.tscl'])).toThrow(/\/catalog \(\(shop\)\/\+guard\.ts\)/)
})
