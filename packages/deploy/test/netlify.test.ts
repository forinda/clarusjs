// #32: netlify() writes server routes as one Netlify Function (Frameworks API) calling the same fetch handler; static
// routes stay files. Built from clarusjs's site-modes fixture (server, client and guarded routes, fragments).
import { cpSync, existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseRoute } from 'clarusjs/plugin'
import clarusjs from 'clarusjs/vite'
import { createBuilder } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import netlify, { netlifyPaths } from '../src/netlify.ts'
import { quiet, site, unscoped } from './helpers.ts'

let root: string
beforeAll(async () => {
  root = site({}, 'clarus-netlify-')
  cpSync(resolve(import.meta.dirname, '../../clarusjs/test/fixtures/site-modes/src'), resolve(root, 'src'), { recursive: true })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [
    clarusjs({ routes: { '/account/*': 'server', '/app/*': 'client' }, fragments: true, collapseWhitespace: false, compress: true }),
    netlify(),
  ] })).buildApp()
}, 120_000)

test('#32: a function that serves the server routes with the same handler', async () => {
  const file = resolve(root, '.netlify/v1/functions/clarusjs-server.mjs')
  expect(existsSync(file)).toBe(true)
  const fn = await import(`${pathToFileURL(file).href}?t=${Date.now()}`)
  // Static routes stay files: Netlify serves them first, and only the server routes reach the function.
  // Endpoints (#95) are server routes too. (Their index.frag.html path is a 404: only pages have fragments.)
  // A guarded client route's data (#1545) is a server route, as a file name.
  expect(fn.config).toEqual({ path: ['/account/:id', '/account/:id/', '/account/:id/index.frag.html', '/api/hello', '/api/hello/', '/api/hello/index.frag.html', '/app/vault/__data.json'], preferStatic: true })
  const res = await fn.default(new Request('https://site.example/account/3', { headers: { 'user-agent': 'netlify/1' } }))
  expect(res.status).toBe(200)
  expect(unscoped(await res.text())).toContain('<p>netlify/1</p>')
})

test('#1026: each page as <path>.html too, so Netlify serves /path (the canonical URL) without a redirect', () => {
  const out = resolve(root, 'dist/client')
  for (const path of ['spacing', 'app', 'app/one', 'blog/hello']) {
    expect(readFileSync(resolve(out, `${path}.html`), 'utf8'), path).toBe(readFileSync(resolve(out, path, 'index.html'), 'utf8'))
  }
  expect(existsSync(resolve(out, '.html'))).toBe(false) // / is index.html only
  // Not a page: a client route's data, a fragment.
  expect(existsSync(resolve(out, 'app/one/__data.json.html'))).toBe(false)
  expect(existsSync(resolve(out, 'spacing/index.frag.html.html'))).toBe(false)
  expect(existsSync(resolve(out, 'spacing/index.frag.html'))).toBe(true)
  // Precompressed like the page it copies.
  expect(existsSync(resolve(out, 'spacing.html.br'))).toBe(existsSync(resolve(out, 'spacing/index.html.br')))
})

test('#32: Netlify paths use URLPattern syntax, with literal text escaped', () => {
  const paths = (route: string) => netlifyPaths(parseRoute(route))
  expect(paths('/')).toEqual(['/'])
  expect(paths('/a/[id]/b')).toEqual(['/a/:id/b', '/a/:id/b/'])
  expect(paths('/x/[$id]')).toEqual(['/x/:p0', '/x/:p0/'])
  expect(paths('/v(2)*')).toEqual(['/v\\(2\\)\\*', '/v\\(2\\)\\*/'])
})

test('review: Netlify parameter names never collide', () => {
  const paths = (route: string) => netlifyPaths(parseRoute(route))
  expect(paths('/[p0]/[$id]')).toEqual(['/:p0/:p1', '/:p0/:p1/'])
  expect(paths('/[$id]/[p0]')).toEqual(['/:p1/:p0', '/:p1/:p0/'])
  expect(paths('/account/[id]')).toEqual(['/account/:id', '/account/:id/'])
})
