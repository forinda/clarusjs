// "This site, explained": the route manifest as stats, and one row per route for the table island.
import { expect, test } from 'vitest'
import { explain, pack, unpack } from '../src/explained.ts'

const route = (initialGzip: number, gzip: number, islands: { component: string; count: number; attach: string }[] = []) => ({ islands, js: { initialGzip, gzip } })
const manifest = {
  routes: {
    '/': route(2048, 4096, [{ component: 'counter', count: 1, attach: 'load' }]),
    '/guide/a': route(0, 0),
    '/guide/b': route(1024, 3072, [{ component: 'copy', count: 3, attach: 'interaction' }]),
    '/reference/x': route(0, 0),
    '/repl': route(10240, 20480, [{ component: 'repl', count: 1, attach: 'load' }]),
  },
}

test('stats: pages, pages that ship no JavaScript on load, island pages, and the heaviest load', () => {
  expect(explain(manifest).stats).toEqual({ pages: 5, noJs: 2, withIslands: 3, heaviest: '10.0 KB' })
})

test('no manifest (outside a build): empty', () => {
  expect(explain(null)).toEqual({ stats: { pages: 0, noJs: 0, withIslands: 0, heaviest: '0.0 KB' }, rows: [] })
})

test('rows for the table island: route, section, islands (text and count), bytes on load and in all', () => {
  expect(explain(manifest).rows.find((r) => r.route === '/guide/b')).toEqual({ route: '/guide/b', section: 'Guide', mode: 'static', measured: true, islands: 'copy ×3 (interaction)', islandCount: 3, load: 1024, all: 3072 })
  expect(explain(manifest).rows.map((r) => r.route)).toEqual(['/', '/guide/a', '/guide/b', '/reference/x', '/repl'])
})

test('#414 review: a server route\'s JavaScript is decided per request, so it is unmeasured, not "none"', () => {
  const m = { routes: { ...manifest.routes, '/playground': { mode: 'server', islands: [], js: { initialGzip: 0, gzip: 0 } } } }
  const { stats, rows } = explain(m)
  expect(stats.noJs).toBe(2) // /guide/a and /reference/x, not /playground
  expect(rows.find((r) => r.route === '/playground')).toMatchObject({ mode: 'server', measured: false })
  expect(rows.find((r) => r.route === '/guide/a')).toMatchObject({ measured: true })
})

test('the table island\'s props: rows packed (each island list once, a row as a tuple) and unpacked to the same rows', () => {
  const m = { routes: { ...manifest.routes, '/guide/c': route(1024, 3072, [{ component: 'copy', count: 3, attach: 'interaction' }]), '/playground': { mode: 'server', islands: [], js: { initialGzip: 0, gzip: 0 } } } }
  const { rows } = explain(m)
  const packed = pack(rows)
  expect(packed.islands).toEqual([['counter', 1], ['none', 0], ['copy ×3 (interaction)', 3], ['repl', 1]]) // once each
  expect(unpack(packed)).toEqual(rows.map(({ mode, ...row }) => row))
})
