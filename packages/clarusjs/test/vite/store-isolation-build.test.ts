// #1891: a store is kept per request however its module is first loaded: imported by src/server.ts (evaluated before the
// request handler), first evaluated inside a request, or by a view an endpoint renders. Two visitors at once, in a real
// built server.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import { execFileSync } from 'node:child_process'
// The built server runs in its own Node process: in vitest's, the plugin has already loaded the handler (and its
// globalThis.__clScope), which a production process doesn't have when the bundle starts.
let entry = ''
let root = ''
const both = (paths: [string, string]) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
  const server = await import(process.argv[1])
  const call = (p, who) => server.default.fetch(new Request('https://x.test' + p, { headers: { cookie: 'who=' + who } })).then((r) => r.text())
  const pick = (t) => t.match(/id="who"[^>]*>([^<]*)/)?.[1] ?? t
  const [a, b] = await Promise.all([call(${JSON.stringify(paths[0])}, 'a'), call(${JSON.stringify(paths[1])}, 'b')])
  console.log(JSON.stringify({ a: pick(a), b: pick(b) }))
`, entry], { encoding: 'utf8' }))

beforeAll(async () => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-isolation-'))
  const w = (path: string, t: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), t) }
  const wait = 'const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))\n'
  // A store only src/server.ts imports first (handle() sets it per request).
  w('src/stores/hooked.ts', "import { state } from 'clarusjs/runtime'\nexport const hooked = state('nobody')\n")
  w('src/server.ts', "import type { Handle } from 'clarusjs/server'\nimport { hooked } from './stores/hooked.ts'\n" + wait +
    "export const handle: Handle = async ({ cookies, resolve }) => { hooked.set(cookies.get('who') ?? 'none'); await wait(30); return resolve() }\n")
  w('src/pages/hooked.tscl', "<script lang=\"ts\">\n  const { who } = defProps<{ who: string }>()\n</script>\n<p id=\"who\">{{ who }}</p>\n")
  w('src/pages/hooked.load.ts', "import type { LoadContext } from 'clarusjs/server'\nimport { hooked } from '../stores/hooked.ts'\n" + wait +
    "export async function load({ cookies }: LoadContext) { await wait(cookies.get('who') == 'a' ? 60 : 0); return { who: hooked.get() } }\n")
  // A store module first evaluated inside a request (a dynamic import in load()).
  w('src/stores/late.ts', "import { state } from 'clarusjs/runtime'\nexport const late = state('nobody')\n")
  w('src/pages/late.tscl', "<script lang=\"ts\">\n  const { who } = defProps<{ who: string }>()\n</script>\n<p id=\"who\">{{ who }}</p>\n")
  w('src/pages/late.load.ts', "import type { LoadContext } from 'clarusjs/server'\n" + wait +
    "export async function load({ cookies }: LoadContext) { const { late } = await import('../stores/late.ts'); const me = cookies.get('who') ?? 'none'; late.set(me); await wait(me == 'a' ? 60 : 0); return { who: late.get() } }\n")
  // A store first evaluated by a view render()ed from an endpoint.
  w('src/stores/viewed.ts', "import { state } from 'clarusjs/runtime'\nexport const viewed = state('nobody')\n")
  w('src/components/badge.tscl', "<script lang=\"ts\">\n  import { viewed } from '../stores/viewed.ts'\n  const v = viewed.get()\n</script>\n<b>{{ v }}</b>\n")
  w('src/pages/api/badge.ts', "import { render } from 'clarusjs/views'\nimport { viewed } from '../../stores/viewed.ts'\n" + wait +
    "export async function GET({ request }: { request: Request }) { const me = new URL(request.url).searchParams.get('who')!; await render('components/badge', {} as never); viewed.set(me); await wait(me == 'a' ? 60 : 0); return new Response(String(viewed.get())) }\n")
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  // A store module first evaluated inside a request, whose value that request changes in place (production: not frozen).
  w('src/stores/list.ts', "import { state } from 'clarusjs/runtime'\nexport const list = state<string[]>([])\n")
  w('src/pages/inplace.tscl', "<script lang=\"ts\">\n  const { who } = defProps<{ who: string }>()\n</script>\n<p id=\"who\">{{ who }}</p>\n")
  w('src/pages/inplace.load.ts', "import type { LoadContext } from 'clarusjs/server'\n" + wait +
    "export async function load({ cookies }: LoadContext) { const { list } = await import('../stores/list.ts'); const me = cookies.get('who') ?? 'none'; if (me == 'a') list.get().push('a'); await wait(me == 'a' ? 60 : 0); return { who: list.get().join(',') || 'empty' } }\n")
  // Control: a store only a page's load() imports (a lazy chunk, loaded outside the request).
  w('src/stores/ctl.ts', "import { state } from 'clarusjs/runtime'\nexport const ctl = state('nobody')\n")
  w('src/pages/ctl.tscl', "<script lang=\"ts\">\n  const { who } = defProps<{ who: string }>()\n</script>\n<p id=\"who\">{{ who }}</p>\n")
  w('src/pages/ctl.load.ts', "import type { LoadContext } from 'clarusjs/server'\nimport { ctl } from '../stores/ctl.ts'\n" + wait +
    "export async function load({ cookies }: LoadContext) { const me = cookies.get('who') ?? 'none'; ctl.set(me); await wait(me == 'a' ? 60 : 0); return { who: ctl.get() } }\n")
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  // As a production build: vitest sets NODE_ENV=test, which Vite would build as development (values frozen)
  const env = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ routes: { '/hooked': 'server', '/late': 'server', '/api/*': 'server', '/ctl': 'server', '/inplace': 'server' } })] })).buildApp()
  } finally {
    process.env.NODE_ENV = env
  }
  entry = pathToFileURL(resolve(root, 'dist/server/index.mjs')).href
}, 120_000)
afterAll(() => rmSync(root, { recursive: true, force: true }))

test('a store only a page load() imports is per request', () => {
  expect(both(['/ctl', '/ctl'])).toEqual({ a: 'a', b: 'b' })
})

test('a store imported first by src/server.ts is per request (handle() sets it, two visitors at once)', async () => {
  expect(both(['/hooked', '/hooked'])).toEqual({ a: 'a', b: 'b' })
})

test('a store module first evaluated during a request (dynamic import in load()) is per request', async () => {
  expect(both(['/late', '/late'])).toEqual({ a: 'a', b: 'b' })
})

test('a store first evaluated by render() of a view in an endpoint is per request', async () => {
  expect(both(['/api/badge?who=a', '/api/badge?who=b'])).toEqual({ a: 'a', b: 'b' })
})

test('a store first made inside a request, changed there in place, leaves other requests its starting value', () => {
  expect(both(['/inplace', '/inplace'])).toEqual({ a: 'a', b: 'empty' })
})
