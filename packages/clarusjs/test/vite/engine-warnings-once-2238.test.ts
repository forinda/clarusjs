// #2238: "a template isn't a page" is said once per build, not once per config pass. #2229: two views of one name
// (a .tscl and an engine's template) fail the build in its config hook with both paths, before anything is built.
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { afterAll, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

const roots: string[] = []
afterAll(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }) })
function app(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-engine-once-'))
  roots.push(root)
  for (const [path, text] of Object.entries({ 'src/pages/index.tscl': '<h1>Home</h1>\n', 'src/engines/tpl.ts': 'export default (t: string) => t\n', ...files })) {
    mkdirSync(resolve(root, path, '..'), { recursive: true })
    writeFileSync(resolve(root, path), text)
  }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const build = async (root: string, warned: string[]) => {
  const logger = { info() {}, warn(m: string) { warned.push(m) }, warnOnce(m: string) { warned.push(m) }, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  await (await createBuilder({ root, configFile: false, customLogger: logger, plugins: [clarusjs({ engines: [{ extension: '.tpl', module: './src/engines/tpl.ts' }] })] })).buildApp()
}

test('the warning is said once, with a config file (evaluated again for each environment, as vite build does)', async () => {
  const warned: string[] = []
  const root = app({ 'src/pages/secret.tpl': 'secret', 'vite.config.mjs': "import clarusjs from 'clarusjs/vite'\nexport default { plugins: [clarusjs({ engines: [{ extension: '.tpl', module: './src/engines/tpl.ts' }] })] }\n" })
  const logger = { info() {}, warn(m: string) { warned.push(m) }, warnOnce(m: string) { warned.push(m) }, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  await (await createBuilder({ root, configFile: resolve(root, 'vite.config.mjs'), customLogger: logger })).buildApp()
  expect(warned.filter((w) => w.includes("a template isn't a page"))).toHaveLength(1)
}, 120_000)

test('a view name clash fails the build before the client build, naming both files', async () => {
  const root = app({ 'src/emails/welcome.tscl': '<p>hi</p>\n', 'src/emails/welcome.tpl': 'hi' })
  await expect(build(root, [])).rejects.toThrow('two views are named "emails/welcome": src/emails/welcome.tscl and src/emails/welcome.tpl. Rename one')
  expect(existsSync(resolve(root, 'dist/client'))).toBe(false)
}, 120_000)
