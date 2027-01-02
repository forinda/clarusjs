// #2172: with env pointing at a contract module (env: './src/env.ts'), .clarusjs/env.d.ts declares the contract's names,
// the app's and each plugin's, so code reads process.env and import.meta.env typed without importing the contract: a
// required one as a string, one with .optional() or .default() (a default never reaches process.env) string | undefined.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { resolveConfig } from 'vite'
import { afterEach, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import { definePlugin } from '../../src/plugin.ts'

const cli = resolve(import.meta.dirname, '../../src/cli/index.ts')
let root = ''
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }) })
const CONTRACT = `import { defineEnv, v } from 'clarusjs/env'
export const env = defineEnv({
  server: { API_URL: v.url(), API_KEY: true, POOL_SIZE: v.number().default(5), DEBUG: v.boolean().optional() },
  browser: { VITE_SITE: v.string(), VITE_THEME: v.oneOf(['light', 'dark']).optional() },
})
`
const PLUGIN_CONTRACT = `import { defineEnv, v } from 'clarusjs/env'
export default defineEnv({ name: 'db', server: { DATABASE_URL: v.url() } })
`
const app = (config?: string) => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-2172-'))
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/index.tscl'), '<h1>Home</h1>\n')
  writeFileSync(resolve(root, 'src/env.ts'), CONTRACT)
  writeFileSync(resolve(root, 'src/db-env.ts'), PLUGIN_CONTRACT)
  writeFileSync(resolve(root, 'package.json'), '{ "type": "module" }')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  if (config) writeFileSync(resolve(root, 'vite.config.ts'), config)
  return root
}
const types = () => readFileSync(resolve(root, '.clarusjs/env.d.ts'), 'utf8')
const expected = (t: string) => {
  expect(t).toContain('interface ImportMetaEnv {\n  readonly VITE_SITE: string\n  readonly VITE_THEME?: string\n}')
  expect(t).toMatch(/interface ProcessEnv \{\n    readonly API_URL: string\n    readonly API_KEY: string\n    readonly POOL_SIZE\?: string\n    readonly DEBUG\?: string\n/)
}

test('dev and build write the contract\'s names: required ones as strings, optional and defaulted ones optional', async () => {
  app()
  for (const k of ['API_URL', 'API_KEY']) process.env[k] = k === 'API_URL' ? 'https://x.test' : 'k'
  process.env.VITE_SITE = 'Site'
  try {
    await resolveConfig({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ env: './src/env.ts' })] }, 'serve')
    expected(types())
    await resolveConfig({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ env: './src/env.ts' })] }, 'build')
    expected(types())
  } finally { for (const k of ['API_URL', 'API_KEY', 'VITE_SITE']) delete process.env[k] }
})

test('a plugin\'s contract (ctx.env) is declared too, and a build that fails on it has written the types first', async () => {
  app()
  const db = definePlugin({ name: 'clarusjs-db', clarusjs: { setup(ctx) { ctx.env(resolve(root, 'src/db-env.ts')) } } })
  delete process.env.DATABASE_URL
  await expect(resolveConfig({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ env: './src/env.ts' }), db] }, 'build')).rejects.toThrow(/DATABASE_URL/)
  expected(types())
  expect(types()).toContain('    readonly DATABASE_URL: string\n')
})

test('clarusjs check writes the contract\'s names', () => {
  app("import clarusjs from 'clarusjs/vite'\nexport default { plugins: [clarusjs({ env: './src/env.ts' })] }\n")
  spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', root, '--json'], { encoding: 'utf8', timeout: 60_000 })
  expected(types())
}, 60_000)
