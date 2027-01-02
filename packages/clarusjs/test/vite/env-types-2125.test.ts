// #2125: .clarusjs/env.d.ts is written on every dev, build and check run, not only when the env option is set, so a
// tsconfig can include it from the start; and before the missing-variables check, so a failed build leaves types that
// match the config.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { resolveConfig } from 'vite'
import { afterEach, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

const cli = resolve(import.meta.dirname, '../../src/cli/index.ts')
let root = ''
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }) })
const app = (config?: string) => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-2125-'))
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/index.tscl'), '<h1>Home</h1>\n')
  writeFileSync(resolve(root, 'package.json'), '{ "type": "module" }')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  if (config) writeFileSync(resolve(root, 'vite.config.ts'), config)
  return root
}
const types = () => readFileSync(resolve(root, '.clarusjs/env.d.ts'), 'utf8')
const EMPTY = 'interface ImportMetaEnv {\n}\ninterface ImportMeta {\n  readonly env: ImportMetaEnv\n}\ndeclare namespace NodeJS {\n  interface ProcessEnv {\n  }\n}\n'

test('a build without the env option writes it, declaring no variables', async () => {
  app()
  await resolveConfig({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] }, 'build')
  expect(types()).toContain(EMPTY)
})

test('dev writes it too', async () => {
  app()
  await resolveConfig({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] }, 'serve')
  expect(existsSync(resolve(root, '.clarusjs/env.d.ts'))).toBe(true)
})

test('a build that fails on a missing variable has written the types first', async () => {
  app()
  delete process.env.CL_2125_SECRET
  await expect(resolveConfig({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ env: { server: ['CL_2125_SECRET'] } })] }, 'build')).rejects.toThrow(/CL_2125_SECRET/)
  expect(types()).toContain('    CL_2125_SECRET?: string | undefined')
})

test('clarusjs check writes it without the env option', () => {
  app("import clarusjs from 'clarusjs/vite'\nexport default { plugins: [clarusjs()] }\n")
  spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', root, '--json'], { encoding: 'utf8', timeout: 60_000 })
  expect(types()).toContain(EMPTY)
}, 60_000)
