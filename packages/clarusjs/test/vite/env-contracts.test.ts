// Env contracts (experimental): the app's (env: './src/env.ts') and plugins' (ctx.env) checked at build and at server
// start, as one table; makers get the parsed values.
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { afterEach, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import { definePlugin } from '../../src/plugin.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-env-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
// The root by another name (a symlink here; Windows' 8.3 short paths on CI): registered modules are real paths.
function linked(root: string): string {
  const link = `${root}-link`
  symlinkSync(root, link, 'junction')
  return link
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const build = (root: string, plugins: unknown[]) => createBuilder({ root, configFile: false, customLogger: quiet, plugins: plugins as never }).then((b) => b.buildApp())
afterEach(() => { delete process.env.T_POOL; delete process.env.T_DB })

const db = (root: string) => definePlugin({ name: 'clarusjs-db', clarusjs: { setup(ctx) {
  ctx.env(resolve(root, 'db/env.ts'))
  ctx.provide.server(resolve(root, 'db/server.ts'))
} } })
const dbFiles = {
  'db/env.ts': "import { defineEnv, v } from 'clarusjs/env'\nexport default defineEnv({ server: { T_POOL: v.number().default(5), T_DB: v.url() } })",
  'db/server.ts': "export default { pool: ({ env }) => `pool of ${typeof env.T_POOL} ${env.T_POOL}` }",
  'src/pages/index.tscl': '@input pool: string\n<p>{{ pool }}</p>',
  'src/pages/index.load.ts': "import { app } from 'clarusjs/server'\nexport const load = () => ({ pool: (app as { pool: string }).pool })",
}

test("a plugin's contract: a missing variable fails the build, naming the variable and the plugin", async () => {
  const root = site(dbFiles)
  await expect(build(root, [clarusjs(), db(root)])).rejects.toThrow('clarusjs: env: T_DB (clarusjs-db): missing')
}, 120_000)

test('makers get the parsed values (a number, a default); the built server checks the environment when it starts', async () => {
  const root = site(dbFiles)
  process.env.T_DB = 'https://db.test'
  await build(root, [clarusjs(), db(root)])
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toMatch(/<p[^>]*>pool of number 5<\/p>/)
  process.env.T_POOL = 'many'
  await expect(import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)).rejects.toThrow("T_POOL (clarusjs-db): not a number")
}, 120_000)

test("the app's contract (env: './src/env.ts') extends the plugin's; one variable with two validators names both", async () => {
  const root = site({ ...dbFiles,
    'src/env.ts': "import { defineEnv, v } from 'clarusjs/env'\nexport const env = defineEnv({ server: { T_DB: v.string() } })",
  })
  process.env.T_DB = 'https://db.test'
  await expect(build(root, [clarusjs({ env: './src/env.ts' }), db(root)])).rejects.toThrow('clarusjs: env: T_DB is declared by app and clarusjs-db with different validators')
}, 120_000)

test("review: the app extending a plugin's contract that the plugin registers too is no clash", async () => {
  const root = site({ ...dbFiles,
    'src/env.ts': "import { defineEnv, v } from 'clarusjs/env'\nimport db from '../db/env.ts'\nexport const env = defineEnv({ extends: [db], server: { T_KEY: v.string().default('k') } })",
  })
  process.env.T_DB = 'https://db.test'
  await build(root, [clarusjs({ env: './src/env.ts' }), db(root)])
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toMatch(/pool of number 5/)
}, 120_000)

test('review: a server variable set only in a .env file satisfies the contract', async () => {
  const root = site({ ...dbFiles, '.env': 'T_DB=https://db.test\n' })
  await build(root, [clarusjs(), db(root)])
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toMatch(/pool of number 5/)
}, 120_000)

test("review: the browser check sees only what Vite sends the browser (envPrefix), not every .env entry", async () => {
  const root = site({
    'src/pages/index.tscl': '<p>hi</p>',
    'src/env.ts': "import { defineEnv, v } from 'clarusjs/env'\nexport const env = defineEnv({ browser: { VITE_N: v.number() } })",
    '.env': 'VITE_N=2\n',
  })
  await expect(createBuilder({ root, configFile: false, customLogger: quiet, envPrefix: 'PUBLIC_', plugins: [clarusjs({ env: './src/env.ts' })] }).then((b) => b.buildApp()))
    .rejects.toThrow('clarusjs: env: VITE_N (app): missing')
}, 120_000)

test('a contract registered without its extension (db/env) is the module the app imports as db/env.ts: no clash', async () => {
  const root = linked(site({ ...dbFiles,
    'src/env.ts': "import { defineEnv, v } from 'clarusjs/env'\nimport db from '../db/env.ts'\nexport const env = defineEnv({ extends: [db], server: { T_KEY: v.string().default('k') } })",
  }))
  process.env.T_DB = 'https://db.test'
  const bare = definePlugin({ name: 'clarusjs-db', clarusjs: { setup(ctx) {
    ctx.env(resolve(root, 'db/env'))
    ctx.provide.server(resolve(root, 'db/server'))
  } } })
  await build(root, [clarusjs({ env: './src/env.ts' }), bare])
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toMatch(/pool of number 5/)
}, 120_000)
