// #2129: the env contract is loaded by the plugin at config time, outside Vite's module graph. It now resolves the
// project's tsconfig paths and the app's resolve.alias, as every other module does, and extensionless imports.
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { afterEach, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import { loadContracts } from '../../src/vite/env-contracts.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-2129-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
afterEach(() => { delete process.env.T_2129_POOL })

const files = {
  'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['./src/*'] } } }),
  'src/common/defaults.ts': 'export const POOL = 7\n',
  'src/pages/index.tscl': '@input pool: string\n<p>{{ pool }}</p>',
  'src/pages/index.load.ts': "import { env } from '../env.ts'\nexport const load = () => ({ pool: `pool ${env.server.T_2129_POOL}` })",
}

test("a contract imports through the tsconfig's paths, extensionless, in a build", async () => {
  const root = site({ ...files,
    'src/env.ts': "import { defineEnv, v } from 'clarusjs/env'\nimport { POOL } from '@/common/defaults'\nexport const env = defineEnv({ server: { T_2129_POOL: v.number().default(POOL) } })",
  })
  const builder = await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ env: './src/env.ts' })] })
  await builder.buildApp()
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toMatch(/<p[^>]*>pool 7<\/p>/)
}, 120_000)

test("and through the app's resolve.alias", async () => {
  const root = site({ ...files,
    'src/env.ts': "import { defineEnv, v } from 'clarusjs/env'\nimport { POOL } from '~shared/defaults'\nexport const env = defineEnv({ server: { T_2129_POOL: v.number().default(POOL) } })",
  })
  const builder = await createBuilder({ root, configFile: false, customLogger: quiet, resolve: { alias: { '~shared': resolve(root, 'src/common') } }, plugins: [clarusjs({ env: './src/env.ts' })] })
  await builder.buildApp()
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toMatch(/<p[^>]*>pool 7<\/p>/)
}, 120_000)

test('a specifier that resolves nowhere names the contract and says how it is loaded', async () => {
  const root = site({ 'src/env.ts': "import { defineEnv } from 'clarusjs/env'\nimport { POOL } from '#nowhere/defaults'\nexport const env = defineEnv({ server: {} })\nvoid POOL\n" })
  await expect(loadContracts([{ owner: 'app', module: resolve(root, 'src/env.ts') }], root)).rejects.toThrow(
    /^couldn't load the env contract src\/env\.ts \(app\): .*#nowhere\/defaults.*\. It's loaded before Vite's module graph, with the app's aliases \(the paths of the project's own tsconfig\.json \(not one it extends\) and resolve\.alias\)/s)
}, 60_000)

test("review: paths a tsconfig inherits (extends) fail at the contract, naming it, as the app's own imports don't see them either", async () => {
  const root = site({ ...files,
    'tsconfig.base.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '#base/*': ['./src/common/*'] } } }),
    'tsconfig.json': JSON.stringify({ extends: './tsconfig.base.json' }),
    'src/env.ts': "import { defineEnv, v } from 'clarusjs/env'\nimport { POOL } from '#base/defaults'\nexport const env = defineEnv({ server: { T_2129_POOL: v.number().default(POOL) } })",
  })
  await expect(createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ env: './src/env.ts' })] })).rejects.toThrow(/couldn't load the env contract src\/env\.ts \(app\): .*#base\/defaults.*the paths of the project's own tsconfig\.json \(not one it extends\)/s)
}, 120_000)

// #2228: a tsconfig path for "/*" (root-relative imports) mapped every absolute path, the generated module's and the
// contract's own, through it: the root was written twice
test('a "/*" path leaves absolute files alone, and still maps a root-relative import', async () => {
  const { contractAliases } = await import('../../src/vite/env-contracts.ts')
  const root = site({
    'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '/*': ['./*', './.clarusjs/virtual/*'] } } }),
    'src/common/defaults.ts': 'export const POOL = 9\n',
    'src/env.ts': "import { defineEnv, v } from 'clarusjs/env'\nimport { POOL } from '/src/common/defaults.ts'\nexport const env = defineEnv({ server: { T_2129_POOL: v.number().default(POOL) } })",
  })
  const [[owner, contract]] = await loadContracts([{ owner: 'app', module: resolve(root, 'src/env.ts') }], root, contractAliases(root, undefined))
  expect(owner).toBe('app')
  expect(contract).toBeDefined()
}, 60_000)
