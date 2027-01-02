// ctx.provide.server()/request() (experimental): a plugin's maker modules reach the server entry, so app and
// useLocals() carry their values in prerendered pages and in the built server.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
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
// The root by another name (a symlink here; Windows' 8.3 short paths on CI): registered modules are real paths.
function linked(root: string): string {
  const link = `${root}-link`
  symlinkSync(root, link, 'junction')
  return link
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

test('provide.browser: an island reads app.<key> in the browser; the server render reading it is a located error', async () => {
  const root = site({
    'analytics/browser.js': "export default { track: ({ env }) => (name) => console.log('TRACKED-' + env.MODE, name) }",
    'src/components/buy-button.tscl': "<script lang=\"ts\">\nimport { app } from 'clarusjs/runtime'\nconst buy = () => (app as { track(n: string): void }).track('buy')\n</script>\n<button (click)=\"buy()\">Buy</button>",
    'src/pages/index.tscl': '<buy-button />',
  })
  const analytics = definePlugin({ name: 'clarusjs-analytics', clarusjs: { setup(ctx) { ctx.provide.browser(resolve(root, 'analytics/browser.js')) } } })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs(), analytics] })).buildApp()
  const js = (readdirSync(resolve(root, 'dist/client/assets'), { recursive: true }) as string[]).filter((f) => f.endsWith('.js')).map((f) => readFileSync(resolve(root, 'dist/client/assets', f), 'utf8')).join('\n')
  expect(js).toContain('TRACKED-')
  expect(readFileSync(resolve(root, 'dist/server/index.mjs'), 'utf8')).not.toContain('TRACKED-') // never on the server

  const bad = site({
    'src/components/top-bar.tscl': "<script lang=\"ts\">\nimport { app } from 'clarusjs/runtime'\nconst t = (app as { track: unknown }).track\nconst n = state(0)\n</script>\n<button (click)=\"n.value++\">{{ n.value }}</button>",
    'src/pages/index.tscl': '<top-bar />',
  })
  await expect((await createBuilder({ root: bad, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp())
    .rejects.toThrow('clarusjs: app.track is a browser value: read it in an event handler or under if (browser), or load the data and pass it as a prop')
}, 120_000)

test('without a browser provider, no fill code reaches the browser', async () => {
  const root = site({
    'src/components/the-counter.tscl': "<script lang=\"ts\">\nconst n = state(0)\n</script>\n<button (click)=\"n.value++\">{{ n.value }}</button>",
    'src/pages/index.tscl': '<the-counter />',
  })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()
  const js = (readdirSync(resolve(root, 'dist/client/assets'), { recursive: true }) as string[]).filter((f) => f.endsWith('.js')).map((f) => readFileSync(resolve(root, 'dist/client/assets', f), 'utf8')).join('\n')
  expect(js).not.toContain('both provide app.')
}, 120_000)

test("review: the server's app keeps Object.prototype and prints (toJSON, String()); only a value read throws", async () => {
  const root = site({
    'src/components/show-app.tscl': "<script lang=\"ts\">\nimport { app } from 'clarusjs/runtime'\nconst seen = [String(app), JSON.stringify(app), Object.prototype.hasOwnProperty.call(app, 'x'), app.hasOwnProperty('x')].join(' ')\nconst n = state(0)\n</script>\n<button (click)=\"n.value++\">{{ seen }}</button>",
    'src/pages/index.tscl': '<show-app />',
  })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toContain('[object Object] {} false false')
}, 120_000)

test(".clarusjs/plugins.d.ts imports each provided module, so the app's tsconfig sees the plugins' App and Locals declarations", async () => {
  const root = linked(site({
    'src/pages/index.tscl': '<h1>hi</h1>',
    'node_modules/clarusjs-x/dist/server.js': 'export default {}',
    'node_modules/clarusjs-x/dist/browser.js': 'export default {}',
    'node_modules/clarusjs-x/dist/request.mjs': 'export default {}', // only .mjs: its types are request.d.mts
  }))
  const x = definePlugin({ name: 'clarusjs-x', clarusjs: { setup(ctx) {
    ctx.provide.server(resolve(root, 'node_modules/clarusjs-x/dist/server.js'))
    ctx.provide.browser(resolve(root, 'node_modules/clarusjs-x/dist/browser')) // named without its extension
    ctx.provide.request(resolve(root, 'node_modules/clarusjs-x/dist/request'))
  } } })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs(), x] })).buildApp()
  const types = readFileSync(resolve(root, '.clarusjs/plugins.d.ts'), 'utf8')
  expect(types).toContain('import "../node_modules/clarusjs-x/dist/server.js"')
  expect(types).toContain('import "../node_modules/clarusjs-x/dist/browser.js"')
  expect(types).toContain('import "../node_modules/clarusjs-x/dist/request.mjs"') // TypeScript finds .d.mts only by name
}, 120_000)
