// #142: clarusjs check reads the page sources and Vite aliases from the app's own Vite config.
import { existsSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { loadProject } from '../../src/cli/project.ts'

function app(config: string | null): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-project-'))
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  writeFileSync(resolve(root, 'package.json'), '{ "type": "module" }')
  if (config) writeFileSync(resolve(root, 'vite.config.ts'), config)
  return root
}

test('the clarusjs plugin\'s sources and resolve.alias, from vite.config.ts (plugins nested in arrays too)', async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const page = { extension: '.page', toTscl: (code) => code }",
    "export default { resolve: { alias: { '@ui': '/abs/ui' } }, plugins: [[clarusjs({ sources: [page] })]] }",
    '',
  ].join('\n'))
  const project = await loadProject(root)
  expect(project.sources.map((s) => s.extension)).toEqual(['.page'])
  expect(project.viteAliases).toEqual({ '@ui': '/abs/ui' })
}, 30_000) // loads vite.config.ts through Vite: slower on Windows runners

test('without a Vite config, or without the plugin in it: no sources', async () => {
  expect(await loadProject(app(null))).toEqual({ sources: [], viteAliases: undefined, lint: undefined, lintRules: [] })
  expect((await loadProject(app('export default { plugins: [] }\n'))).sources).toEqual([])
})

test("#304: the plugin's lint levels and the project's own lint rules", async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const mine = { name: 'no-inline-style', check() {} }",
    "export default { plugins: [clarusjs({ lint: { 'img-alt': 'off' }, lintRules: [mine] })] }",
    '',
  ].join('\n'))
  const project = await loadProject(root)
  expect(project.lint).toEqual({ 'img-alt': 'off' })
  expect(project.lintRules.map((r) => r.name)).toEqual(['no-inline-style'])
}, 30_000)

test("#847: the plugin's config layouts reach clarusjs check, so a page's @slot fills for them check clean", async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "export default { plugins: [clarusjs({ layouts: [{ layout: '/src/layouts/site.tscl', include: ['/docs/*'] }] })] }",
    '',
  ].join('\n'))
  const project = await loadProject(root)
  expect(project.layouts).toEqual([{ layout: '/src/layouts/site.tscl', include: ['/docs/*'] }])
}, 30_000)

test("the plugins' setup runs, so .clarusjs/plugins.d.ts imports what they provide (their App and Locals types)", async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const x = { name: 'clarusjs-x', clarusjs: { setup(ctx) { ctx.provide.server(new URL('./x/server.js', import.meta.url)) } } }",
    'export default { plugins: [clarusjs(), x] }',
    '',
  ].join('\n'))
  mkdirSync(resolve(root, 'x'))
  writeFileSync(resolve(root, 'x/server.js'), 'export default {}')
  const project = await loadProject(root)
  expect(project.provides?.map((p) => p.module)).toEqual([realpathSync.native(resolve(root, 'x/server.js'))]) // a real path (Windows' short names)
  expect(existsSync(resolve(root, '.clarusjs/plugins.d.ts'))).toBe(false) // check writes it, not explain
}, 30_000)

test('a plugin setup that throws is reported, and the rest of the project still loads', async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const x = { name: 'clarusjs-x', clarusjs: { setup() { throw new Error('no DATABASE_URL') } } }",
    "export default { resolve: { alias: { '@ui': '/abs/ui' } }, plugins: [clarusjs(), x] }",
    '',
  ].join('\n'))
  const project = await loadProject(root)
  expect(project.viteAliases).toEqual({ '@ui': '/abs/ui' })
  expect(project.setupError).toMatch(/no DATABASE_URL/)
}, 30_000)

test("setup gets the config's root, and a thrown non-Error is reported too", async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const x = { name: 'clarusjs-x', clarusjs: { setup(ctx) { ctx.provide.server(ctx.root + '/server.js'); throw 'not ready' } } }",
    "export default { root: 'site', plugins: [clarusjs(), x] }",
    '',
  ].join('\n'))
  mkdirSync(resolve(root, 'site'))
  const link = `${root}-link` // the root by another name, as Windows' short paths give it on CI
  symlinkSync(root, link, 'junction')
  const project = await loadProject(link)
  expect(project.setupError).toBe('not ready')
  expect(project.provides?.[0]?.module).toBe(resolve(realpathSync.native(root), 'site/server.js'))
}, 30_000)

test("what plugins add with ctx.extend() reaches check: their page sources, lint rules and routes, under the app's", async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const page = { extension: '.page', toTscl: (code) => code }",
    "const own = { extension: '.own', toTscl: (code) => code }",
    "const rule = { name: 'x/no-blink', check() {} }",
    "const x = { name: 'clarusjs-x', clarusjs: { setup(ctx) { ctx.extend({ sources: [page], lintRules: [rule], routes: { '/x/*': 'server', '/app': 'client' } }) } } }",
    "export default { plugins: [clarusjs({ sources: [own], routes: { '/app': 'static' } }), x] }",
    '',
  ].join('\n'))
  const project = await loadProject(root)
  expect(project.sources.map((s) => s.extension)).toEqual(['.own', '.page'])
  expect(project.lintRules.map((r) => r.name)).toEqual(['x/no-blink'])
  expect(project.routes).toEqual({ '/app': 'static', '/x/*': 'server' })
}, 30_000)

test('plugin clashes a build would fail on are reported: a key two plugins provide, an env variable declared two ways', async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const plugin = (name) => ({ name, clarusjs: { setup(ctx) {",
    "  for (const point of ['server', 'request', 'browser']) ctx.provide[point](new URL(`./${name}/${point}.js`, import.meta.url))",
    "  ctx.env(new URL(`./${name}/env.js`, import.meta.url))",
    "} } })",
    "export default { plugins: [clarusjs(), plugin('clarusjs-a'), plugin('clarusjs-b')] }",
    '',
  ].join('\n'))
  for (const [name, check] of [['clarusjs-a', 'v.string()'], ['clarusjs-b', 'v.number()']]) {
    mkdirSync(resolve(root, name))
    for (const point of ['server', 'request', 'browser']) writeFileSync(resolve(root, name, `${point}.js`), 'export default { db: () => 1 }\n')
    writeFileSync(resolve(root, name, 'env.js'), `import { defineEnv, v } from 'clarusjs/env'\nexport default defineEnv({ server: { TOKEN: ${check} } })\n`)
  }
  const { problems } = await loadProject(root)
  expect(problems?.every((p) => p.file === 'vite.config.ts')).toBe(true)
  expect(problems?.map((p) => p.message)).toEqual([
    'clarusjs: clarusjs-a and clarusjs-b both provide app.db',
    'clarusjs: clarusjs-a and clarusjs-b both provide locals.db',
    'clarusjs: clarusjs-a and clarusjs-b both provide the browser app.db',
    'clarusjs: env: TOKEN is declared by clarusjs-a and clarusjs-b with different validators',
  ])
}, 60_000)

test('no clash, no problems; a maker module that fails to load here is not a problem (the build reports it)', async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const x = { name: 'clarusjs-x', clarusjs: { setup(ctx) { ctx.provide.browser(new URL('./x/browser.js', import.meta.url)); ctx.provide.server(new URL('./x/server.js', import.meta.url)) } } }",
    'export default { plugins: [clarusjs(), x] }',
    '',
  ].join('\n'))
  mkdirSync(resolve(root, 'x'))
  writeFileSync(resolve(root, 'x/browser.js'), 'window.addEventListener("load", () => {})\nexport default { theme: () => 1 }\n')
  writeFileSync(resolve(root, 'x/server.js'), 'export default { db: () => 1 }\n')
  expect((await loadProject(root)).problems).toEqual([])
}, 60_000)
