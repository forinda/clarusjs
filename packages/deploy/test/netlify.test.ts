// #32: netlify() writes server routes as one Netlify Function (Frameworks API) calling the same fetch handler; static
// routes stay files. Built from clarusjs's site-modes fixture (server, client and guarded routes, fragments).
import { cpSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseRoute } from 'clarusjs/plugin'
import clarusjs from 'clarusjs/vite'
import { createBuilder } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import { headersFor, parseHeaders } from '../../clarusjs/src/vite/headers.ts'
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
  expect(fn.config).toEqual({ path: ['/account/:id', '/account/:id/', '/account/:id/index.frag.html', '/account/tally', '/account/tally/', '/account/tally/index.frag.html', '/api/hello', '/api/hello/', '/api/hello/index.frag.html', '/app/vault/__data.json'], preferStatic: true })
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

// #1734: under Vite's base, the function's paths and the static files are both under it. dist/client is published at
// the site's root (its files are base-free), so a rewrite at the end of _redirects maps the base onto it. Emulated
// as Netlify documents its request chain: functions (preferStatic: a file at the path wins), then _redirects (first
// match, a file at the asked path shadows a rewrite), then static files (pretty URLs), then 404.html.
test('#1734: under a base, the function answers at the base and the static files resolve under it', async () => {
  const docs = site({}, 'clarus-netlify-base-')
  cpSync(resolve(import.meta.dirname, '../../clarusjs/test/fixtures/site-modes/src'), resolve(docs, 'src'), { recursive: true })
  await (await createBuilder({ root: docs, base: '/docs/', configFile: false, customLogger: quiet, plugins: [
    clarusjs({ routes: { '/account/*': 'server', '/app/*': 'client' }, redirects: { '/old': '/spacing' }, collapseWhitespace: false, headers: { '/*': { 'X-Frame-Options': 'DENY' }, '/spacing': { 'X-Page': 'spacing' } } }),
    netlify(),
  ] })).buildApp()
  const out = resolve(docs, 'dist/client')
  const fn = await import(`${pathToFileURL(resolve(docs, '.netlify/v1/functions/clarusjs-server.mjs')).href}?t=${Date.now()}`)
  expect(fn.config.path).toEqual(['/docs/account/:id', '/docs/account/:id/', '/docs/account/tally', '/docs/account/tally/', '/docs/api/hello', '/docs/api/hello/', '/docs/app/vault/__data.json'])
  const pattern = (p: string) => new RegExp(`^${p.replace(/:\w+\+/g, '.+').replace(/:\w+\*/g, '.*').replace(/:\w+/g, '[^/]+')}$`)
  const file = (path: string) => [path, `${path}.html`, `${path.replace(/\/$/, '')}/index.html`].map((f) => resolve(out, `.${f}`)).find((f) => existsSync(f) && statSync(f).isFile())
  const rules = readFileSync(resolve(out, '_redirects'), 'utf8').split('\n').filter((l) => l.startsWith('/')).map((l) => l.split(/\s+/))
  const fetchAt = async (path: string): Promise<{ status: number; body: string; location?: string }> => {
    if (!file(path) && fn.config.path.some((p: string) => pattern(p).test(path))) {
      const res = await fn.default(new Request(`https://site.example${path}`, { headers: { 'user-agent': 'netlify/1' } }))
      return { status: res.status, body: await res.text() }
    }
    for (const [from, to, status] of rules) {
      const splat = from!.endsWith('/*') ? path.match(new RegExp(`^${from!.slice(0, -2)}/(.*)$`)) : null
      if (path.replace(/\/$/, '') !== from!.replace(/\/$/, '') && !splat) continue
      if (status === '301') return { status: 301, body: '', location: to }
      if (file(path)) break // shadowing
      return { ...(await fetchAt(splat ? to!.replace(':splat', splat[1]!) : to!)) }
    }
    const found = file(path)
    return found ? { status: 200, body: readFileSync(found, 'utf8') } : { status: 404, body: '' }
  }
  const home = await fetchAt('/docs')
  expect(home.status).toBe(200)
  expect(home.body).toBe(readFileSync(resolve(out, 'index.html'), 'utf8'))
  expect((await fetchAt('/docs/')).status).toBe(200)
  expect((await fetchAt('/docs/spacing')).body).toBe(readFileSync(resolve(out, 'spacing/index.html'), 'utf8'))
  expect((await fetchAt('/docs/app/one')).status).toBe(200)
  const account = await fetchAt('/docs/account/3')
  expect(account.status).toBe(200)
  expect(unscoped(account.body)).toContain('<p>netlify/1</p>') // the handler saw /account/3
  expect((await fetchAt('/docs/api/hello')).status).toBe(200)
  // The site's redirects still answer 301 (before the base's rewrite), and the moved page's file is reachable too.
  expect(await fetchAt('/docs/old')).toMatchObject({ status: 301, location: '/docs/spacing' })
  expect((await fetchAt('/docs/nope')).status).toBe(404)
  // Every path a file answers at gets the site's headers, once: /docs/x and the base-free /x (dist/client is published
  // at the root). Matched against the path asked, as the rewrite's target may or may not be what Netlify matches.
  const headers = parseHeaders(readFileSync(resolve(out, '_headers'), 'utf8'))
  const asset = readdirSync(resolve(out, 'assets')).find((f) => f.endsWith('.js'))!
  for (const path of ['/docs/spacing', '/spacing', '/docs/', '/']) {
    expect(Object.fromEntries(headersFor(headers, path)), path).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' })
  }
  for (const path of ['/docs/spacing', '/spacing']) expect(headersFor(headers, path).get('x-page'), path).toBe('spacing')
  for (const path of [`/docs/assets/${asset}`, `/assets/${asset}`]) {
    expect(headersFor(headers, path).get('cache-control'), path).toBe('public, max-age=31536000, immutable')
  }
}, 120_000)

// Review: the base is literal text in the function's URLPattern paths, escaped like a route's literal segments.
test('#1734: a base with pattern characters is escaped in the function paths, the root route too', async () => {
  const dir = site({}, 'clarus-netlify-base-chars-')
  cpSync(resolve(import.meta.dirname, '../../clarusjs/test/fixtures/site-modes/src'), resolve(dir, 'src'), { recursive: true })
  await (await createBuilder({ root: dir, base: '/v(2)/', configFile: false, customLogger: quiet, plugins: [
    clarusjs({ routes: { '/': 'server', '/account/*': 'server', '/app/*': 'client' }, collapseWhitespace: false }),
    netlify(),
  ] })).buildApp()
  const fn = await import(`${pathToFileURL(resolve(dir, '.netlify/v1/functions/clarusjs-server.mjs')).href}?t=${Date.now()}`)
  const paths = fn.config.path as string[]
  // The paths themselves, on every Node; URLPattern (Node 23.8+, not Node 22) then checks what they match.
  expect(paths).toEqual(['/v\\(2\\)', '/v\\(2\\)/', '/v\\(2\\)/account/:id', '/v\\(2\\)/account/:id/', '/v\\(2\\)/account/tally', '/v\\(2\\)/account/tally/', '/v\\(2\\)/api/hello', '/v\\(2\\)/api/hello/', '/v\\(2\\)/app/vault/__data.json'])
  if (!('URLPattern' in globalThis)) return
  const matches = (path: string) => paths.some((p) => new URLPattern({ pathname: p }).test({ pathname: path }))
  for (const path of ['/v(2)/account/3', '/v(2)/account/3/', '/v(2)', '/v(2)/']) expect(matches(path), path).toBe(true)
  for (const path of ['/v2/account/3', '/v2', '/v2/']) expect(matches(path), path).toBe(false)
}, 120_000)

// forceRedirects: the build writes a forwarding page at each old path, and Netlify serves a file before a plain 301
// line (shadowing); `301!` makes the redirect win, so visitors and crawlers get one real 301. The site's own lines stay.
test('forceRedirects: the redirects option\'s lines get 301!, under a base too; public/_redirects lines stay as written', async () => {
  for (const base of ['/', '/docs/']) {
    const dir = site({ 'src/pages/index.tscl': '<h1>Home</h1>\n', 'src/pages/new.tscl': '<h1>New</h1>\n', 'public/_redirects': '/mine /new 301\n' }, 'clarus-netlify-force-')
    await (await createBuilder({ root: dir, base, configFile: false, customLogger: quiet, plugins: [
      clarusjs({ redirects: { '/old': '/new', '/away': 'https://example.com/' } }),
      netlify({ forceRedirects: true }),
    ] })).buildApp()
    const p = base.replace(/\/$/, '')
    const lines = readFileSync(resolve(dir, 'dist/client/_redirects'), 'utf8').split('\n')
    expect(lines, base).toContain(`${p}/old ${p}/new 301!`)
    expect(lines, base).toContain(`${p}/away https://example.com/ 301!`)
    expect(lines, base).toContain('/mine /new 301')
    // The forwarding page is still written, for hosts that don't read _redirects.
    expect(readFileSync(resolve(dir, 'dist/client/old/index.html'), 'utf8'), base).toContain('http-equiv="refresh"')
  }
  // Without the option: as before.
  const dir = site({ 'src/pages/index.tscl': '<h1>Home</h1>\n', 'src/pages/new.tscl': '<h1>New</h1>\n' }, 'clarus-netlify-plain-')
  await (await createBuilder({ root: dir, configFile: false, customLogger: quiet, plugins: [clarusjs({ redirects: { '/old': '/new' } }), netlify()] })).buildApp()
  expect(readFileSync(resolve(dir, 'dist/client/_redirects'), 'utf8')).toContain('/old /new 301\n')
}, 120_000)

test('a server-rendered 404 page answers unknown paths: the function at /*, static files first, _redirects kept', async () => {
  const app = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/about.tscl': '<h1>About</h1>',
    'src/pages/404.tscl': '<h1>Lost: {{ "server" }}</h1>',
    // A static route: only its entries are pages, so the function never renders another (a draft entries() left out)
    'src/pages/posts/[slug].tscl': '@input slug: string\n<h1>Post {{ slug }}</h1>',
    'src/pages/posts/[slug].load.ts': "export const entries = () => { globalThis.__clEntriesRan = (globalThis.__clEntriesRan ?? 0) + 1; return [{ slug: 'hello' }] }\nexport const load = ({ params }) => ({ slug: params.slug })",
  }, 'clarus-netlify-404-')
  await (await createBuilder({ root: app, configFile: false, customLogger: quiet, plugins: [
    clarusjs({ routes: { '/*': 'static', '/404': 'server' }, redirects: { '/old': '/about' } }),
    netlify(),
  ] })).buildApp()
  const fn = await import(`${pathToFileURL(resolve(app, '.netlify/v1/functions/clarusjs-server.mjs')).href}?t=${Date.now()}`)
  expect(fn.config.path).toContain('/*')
  expect(fn.config.preferStatic).toBe(true) // /about is still the file
  expect(fn.config.excludedPath).toEqual(['/old']) // its _redirects rule still answers
  const res = await fn.default(new Request('https://site.example/nope'))
  expect(res.status).toBe(404)
  expect(unscoped(await res.text())).toContain('<h1>Lost: server</h1>')
  delete (globalThis as { __clEntriesRan?: number }).__clEntriesRan // the build's prerender ran it
  const draft = await fn.default(new Request('https://site.example/posts/draft'))
  expect(draft.status).toBe(404)
  expect((globalThis as { __clEntriesRan?: number }).__clEntriesRan, 'a static route\'s entries() ran at request time').toBeUndefined()
  expect(await draft.text()).not.toContain('Post draft')
}, 120_000)

// #1836 review: a conditional _redirects rule (Country=us) only applies to some requests, so a server route's path
// isn't excluded from the function for it; a path no server route serves still is, so its rule answers.
test('a server-rendered 404 page: _redirects rules on a server route\'s path never exclude the function', async () => {
  const app = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/404.tscl': '<h1>Lost</h1>',
    'src/pages/hello.tscl': '<h1>Hello {{ "server" }}</h1>',
    'src/pages/posts/[slug].tscl': '@input slug: string\n<h1>Post {{ slug }}</h1>',
    'src/pages/posts/[slug].load.ts': 'export const load = ({ params }) => ({ slug: params.slug })',
    // Splats and placeholders are patterns: one that can match a server route's path keeps the function there
    'public/_redirects': [
      '/hello /us 302 Country=us', '/posts/* /us 302 Country=us', '/posts/:id/edit /e 302', '/:any /fr 302 Language=fr', '/* /x 302 Role=admin',
      '/gone /  301', '/old/* /new/:splat 301', '/hello/:x /h 301',
    ].join('\n'),
  }, 'clarus-netlify-404-cond-')
  await (await createBuilder({ root: app, configFile: false, customLogger: quiet, plugins: [
    clarusjs({ routes: { '/*': 'static', '/404': 'server', '/hello': 'server', '/posts/*': 'server' } }),
    netlify(),
  ] })).buildApp()
  const fn = await import(`${pathToFileURL(resolve(app, '.netlify/v1/functions/clarusjs-server.mjs')).href}?t=${Date.now()}`)
  expect(fn.config.excludedPath).toEqual(['/posts/:id/edit', '/gone', '/old/*', '/hello/:x']) // /posts/[slug] is one segment deep
}, 120_000)
