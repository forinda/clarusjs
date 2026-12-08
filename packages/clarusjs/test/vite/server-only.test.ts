// Server-only code and secrets stay out of what the browser gets: the client build refuses a server-only module
// (src/server/, *.server.ts, clarusjs/server, clarusjs/node), and the build refuses output holding a secret's value.
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { afterEach, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-server-only-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const build = async (root: string) => (await createBuilder({ root, configFile: false, customLogger: quiet, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
const island = (imports: string, use: string) => `<script lang="ts">\n  ${imports}\n  let n = state(${use})\n</script>\n<button (click)="n = n">{{ n }}</button>\n`

afterEach(() => { delete process.env.API_SECRET })

test.each([
  ['src/server/', { 'src/server/keys.ts': "export const key = 'k-1'", 'src/lib/config.ts': "export { key } from '../server/keys.ts'" }, "import { key } from '../lib/config.ts'", 'key', /src\/server\/keys\.ts.*server-only/s],
  ['*.server.ts', { 'src/lib/db.server.ts': "export const url = 'db://x'" }, "import { url } from '../lib/db.server.ts'", 'url', /db\.server\.ts.*server-only/s],
  ['clarusjs/server', {}, "import { redirect } from 'clarusjs/server'", 'String(redirect)', /clarusjs\/server.*server-only/s],
])('an island that imports %s fails the build, naming the module', async (_, files, imports, use, message) => {
  const root = site({ ...files, 'src/pages/index.tscl': island(imports, use) })
  await expect(build(root)).rejects.toThrow(message)
})

test('a type-only import, and server-only modules used by load() and endpoints, build', async () => {
  const root = site({
    'src/server/keys.ts': "export const key = 'k-1'",
    'src/pages/index.load.ts': "import { key } from '../server/keys.ts'\nexport function load() { return { size: key.length } }",
    'src/pages/api/ping.ts': "import { key } from '../../server/keys.ts'\nexport function GET() { return new Response(String(key.length)) }",
    'src/pages/index.tscl': island("import type { RequestHandler } from 'clarusjs/server'\n  const h: RequestHandler | undefined = undefined", '0'),
  })
  await build(root) // throws if refused
})

test('a secret from the environment written into the page fails the build, naming the variable', async () => {
  process.env.API_SECRET = 'sk-test-0123456789abcdef'
  const root = site({
    'src/lib/config.ts': 'export const secret = process.env.API_SECRET',
    'src/pages/index.tscl': island("import { secret } from '../lib/config.ts'", 'secret'),
  })
  await expect(build(root)).rejects.toThrow(/API_SECRET/)
})

test('a root given by another path to the same folder (a symlink; on Windows, a short 8.3 name) still matches', async () => {
  const { serverOnly } = await import('../../src/vite/server-only.ts')
  const real = realpathSync.native(mkdtempSync(resolve(tmpdir(), 'clarus-real-')))
  const alias = `${real}-alias`
  symlinkSync(real, alias, 'junction')
  mkdirSync(resolve(real, 'src/server'), { recursive: true })
  writeFileSync(resolve(real, 'src/server/keys.ts'), '')
  // Either side may be the other path: Vite reports ids by their real path, config.root keeps the one it was given.
  expect(serverOnly(resolve(real, 'src/server/keys.ts').replace(/\\/g, '/'), alias)).toBe('src/server/keys.ts')
  expect(serverOnly(resolve(alias, 'src/server/keys.ts').replace(/\\/g, '/'), real)).toBe('src/server/keys.ts')
})

test('guards, loaders and src/server.ts are server-only too (the dev server would otherwise serve their source)', async () => {
  const { serverOnly } = await import('../../src/vite/server-only.ts')
  const root = '/app'
  for (const file of ['src/pages/admin/+guard.ts', 'src/pages/+guard.mjs', 'src/pages/blog/+layout.load.ts', 'src/components/card.load.ts', 'src/server.ts'])
    expect(serverOnly(`${root}/${file}`, root), file).toBe(file)
  for (const file of ['src/pages/guard.ts', 'src/lib/load.ts', 'src/lib/server.ts', 'src/server.css'])
    expect(serverOnly(`${root}/${file}`, root), file).toBeUndefined()
})

test('after the root alias moves, forgetReal() (run when a build or a watch rebuild ends) lets the check see the new folder', async () => {
  // A build doesn't reach this through a symlink (Vite gives config.root as the real path); a root the check sees by
  // another name (a Windows 8.3 short name) does.
  const { rmSync } = await import('node:fs')
  const { serverOnly } = await import('../../src/vite/server-only.ts')
  const { forgetReal } = await import('../../src/vite/shared.ts')
  const [a, b] = [0, 1].map(() => realpathSync.native(mkdtempSync(resolve(tmpdir(), 'clarus-moved-'))))
  const alias = `${a}-root`
  symlinkSync(a!, alias, 'junction')
  const keys = (dir: string) => resolve(dir, 'src/server/keys.ts').replace(/\\/g, '/')
  expect(serverOnly(keys(a!), alias)).toBe('src/server/keys.ts')
  rmSync(alias)
  symlinkSync(b!, alias, 'junction')
  expect(serverOnly(keys(b!), alias)).toBeUndefined() // still the old folder: the cache
  forgetReal()
  expect(serverOnly(keys(b!), alias)).toBe('src/server/keys.ts')
})
