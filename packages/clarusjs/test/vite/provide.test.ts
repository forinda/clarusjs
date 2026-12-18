// ctx.provide.server()/request() (experimental): a plugin's maker modules reach the server entry, so app and
// useLocals() carry their values in prerendered pages and in the built server.
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import { definePlugin } from '../../src/plugin.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-provide-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }

test('a static page reads app.greeting at build time; a server route reads useLocals().visit per request', async () => {
  const root = site({
    'greeting/server.js': "export default { greeting: ({ mode }) => `hello (${mode})` }",
    'greeting/request.js': "export default { visit: ({ request }) => new URL(request.url).searchParams.get('who') ?? 'nobody' }",
    'src/pages/index.tscl': '@input greeting: string\n<h1>{{ greeting }}</h1>',
    'src/pages/index.load.ts': "import { app } from 'clarusjs/server'\nexport const load = () => ({ greeting: (app as { greeting: string }).greeting })",
    'src/pages/me.tscl': '@input who: string\n<p>{{ who }}</p>',
    'src/pages/me.load.ts': "import { useLocals } from 'clarusjs/server'\nexport const load = () => ({ who: (useLocals() as { visit: string }).visit })",
  })
  const greeting = definePlugin({ name: 'clarusjs-greeting', clarusjs: { setup(ctx) {
    ctx.provide.server(resolve(root, 'greeting/server.js'))
    ctx.provide.request(pathToFileURL(resolve(root, 'greeting/request.js'))) // a URL works too
  } } })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/me': 'server' } }), greeting] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toMatch(/<h1[^>]*>hello \(production\)<\/h1>/)
  const { default: handler } = await import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)
  expect(await (await handler.fetch(new Request('http://x/me?who=ann'))).text()).toMatch(/<p[^>]*>ann<\/p>/)
}, 120_000)

test('a site without providers has none in its server entry', async () => {
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>' })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/server/index.mjs'), 'utf8')).not.toContain('providers:')
}, 120_000)

test('provide() after setup is an error, as hook() is', async () => {
  let late: (() => void) | undefined
  const p = definePlugin({ name: 'clarusjs-late', clarusjs: { setup(ctx) { late = () => ctx.provide.server('x') } } })
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>' })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs(), p] })).buildApp()
  expect(late).toThrow('clarusjs: clarusjs-late: provide() after setup finished: call it in setup')
}, 120_000)
