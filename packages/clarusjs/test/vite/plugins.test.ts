// Plugins (experimental): an ordinary Vite plugin with a `clarusjs` key; its setup runs in vite.config order and can
// register a deployment adapter, which the build calls in two phases.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, type Plugin } from 'vite'
import Module from 'node:module'
import { expect, onTestFinished, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import { definePlugin, parseRoute, type AdapterBuild, type PluginContext } from '../../src/plugin.ts'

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

test('a plugin registers an adapter: pages() runs before precompression, write() after, with the build described', async () => {
  const root = site(pages)
  const seen: { phase: string; build: AdapterBuild; ctx?: PluginContext }[] = []
  const order: string[] = []
  const adapter = definePlugin({
    name: 'test-adapter',
    clarusjs: {
      setup(ctx) {
        order.push('adapter')
        ctx.adapter({
          id: 'test-adapter',
          pages(build) { seen.push({ phase: 'pages', build, ctx }); build.writeFile('from-pages.html', '<p>pages</p>'.repeat(200)) },
          write(build) { seen.push({ phase: 'write', build }); build.writeFile('from-write.html', '<p>write</p>'.repeat(200)) },
        })
      },
    },
  })
  const other: Plugin = { name: 'other', clarusjs: { setup() { order.push('other') } } } as Plugin
  await (await createBuilder({ root, base: '/docs-site/', configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/docs/*': 'server' }, compress: true, fragments: true }), [adapter, Promise.resolve(other)]] })).buildApp()
  expect(order).toEqual(['adapter', 'other'])
  expect(seen.map((s) => s.phase)).toEqual(['pages', 'write'])
  const [{ build, ctx }] = seen
  expect(ctx).toMatchObject({ root, command: 'build', mode: 'production' })
  // Native paths, from Vite's root: the real path (a Windows runner's temp dir is a short name, RUNNER~1, before that).
  const real = realpathSync.native(root)
  expect(build).toMatchObject({ root: real, client: resolve(real, 'dist/client'), base: '/docs-site/', fragments: true })
  expect(build.server.entry).toBe(resolve(real, 'dist/server/index.mjs'))
  expect(build.server.dir).toBe(resolve(real, 'dist/server'))
  expect(build.serverRoutes).toEqual([parseRoute('/docs/[...slug]')])
  expect(build.headersCode()).toContain('function withHeaders(response, path)')
  // The build's own rules (long caching for hashed assets…), as the host reads _headers
  expect(build.readHeaders()[0]).toMatchObject({ regex: expect.any(RegExp), headers: expect.any(Array) })
  // pages() output is precompressed with the site; write() output isn't
  expect(existsSync(resolve(root, 'dist/client/from-pages.html.br'))).toBe(true)
  expect(existsSync(resolve(root, 'dist/client/from-write.html'))).toBe(true)
  expect(existsSync(resolve(root, 'dist/client/from-write.html.br'))).toBe(false)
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
  [`node_modules/@clarusjs/deploy/${name}.js`]: `export default () => ({ name: 'stub', clarusjs: { setup(ctx) { ctx.adapter({ id: '@clarusjs/deploy/${name}', write(build) { build.writeFile('stub.txt', '${name}') } }) } } })`,
})

test("adapter: 'netlify' (deprecated) loads @clarusjs/deploy/netlify, with a warning naming the replacement", async () => {
  const root = site({ ...pages, ...stub('netlify') })
  const warned: string[] = []
  await (await createBuilder({ root, configFile: false, customLogger: { ...quiet, warn: (m: string) => warned.push(m) }, plugins: [clarusjs({ adapter: 'netlify', routes: { '/docs/*': 'server' } })] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/stub.txt'), 'utf8')).toBe('netlify')
  expect(warned).toContain("clarusjs: the adapter option is deprecated: import netlify from '@clarusjs/deploy/netlify' and add netlify() to plugins")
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
