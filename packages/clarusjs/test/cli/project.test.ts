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

test("#2120: the template engines reach check, the app's and a plugin's, as extensions", async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const x = { name: 'clarusjs-x', clarusjs: { setup(ctx) { ctx.extend({ engines: [{ extension: '.hbs', module: '/abs/hbs.js' }] }) } } }",
    "export default { plugins: [clarusjs({ engines: [{ extension: '.ejs', module: './src/engines/ejs.ts' }] }), x] }",
    '',
  ].join('\n'))
  expect((await loadProject(root)).engineExtensions).toEqual(['.ejs', '.hbs'])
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
  const { problems } = await loadProject(root, { clashes: true })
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
  expect((await loadProject(root, { clashes: true })).problems).toEqual([])
}, 60_000)

test("clashes with the app's own env contract and between plugins' options are reported too; only when asked (explain doesn't load modules)", async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const page = (n) => ({ extension: '.page', toTscl: (code) => code + n })",
    "const plugin = (name) => ({ name, clarusjs: { setup(ctx) {",
    "  ctx.env(new URL('./plugin/env.js', import.meta.url))",
    "  ctx.provide.server(new URL('./plugin/server.js', import.meta.url))",
    "  ctx.extend({ sources: [page(name)] })",
    "} } })",
    "export default { plugins: [clarusjs({ env: './src/env.js' }), plugin('clarusjs-a'), plugin('clarusjs-b')] }",
    '',
  ].join('\n'))
  mkdirSync(resolve(root, 'src'))
  mkdirSync(resolve(root, 'plugin'))
  writeFileSync(resolve(root, 'src/env.js'), "import { defineEnv, v } from 'clarusjs/env'\nexport default defineEnv({ server: { TOKEN: v.string() } })\n")
  writeFileSync(resolve(root, 'plugin/env.js'), "import { defineEnv, v } from 'clarusjs/env'\nexport default defineEnv({ server: { TOKEN: v.number() } })\n")
  writeFileSync(resolve(root, 'plugin/server.js'), "import { writeFileSync } from 'node:fs'\nwriteFileSync(new URL('./loaded.txt', import.meta.url), 'yes')\nexport default {}\n")
  expect((await loadProject(root)).problems).toBeUndefined()
  expect(existsSync(resolve(root, 'plugin/loaded.txt'))).toBe(false)
  const { problems } = await loadProject(root, { clashes: true })
  expect(problems?.map((p) => p.message)).toEqual([
    "clarusjs: clarusjs-a and clarusjs-b both add page source '.page'. Set it in clarusjs() to choose",
    'clarusjs: env: TOKEN is declared by app and clarusjs-a with different validators',
  ])
}, 60_000)

test('clarusjs check exits even when a provided module leaves a timer running (a pool, an interval)', async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const x = { name: 'clarusjs-x', clarusjs: { setup(ctx) { ctx.provide.server(new URL('./x/server.js', import.meta.url)) } } }",
    'export default { plugins: [clarusjs(), x] }',
    '',
  ].join('\n'))
  mkdirSync(resolve(root, 'x'))
  writeFileSync(resolve(root, 'x/server.js'), 'setInterval(() => {}, 1000)\nexport default { db: () => 1 }\n')
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/index.tscl'), '<h1>Hi</h1>\n')
  const { spawn } = await import('node:child_process')
  const child = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', resolve(import.meta.dirname, '../../src/cli/index.ts'), 'check', root], { stdio: 'ignore' })
  const code = await new Promise<number | null>((done) => {
    const timer = setTimeout(() => { child.kill(); done(-1) }, 40_000)
    child.on('exit', (c) => { clearTimeout(timer); done(c) })
  })
  expect(code).not.toBe(-1) // -1: still running after 40 s, killed
}, 60_000)

test("the app's own redirects and headers win over plugins' as in the build: no clash then; a plugin's bad devtools panel is an error", async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const plugin = (name, to) => ({ name, clarusjs: { setup(ctx) { ctx.extend({ redirects: { '/old': to }, headers: { '/*': { 'x-a': to } } }) } } })",
    "const bad = { name: 'clarusjs-bad', clarusjs: { setup(ctx) { ctx.devtools.panel({ id: 'p', title: 'P', url: '//evil.example/' }) } } }",
    "export default { plugins: [clarusjs({ redirects: { '/old': '/new' }, headers: { '/*': { 'x-a': 'app' } } }), plugin('clarusjs-a', '/a'), plugin('clarusjs-b', '/b'), bad] }",
    '',
  ].join('\n'))
  const { problems, setupError } = await loadProject(root, { clashes: true })
  expect(problems?.map((p) => p.message)).toEqual(["clarusjs: clarusjs-bad: devtools.panel() url '//evil.example/' must be a path on the dev server, starting with /"])
  expect(setupError).toBeUndefined()
}, 60_000)

test('clarusjs check --json: stdout is the diagnostics only, whatever a provided module logs', async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "const x = { name: 'clarusjs-x', clarusjs: { setup(ctx) { ctx.provide.server(new URL('./x/server.js', import.meta.url)) } } }",
    'export default { plugins: [clarusjs(), x] }',
    '',
  ].join('\n'))
  mkdirSync(resolve(root, 'x'))
  writeFileSync(resolve(root, 'x/server.js'), "console.log('connected')\nexport default { db: () => 1 }\n")
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/index.tscl'), '<h1>Hi</h1>\n')
  const { spawnSync } = await import('node:child_process')
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', resolve(import.meta.dirname, '../../src/cli/index.ts'), 'check', root, '--json'], { encoding: 'utf8' })
  expect(run.stdout.startsWith('['), run.stdout).toBe(true)
  expect(Array.isArray(JSON.parse(run.stdout))).toBe(true)
  expect(run.stderr).toContain('connected')
}, 60_000)

test('#2153: the entries option reaches check', async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "export default { plugins: [clarusjs({ entries: { worker: 'src/jobs/worker.ts' } })] }",
    '',
  ].join('\n'))
  expect((await loadProject(root)).entries).toEqual({ worker: resolve(root, 'src/jobs/worker.ts') })
}, 30_000)

test('#2153 review: an entry\'s path is from Vite\'s root, as the build reads it', async () => {
  const root = app([
    "import clarusjs from 'clarusjs/vite'",
    "export default { root: 'site', plugins: [clarusjs({ entries: { worker: 'src/jobs/worker.ts' } })] }",
    '',
  ].join('\n'))
  expect((await loadProject(root)).entries).toEqual({ worker: resolve(root, 'site/src/jobs/worker.ts') })
}, 30_000)
