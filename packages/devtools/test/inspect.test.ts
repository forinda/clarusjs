// The panel's view of the tree (#1653).
import { expect, test } from 'vitest'
import { badgeOf, flatten, nameOf, routeBadge, routeTone, runsOf, show, toneOf, visible, type DevRoute } from '../src/inspect.ts'
import type { TreeNode } from '../src/tree.ts'

const node = (file: string | undefined, children: TreeNode[] = [], island?: TreeNode['island']): TreeNode => ({ kind: island ? 'island' : 'component', file, elements: [], children, island })

test('rows keep page order and depth', () => {
  const tree = [node('a.tscl', [node('b.tscl', [node('c.tscl')]), node('d.tscl')])]
  expect(flatten(tree).map((r) => [r.node.file, r.depth])).toEqual([['a.tscl', 0], ['b.tscl', 1], ['c.tscl', 2], ['d.tscl', 1]])
})

test('names, badges and values read plainly', () => {
  expect(nameOf(node('src/components/card.tscl'))).toBe('card.tscl')
  expect(nameOf(node(undefined))).toBe('unknown component')
  expect(badgeOf(node('x', [], { attach: 'idle', status: 'ready', props: {}, state: undefined, live: undefined }))).toBe('island · idle · ready')
  expect(show({ a: new Map([['k', 1]]), b: new Set([2]), c: 3n, d: undefined })).toBe('{"a":{"k":1},"b":[2],"c":"3n","d":null}')
  expect(show(undefined)).toBe('—')
  expect(show('{raw')).toBe('{raw')
  // #1857 review: state holding itself shows, the loop marked, never throws (page() formats every island)
  const loop: Record<string, unknown> = { n: 1 }
  loop.self = loop
  expect(show({ loop })).toBe('{"loop":{"n":1,"self":"[circular]"}}')
  const shared = { k: 1 }
  expect(show({ a: shared, b: shared })).toBe('{"a":{"k":1},"b":{"k":1}}') // twice, not a loop
  const map = new Map<string, unknown>([['n', 1]])
  map.set('me', map)
  expect(show(map)).toBe('{"n":1,"me":"[circular]"}')
})

const route = (over: Partial<DevRoute>): DevRoute => ({ pattern: '/', kind: 'page', file: 'src/pages/index.tscl', mode: 'static', params: [], layouts: [], guards: [], loaders: { layouts: [] }, mayShip: [], ...over })

test('#1653: a route\'s badge says its kind, mode, loader and methods', () => {
  expect(routeBadge(route({}))).toBe('page · static')
  expect(routeBadge(route({ loaders: { page: 'src/pages/x.load.ts', layouts: [] } }))).toBe('page · static · loader')
  expect(routeBadge(route({ mode: 'server', guards: ['src/pages/+guard.ts'] }))).toBe('page · server · guarded')
  expect(routeBadge(route({ kind: 'endpoint', methods: ['GET', 'POST'] }))).toBe('endpoint · GET, POST')
  expect(routeBadge(route({ kind: 'endpoint' }))).toBe('endpoint · methods unknown')
})

test('#1653: where each part of a route runs, by mode', () => {
  expect(runsOf(route({ loaders: { page: 'a.load.ts', layouts: [] } }))).toEqual(['HTML: rendered at build time', 'load() runs once, at build time, for each path'])
  expect(runsOf(route({ mode: 'server', guards: ['g.ts'], loaders: { page: 'a.load.ts', layouts: ['l.load.ts'] } }))).toEqual(['HTML: rendered on the server, for each request', 'load() runs on the server, for each request', 'layout loaders run on the server, for each request', 'guards run on the server, for each request'])
  expect(runsOf(route({ mode: 'client', loaders: { page: 'a.load.ts', layouts: [] } }))).toEqual(['HTML: rendered in the browser from its data', 'load() runs once, at build time, for each path'])
  expect(runsOf(route({ mode: 'client', guards: ['g.ts'], loaders: { page: 'a.load.ts', layouts: [] } }))).toEqual(['HTML: rendered in the browser from its data', 'load() runs on the server, for each request', 'guards run on the server, for each request'])
  expect(runsOf(route({ kind: 'endpoint' }))).toEqual(['runs on the server, for each request'])
})

test('badge tones: a static component is neutral, an island by its status, a route by its kind', () => {
  const island = (status: 'waiting' | 'ready' | 'error') => node('x', [], { attach: 'idle', status, props: {}, state: undefined, live: undefined })
  expect([toneOf(node('x')), toneOf(island('ready')), toneOf(island('waiting')), toneOf(island('error'))]).toEqual(['neutral', 'accent', 'warning', 'danger'])
  expect([routeTone(route({})), routeTone(route({ mode: 'server' })), routeTone(route({ mode: 'client' })), routeTone(route({ kind: 'endpoint' }))]).toEqual(['neutral', 'accent', 'info', 'success'])
})

test('filter: every word matches, case aside; a match keeps the rows above it in the tree', () => {
  const rows = [
    { text: 'card.tscl static', depth: 0 },
    { text: 'counter.tscl island', depth: 1 },
    { text: 'list.tscl island', depth: 0 },
    { text: 'counter.tscl island', depth: 1 },
    { text: 'deep.tscl static', depth: 2 },
  ]
  expect(visible(rows, '')).toEqual([true, true, true, true, true])
  expect(visible(rows, '  ')).toEqual([true, true, true, true, true])
  expect(visible(rows, 'LIST')).toEqual([false, false, true, false, false])
  expect(visible(rows, 'counter')).toEqual([true, true, true, true, false])
  expect(visible(rows, 'deep')).toEqual([false, false, true, true, true])
  expect(visible(rows, 'island counter')).toEqual([true, true, true, true, false])
  expect(visible(rows, 'island static')).toEqual([false, false, false, false, false])
  // flat lists (routes): depth 0 everywhere
  expect(visible([{ text: '/items/[id] page', depth: 0 }, { text: '/api/ping endpoint GET', depth: 0 }], 'get')).toEqual([false, true])
})

test('byPath: routes by path for reading, numbers compared as numbers (page-4 before page-39), / first', async () => {
  const { byPath } = await import('../src/inspect.ts')
  const patterns = ['/guide/page-39', '/api/ping', '/guide/page-4', '/', '/guide/[slug]', '/Guide/b', '/guide/page-10']
  expect([...patterns].sort(byPath)).toEqual(['/', '/api/ping', '/guide/[slug]', '/Guide/b', '/guide/page-4', '/guide/page-10', '/guide/page-39'])
})
