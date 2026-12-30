// #2098: a 404 page rendered on the server is a 404 page: the server (Node, createMiddleware(), an adapter's function)
// answers unknown addresses with it, so the build doesn't warn that there's none. A client-route one still can't.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

async function build(pages: Record<string, string>, routes: Record<string, 'server' | 'client' | 'static'>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-404s-'))
  for (const [file, text] of Object.entries(pages)) {
    mkdirSync(resolve(root, 'src/pages', file, '..'), { recursive: true })
    writeFileSync(resolve(root, 'src/pages', file), text)
  }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const warnings: string[] = []
  await (await createBuilder({
    root, configFile: false, plugins: [clarusjs({ routes })],
    customLogger: { info() {}, warn: (m: string) => warnings.push(m), warnOnce: (m: string) => warnings.push(m), error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false } as never,
  })).buildApp()
  return warnings.join('\n')
}
const site = { 'index.tscl': '<p>home</p>\n', '404.tscl': '<p>not found</p>\n' }

test('a 404.tscl rendered on the server: no warning', async () => {
  expect(await build(site, { '/*': 'server' })).not.toMatch(/404/)
}, 120_000)

test('a 404.tscl as a client route: a warning that says why it doesn\'t count, not to add the file', async () => {
  const said = await build(site, { '/404': 'client' })
  expect(said).toMatch(/clarusjs: 404\.tscl is a client route/)
  expect(said).not.toMatch(/Add 404\.tscl/)
}, 120_000)

test('an endpoint at /404 is no 404 page: the warning stays (review)', async () => {
  const said = await build({ 'index.tscl': '<p>home</p>\n', '404.ts': "export function GET() { return new Response('gone') }\n" }, {})
  expect(said).toMatch(/clarusjs: no 404 page/)
}, 120_000)
