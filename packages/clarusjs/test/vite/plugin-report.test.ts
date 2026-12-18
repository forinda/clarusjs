// api.devtools.plugins() (experimental): each clarusjs plugin as devtools shows it. Keys and states only: no provided
// value, no env value, ever.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { afterEach, expect, onTestFinished, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import { definePlugin } from '../../src/plugin.ts'
import type { DevtoolsApi } from '../../src/vite/devtools.ts'

const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
afterEach(() => { delete process.env.T_DB; delete process.env.T_POOL; delete process.env.T_SECRET })

test('each plugin: its adapter, steps, options, provided keys per point and env states, never a value', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-report-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>Home</h1>')
  w('db/server.ts', "export default { db: () => 'POOL-VALUE' }")
  w('db/request.ts', "export default { session: () => 'SESSION-VALUE' }")
  w('db/browser.ts', "export default { client: () => window.thing }")
  w('db/env.ts', "import { defineEnv, v } from 'clarusjs/env'\nexport default defineEnv({ name: 'clarusjs-db', server: { T_DB: v.url(), T_POOL: v.number(), T_SECRET: v.string() } })")
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  process.env.T_DB = 'https://db.test'
  process.env.T_POOL = 'many'
  const db = definePlugin({ name: 'clarusjs-db', clarusjs: { setup(ctx) {
    ctx.provide.server(resolve(root, 'db/server.ts'))
    ctx.provide.request(resolve(root, 'db/request.ts'))
    ctx.provide.browser(resolve(root, 'db/browser.ts'))
    ctx.env(resolve(root, 'db/env.ts'))
    ctx.hook('pages', () => {})
    ctx.extend({ redirects: { '/old': '/' } })
  } } })
  const quietOne = definePlugin({ name: 'clarusjs-quiet', clarusjs: { setup() {} } })
  const plugin = clarusjs()
  const server = await createServer({ root, configFile: false, customLogger: quiet, server: { middlewareMode: true }, plugins: [plugin, db, quietOne] })
  onTestFinished(() => server.close())
  const api = (plugin as unknown as { api: { devtools: DevtoolsApi } }).api.devtools
  const report = await api.plugins()
  expect(report).toEqual([
    { name: 'clarusjs-db', steps: ['pages'], options: ['redirects'],
      provides: { server: ['db'], request: ['session'], browser: ['(browser module: db/browser.ts)'] },
      env: [
        { key: 'T_DB', side: 'server', state: 'set' },
        { key: 'T_POOL', side: 'server', state: 'invalid', problem: 'not a number' },
        { key: 'T_SECRET', side: 'server', state: 'missing' },
      ] },
    { name: 'clarusjs-quiet', steps: [], options: [], provides: { server: [], request: [], browser: [] }, env: [] },
  ])
  expect(JSON.stringify(report)).not.toMatch(/POOL-VALUE|SESSION-VALUE|db\.test|many/)
}, 60_000)

test('review: paths from the root, a hung or browser module never stalls or runs, env by who registered it, custom() messages and clashes kept safe', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-report-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>Home</h1>')
  w('acme/hang.ts', 'await new Promise(() => {})\nexport default { never: () => 1 }')
  w('acme/browser.ts', "globalThis.__clRanBrowserModule = true\nexport default { client: () => 1 }")
  w('acme/env.ts', "import { defineEnv, v } from 'clarusjs/env'\nexport default defineEnv({ name: 'acme-env', server: { T_JSON: v.custom((raw) => { throw new Error('not one of ' + raw) }) } })")
  w('other/env.ts', "import { defineEnv, v } from 'clarusjs/env'\nexport default defineEnv({ name: 'other', server: { T_JSON: v.string() } })")
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  process.env.T_SECRET = 'sk_live_secret'
  process.env.T_JSON = 'sk_live_secret'
  const acme = definePlugin({ name: 'vite:acme', clarusjs: { setup(ctx) {
    ctx.provide.server(resolve(root, 'acme/hang.ts'))
    ctx.provide.browser(resolve(root, 'acme/browser.ts'))
    ctx.env(resolve(root, 'acme/env.ts'))
    ctx.adapter({ id: 'acme-host', package: () => {} })
  } } })
  const plugin = clarusjs()
  const server = await createServer({ root, configFile: false, customLogger: quiet, server: { middlewareMode: true }, plugins: [plugin, acme] })
  onTestFinished(() => { server.close(); delete process.env.T_JSON })
  const api = (plugin as unknown as { api: { devtools: DevtoolsApi } }).api.devtools
  const [report] = await api.plugins()
  expect(report).toMatchObject({ name: 'vite:acme', adapter: 'acme-host', steps: ['package'],
    provides: { server: ['(could not load: acme/hang.ts)'], request: [], browser: ['(browser module: acme/browser.ts)'] },
    env: [{ key: 'T_JSON', side: 'server', state: 'invalid' }] })
  expect(report!.env[0]!.problem).toBe('invalid') // custom()'s own message may quote the value
  expect((globalThis as { __clRanBrowserModule?: boolean }).__clRanBrowserModule).toBeUndefined()
  expect(JSON.stringify(report)).not.toContain(root)
  expect(JSON.stringify(report)).not.toContain('sk_live')

  // Two contracts with one key and different validators: the plugins still show, with the problem.
  const other = definePlugin({ name: 'clarusjs-other', clarusjs: { setup(ctx) { ctx.env(resolve(root, 'other/env.ts')) } } })
  const plugin2 = clarusjs()
  const server2 = await createServer({ root, configFile: false, customLogger: quiet, server: { middlewareMode: true }, plugins: [plugin2, acme, other] })
  onTestFinished(() => server2.close())
  const both = await (plugin2 as unknown as { api: { devtools: DevtoolsApi } }).api.devtools.plugins()
  expect(both.map((p) => p.name)).toEqual(['vite:acme', 'clarusjs-other'])
  expect(both[0]!.problem).toBe('T_JSON is declared by acme-env and other with different validators')
}, 60_000)

test('security: a module on another drive (Windows) is named by its bare name, never its absolute path', async () => {
  const { win32, posix } = await import('node:path')
  const { fromRoot } = await import('../../src/vite/plugin-report.ts')
  expect(fromRoot('C:\\app', 'D:\\pkgs\\db\\server.ts', win32)).toBe('server.ts')
  expect(fromRoot('C:\\app', 'C:\\app\\db\\server.ts', win32)).toBe('db/server.ts')
  expect(fromRoot('C:\\app', 'C:\\other\\server.ts', win32)).toBe('server.ts')
  expect(fromRoot('/app', '/app/db/server.ts', posix)).toBe('db/server.ts')
  expect(fromRoot('/app', 'clarusjs-db/server', posix)).toBe('clarusjs-db/server') // a package path stays
})

test('a module registered by another spelling of the root (a symlink; on Windows a short name) is named from the root', async () => {
  const base = mkdtempSync(resolve(tmpdir(), 'clarus-report-'))
  const root = resolve(base, 'app')
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>Home</h1>')
  w('db/server.ts', 'export default { db: () => 1 }')
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  symlinkSync(root, resolve(base, 'alias'), 'junction')
  const db = definePlugin({ name: 'clarusjs-db', clarusjs: { setup(ctx) { ctx.provide.browser(resolve(base, 'alias/db/server.ts')) } } })
  const plugin = clarusjs()
  const server = await createServer({ root, configFile: false, customLogger: quiet, server: { middlewareMode: true }, plugins: [plugin, db] })
  onTestFinished(() => server.close())
  const [report] = await (plugin as unknown as { api: { devtools: DevtoolsApi } }).api.devtools.plugins()
  expect(report!.provides.browser).toEqual(['(browser module: db/server.ts)'])
}, 60_000)

test("a plugin's devtools panels: on its card, and all of them from api.devtools.panels() for the Vite DevTools dock", async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-report-'))
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/index.tscl'), '<h1>Home</h1>')
  const db = definePlugin({ name: 'clarusjs-db', clarusjs: { setup(ctx) { ctx.devtools.panel({ id: 'db', title: 'Database', icon: 'ph:database', url: '/__db/' }) } } })
  const plugin = clarusjs()
  const server = await createServer({ root, configFile: false, customLogger: quiet, server: { middlewareMode: true }, plugins: [plugin, db] })
  onTestFinished(() => server.close())
  const api = (plugin as unknown as { api: { devtools: DevtoolsApi } }).api.devtools
  expect((await api.plugins())[0]).toEqual({ name: 'clarusjs-db', steps: [], options: [], provides: { server: [], request: [], browser: [] }, env: [], panels: [{ id: 'db', title: 'Database', icon: 'ph:database', url: '/__db/' }] })
  expect(api.panels()).toEqual([{ owner: 'clarusjs-db', id: 'db', title: 'Database', icon: 'ph:database', url: '/__db/' }])
})
