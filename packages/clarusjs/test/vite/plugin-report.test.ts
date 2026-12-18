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
      provides: { server: ['db'], request: ['session'], browser: ['client'] },
      env: [
        { key: 'T_DB', side: 'server', state: 'set' },
        { key: 'T_POOL', side: 'server', state: 'invalid', problem: 'not a number' },
        { key: 'T_SECRET', side: 'server', state: 'missing' },
      ] },
    { name: 'clarusjs-quiet', steps: [], options: [], provides: { server: [], request: [], browser: [] }, env: [] },
  ])
  expect(JSON.stringify(report)).not.toMatch(/POOL-VALUE|SESSION-VALUE|db\.test|many/)
}, 60_000)
