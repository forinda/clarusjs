// Plugins (experimental): an ordinary Vite plugin with a `clarusjs` key; its setup runs in vite.config order and can
// register a deployment adapter, which the build calls in two phases.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer, type Plugin } from 'vite'
import Module from 'node:module'
import { expect, onTestFinished, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import type { ClarusOptions } from '../../src/vite/options.ts'
import { definePlugin, parseRoute, setupPlugins, type PluginContext, type SiteBuild } from '../../src/plugin.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-plugins-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const pages = {
  'src/pages/index.tscl': '<h1>Home</h1>',
  'src/pages/docs/[...slug].tscl': '@input slug: string\n<h1>{{ slug }}</h1>',
}

test('parseRoute: a route as its file names it, segment by segment', () => {
  expect(parseRoute('/docs/[id]/[[...rest]]')).toEqual({ path: '/docs/[id]/[[...rest]]', segments: [
    { text: '' }, { text: 'docs' }, { text: '[id]', param: { key: 'id', rest: 0 } }, { text: '[[...rest]]', param: { key: 'rest', rest: 2 } },
  ] })
})

test('the build pipeline: pages hooks, then finalize (CSP, headers, secret check, precompression), then package hooks, in plugins order', async () => {
  const root = site(pages)
  const seen: { step: string; build: SiteBuild; ctx?: PluginContext }[] = []
  const order: string[] = []
  const adapter = definePlugin({
    name: 'test-adapter',
    clarusjs: {
      setup(ctx) {
        order.push('adapter')
        ctx.adapter({
          id: 'test-adapter',
          hostFiles: ['_host.json'],
          pages(build) { seen.push({ step: 'adapter pages', build, ctx }); build.writeFile('from-pages.html', '<p>pages</p>'.repeat(200)) },
          package(build) { seen.push({ step: 'adapter package', build }); build.writeFile('_host.json', JSON.stringify({ headers: build.readHeaders().length })) },
        })
      },
    },
  })
  const other = definePlugin({ name: 'other', clarusjs: { setup(ctx) {
    order.push('other')
    ctx.hook('pages', (build) => { seen.push({ step: 'other pages', build }) })
    ctx.hook('package', (build) => { seen.push({ step: 'other package', build }) })
  } } })
  await (await createBuilder({ root, base: '/docs-site/', configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/docs/*': 'server' }, compress: true, fragments: true }), [adapter, Promise.resolve(other)]] })).buildApp()
  expect(order).toEqual(['adapter', 'other'])
  expect(seen.map((s) => s.step)).toEqual(['adapter pages', 'other pages', 'adapter package', 'other package'])
  const [{ build, ctx }] = seen
  expect(ctx).toMatchObject({ root, command: 'build', mode: 'production' })
  // Native paths, from Vite's root: the real path (a Windows runner's temp dir is a short name, RUNNER~1, before that).
  const real = realpathSync.native(root)
  expect(build).toMatchObject({ root: real, client: resolve(real, 'dist/client'), base: '/docs-site/', fragments: true })
  expect(build.server.entry).toBe(resolve(real, 'dist/server/index.mjs'))
  expect(build.server.dir).toBe(resolve(real, 'dist/server'))
  expect(build.serverRoutes).toEqual([parseRoute('/docs/[...slug]')])
  expect(seen[2]!.build.headersCode()).toContain('function withHeaders(response, path)')
  // In package, _headers is final: the build's own rules (long caching for hashed assets…) are there
  expect(JSON.parse(readFileSync(resolve(root, 'dist/client/_host.json'), 'utf8')).headers).toBeGreaterThan(0)
  // pages output is precompressed with the site; a declared host file written in package isn't
  expect(existsSync(resolve(root, 'dist/client/from-pages.html.br'))).toBe(true)
  expect(existsSync(resolve(root, 'dist/client/_host.json.br'))).toBe(false)
}, 120_000)

test("headers are final only after the pages step: reading them in pages is an error", async () => {
  const root = site(pages)
  const early = definePlugin({ name: 'early', clarusjs: { setup(ctx) { ctx.hook('pages', (build) => { build.readHeaders() }) } } })
  await expect(async () => (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/docs/*': 'server' } }), early] })).buildApp())
    .rejects.toThrow("clarusjs: early: readHeaders() in the pages step: _headers is written after it; read it in package")
}, 120_000)

test('a page added in the pages step gets its inline script into the CSP', async () => {
  const root = site(pages)
  const script = "console.log('added')"
  const adder = definePlugin({ name: 'adder', clarusjs: { setup(ctx) { ctx.hook('pages', (build) => { build.writeFile('added/index.html', `<!doctype html><title>x</title><script>${script}</script>`) }) } } })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/docs/*': 'server' }, csp: {} }), adder] })).buildApp()
  const hash = `'sha256-${createHash('sha256').update(script).digest('base64')}'`
  expect(readFileSync(resolve(root, 'dist/client/_headers'), 'utf8')).toContain(hash)
}, 120_000)

test('the seal: a package step that changes dist/client after it was checked fails the build, naming the plugin', async () => {
  const root = site(pages)
  const late = definePlugin({ name: 'late', clarusjs: { setup(ctx) { ctx.hook('package', (build) => { build.writeFile('index.html', '<p>changed</p>') }) } } })
  await expect(async () => (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/docs/*': 'server' } }), late] })).buildApp())
    .rejects.toThrow('clarusjs: late changed dist/client after the build checked it: index.html. Write site files in the pages step; an adapter declares its host files (hostFiles)')
}, 120_000)

test("the seal: a declared host file is secret-checked too", async () => {
  const root = site(pages)
  process.env.SEAL_TEST_SECRET = 'sk_live_0123456789abcdef'
  onTestFinished(() => { delete process.env.SEAL_TEST_SECRET })
  const leaky = definePlugin({ name: 'leaky', clarusjs: { setup(ctx) { ctx.adapter({ id: 'leaky', hostFiles: ['_worker.js/'], package(build) { build.writeFile('_worker.js/index.js', `const key = '${process.env.SEAL_TEST_SECRET}'`) } }) } } })
  await expect(async () => (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/docs/*': 'server' } }), leaky] })).buildApp())
    .rejects.toThrow('clarusjs: a secret is in the built site, readable by any visitor: SEAL_TEST_SECRET (_worker.js/index.js)')
}, 120_000)

test('writeFlatPages copies each page to <path>.html', async () => {
  const root = site({ ...pages, 'src/pages/about.tscl': '<h1>About</h1>' })
  const adapter = definePlugin({ name: 'flat', clarusjs: { setup(ctx) { ctx.adapter({ id: 'flat', pages(build) { build.writeFlatPages() } }) } } })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/docs/*': 'server' } }), adapter] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/about.html'), 'utf8')).toContain('About')
}, 120_000)

test('two adapters in one build: an error naming both', async () => {
  const root = site(pages)
  const one = (id: string) => definePlugin({ name: id, clarusjs: { setup(ctx) { ctx.adapter({ id }) } } })
  await expect(async () => (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs(), one('a/one'), one('b/two')] })).buildApp())
    .rejects.toThrow('clarusjs: two deployment adapters, a/one and b/two: keep one')
})

test('ssrNoExternal bundles every dependency into the server', async () => {
  const root = site(pages)
  const adapter = definePlugin({ name: 'bundled', clarusjs: { setup(ctx) { ctx.adapter({ id: 'bundled', ssrNoExternal: true }) } } })
  let noExternal: unknown
  const spy: Plugin = { name: 'spy', configResolved(config) { if (config.build.ssr) noExternal ??= config.ssr.noExternal } }
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/docs/*': 'server' } }), adapter, spy] })).buildApp()
  expect(noExternal).toBe(true)
}, 120_000)

// The `adapter` option (deprecated): the same adapter, from @clarusjs/deploy installed in the app.
const stub = (name: string) => ({
  'node_modules/@clarusjs/deploy/package.json': JSON.stringify({ name: '@clarusjs/deploy', type: 'module', exports: { [`./${name}`]: `./${name}.js` } }),
  [`node_modules/@clarusjs/deploy/${name}.js`]: `export default () => ({ name: 'stub', clarusjs: { setup(ctx) { ctx.adapter({ id: '@clarusjs/deploy/${name}', pages(build) { build.writeFile('stub.txt', '${name}') } }) } } })`,
})

test("adapter: 'netlify' (deprecated) loads @clarusjs/deploy/netlify, with a warning naming the replacement", async () => {
  const root = site({ ...pages, ...stub('netlify') })
  const warned: string[] = []
  await (await createBuilder({ root, configFile: false, customLogger: { ...quiet, warn: (m: string) => warned.push(m) }, plugins: [clarusjs({ adapter: 'netlify', routes: { '/docs/*': 'server' } })] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/stub.txt'), 'utf8')).toBe('netlify')
  expect(warned).toContain("clarusjs: the adapter option is deprecated: import netlify from '@clarusjs/deploy/netlify' and add netlify() to plugins (clarusjs migrate --write does it)")
}, 120_000)

test("adapter: 'vercel' without @clarusjs/deploy installed: an error with the install line", async () => {
  const root = site(pages)
  // pnpm's scripts set NODE_PATH to the workspace's hoisted packages, where @clarusjs/deploy is: not an app's view.
  const saved = process.env.NODE_PATH
  delete process.env.NODE_PATH
  ;(Module as unknown as { _initPaths(): void })._initPaths()
  onTestFinished(() => { process.env.NODE_PATH = saved; (Module as unknown as { _initPaths(): void })._initPaths() })
  await expect(async () => (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ adapter: 'vercel', routes: { '/docs/*': 'server' } })] })).buildApp())
    .rejects.toThrow("clarusjs: adapter 'vercel' is now in @clarusjs/deploy: install it (pnpm add -D @clarusjs/deploy), then import vercel from '@clarusjs/deploy/vercel' and add vercel() to plugins")
})

test('setup: an unknown step is an error, naming the plugin and the steps', async () => {
  const typo = definePlugin({ name: 'typo', clarusjs: { setup(ctx) { ctx.hook('page' as 'pages', () => {}) } } })
  await expect(setupPlugins([typo], { root: '/', command: 'build', mode: 'production' }, {}))
    .rejects.toThrow("clarusjs: typo: unknown step 'page': use 'config', 'pages' or 'package'")
})

test('setup: hook() and adapter() after setup finished are errors', async () => {
  let saved: PluginContext | undefined
  const late = definePlugin({ name: 'late', clarusjs: { setup(ctx) { saved = ctx } } })
  await setupPlugins([late], { root: '/', command: 'build', mode: 'production' }, {})
  expect(() => saved!.hook('pages', () => {})).toThrow('clarusjs: late: hook() after setup finished: call it in setup')
  expect(() => saved!.adapter({ id: 'x' })).toThrow('clarusjs: late: adapter() after setup finished')
})

test("setup: runs in Vite's order (enforce pre, then normal, then post) and skips plugins whose apply excludes the command", async () => {
  const order: string[] = []
  const mk = (name: string, extra: object = {}) => ({ name, ...extra, clarusjs: { setup() { order.push(name) } } })
  await setupPlugins([mk('post', { enforce: 'post' }), mk('a'), [mk('pre', { enforce: 'pre' }), mk('serve-only', { apply: 'serve' })], mk('fn', { apply: (_: unknown, env: { command: string }) => env.command === 'build' })],
    { root: '/', command: 'build', mode: 'production' }, {})
  expect(order).toEqual(['pre', 'a', 'fn', 'post'])
})

test('extend: a key plugins may not set is an error naming the plugin and the keys they may', async () => {
  const p = definePlugin({ name: 'p', clarusjs: { setup(ctx) { ctx.extend({ compress: true } as never) } } })
  await expect(setupPlugins([p], { root: '/', command: 'build', mode: 'production' }, {}))
    .rejects.toThrow("clarusjs: p: extend() can't set compress: plugins add to components, sources, lintRules, layouts, redirects, headers, csp, head, env, routes")
})

test("extend: a plugin's routes, redirects and page source reach the build; the config hook sees the merged options, frozen; clarusjs()'s argument is unchanged", async () => {
  const root = site({ ...pages, 'src/pages/about.md': 'About us' })
  let seen: Readonly<ClarusOptions> | undefined
  const p = definePlugin({ name: 'clarusjs-p', clarusjs: { setup(ctx) {
    ctx.extend({ routes: { '/docs/*': 'server' }, redirects: { '/old': '/' }, sources: [{ extension: '.md', toTscl: (code) => `<p>${code}</p>` }] })
    ctx.hook('config', (options) => { seen = options })
  } } })
  const app: ClarusOptions = { redirects: { '/gone': '/' } }
  const before = JSON.stringify(app)
  // Without the plugin's route, the catch-all page couldn't build (a static catch-all needs its paths)
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs(app), p] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/about/index.html'), 'utf8')).toMatch(/<p[^>]*>About us<\/p>/)
  expect(readFileSync(resolve(root, 'dist/client/_redirects'), 'utf8')).toMatch(/\/old\s+\/\s+301[\s\S]*\/gone|\/gone[\s\S]*\/old/)
  expect(seen!.routes).toEqual({ '/docs/*': 'server' })
  expect(seen!.redirects).toEqual({ '/gone': '/', '/old': '/' })
  expect(() => { (seen!.redirects as Record<string, string>)['/x'] = '/' }).toThrow(TypeError)
  expect(JSON.stringify(app)).toBe(before)
}, 120_000)

test('extend: the config hook runs in dev too, once', async () => {
  const root = site(pages)
  const calls: string[] = []
  const p = definePlugin({ name: 'clarusjs-p', clarusjs: { setup(ctx) { ctx.extend({ routes: { '/docs/*': 'server' } }); ctx.hook('config', (o) => { calls.push(ctx.command + ' ' + Object.keys(o.routes ?? {}).join()) }) } } })
  const server = await createServer({ root, configFile: false, customLogger: quiet, server: { middlewareMode: true }, plugins: [clarusjs(), p] })
  onTestFinished(() => server.close())
  expect(calls).toEqual(['serve /docs/*'])
}, 120_000)

test('extend: an image plugin brings its component library; a page uses <img-picture> without @import', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>\n<img-picture src="/cat.png" />',
    'node_modules/fixture-images/package.json': JSON.stringify({ name: 'fixture-images', exports: { './*': './src/*' }, clarusjs: { components: './src', prefix: 'img' } }),
    'node_modules/fixture-images/src/picture.tscl': '@input src: string\n<img [src]="src" alt="" loading="lazy" decoding="async" />',
  })
  const images = definePlugin({ name: 'clarusjs-images', clarusjs: { setup(ctx) {
    ctx.extend({ components: { libraries: ['fixture-images'] }, headers: { '/img/*': { 'Cache-Control': 'public, max-age=86400' } } })
  } } })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs(), images] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toMatch(/<img[^>]*src="\/cat\.png"[^>]*loading="lazy"/)
  expect(readFileSync(resolve(root, 'dist/client/_headers'), 'utf8')).toMatch(/\/img\/\*\n\s+Cache-Control: public, max-age=86400/)
}, 120_000)

test("review: apply() gets Vite's whole config env (isPreview, isSsrBuild), as Vite gives it", async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-apply-'))
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/index.tscl'), '<p>hi</p>')
  let ran = false
  const p = { name: 'clarusjs-dev-only', apply: (_: unknown, env: { isPreview?: boolean }) => env.isPreview === false, clarusjs: { setup() { ran = true } } }
  const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  const server = await createServer({ root, configFile: false, customLogger: quiet, server: { middlewareMode: true }, plugins: [clarusjs(), p as never] })
  onTestFinished(() => server.close())
  expect(ran).toBe(true)
}, 60_000)

test('review: flat copies are written after every pages hook, so a later hook\'s change reaches them', async () => {
  const root = site({ ...pages, 'src/pages/about.tscl': '<h1>About</h1>' })
  const adapter = definePlugin({ name: 'flat', clarusjs: { setup(ctx) { ctx.adapter({ id: 'flat', pages(build) { build.writeFlatPages() } }) } } })
  const later = definePlugin({ name: 'clarusjs-later', clarusjs: { setup(ctx) { ctx.hook('pages', (b) => {
    const file = resolve(b.client, 'about/index.html')
    writeFileSync(file, readFileSync(file, 'utf8').replace('About', 'About, changed'))
  }) } } })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/docs/*': 'server' } }), adapter, later] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/about.html'), 'utf8')).toContain('About, changed')
}, 120_000)

test('review: a page a pages hook writes (<path>/index.html) is a page: links to it pass, the sitemap lists it', async () => {
  const root = site({ ...pages, 'src/pages/index.tscl': '<a href="/added">added</a>' })
  const gen = definePlugin({ name: 'clarusjs-gen', clarusjs: { setup(ctx) { ctx.hook('pages', (b) => b.writeFile('added/index.html', '<!doctype html><html><head><title>Added</title></head><body><h1>Added</h1></body></html>')) } } })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/docs/*': 'server' }, site: { url: 'https://x.test' } }), gen] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/sitemap.xml'), 'utf8')).toContain('https://x.test/added')
}, 120_000)

test('devtools.panel: recorded with its plugin; a url off the dev server, a bad id or one two plugins use is an error', async () => {
  const panel = (name: string, p: Parameters<PluginContext['devtools']['panel']>[0]) => definePlugin({ name, clarusjs: { setup(ctx) { ctx.devtools.panel(p) } } })
  const state: Parameters<typeof setupPlugins>[2] = {}
  await setupPlugins([panel('clarusjs-db', { id: 'db', title: 'Database', icon: 'ph:database', url: '/__db/' })], { root: '/', command: 'serve', mode: 'development' }, state)
  expect(state.panels).toEqual([{ owner: 'clarusjs-db', id: 'db', title: 'Database', icon: 'ph:database', url: '/__db/' }])
  const serve = { root: '/', command: 'serve' as const, mode: 'development' }
  for (const url of ['https://evil.example/', '//evil.example/', '/\\evil.example/', '/\t/evil.example/', '/\n/evil.example/', 'javascript:alert(1)', '__db/']) {
    await expect(setupPlugins([panel('clarusjs-db', { id: 'db', title: 'Database', url })], serve, {})).rejects.toThrow(`clarusjs: clarusjs-db: devtools.panel() url '${url}' must be a path on the dev server, starting with /`)
  }
  await expect(setupPlugins([panel('clarusjs-db', { id: 'my db', title: 'Database', url: '/__db/' })], serve, {})).rejects.toThrow("clarusjs: clarusjs-db: devtools.panel() id 'my db': use letters, digits, - and _")
  await expect(setupPlugins([panel('clarusjs-a', { id: 'db', title: 'A', url: '/__a/' }), panel('clarusjs-b', { id: 'db', title: 'B', url: '/__b/' })], serve, {}))
    .rejects.toThrow("clarusjs: clarusjs-a and clarusjs-b both add the devtools panel 'db'")
})
