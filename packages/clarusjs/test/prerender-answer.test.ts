// #848: a page prerendered at build that answers with something other than a page fails the build saying who answered.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../src/vite/plugin.ts'

async function build(files: Record<string, string>): Promise<string> {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-prerender-answer-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(resolve(root, path, '..'), { recursive: true })
    writeFileSync(resolve(root, path), text)
  }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  try {
    await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  } catch (err) {
    return String((err as Error)?.message ?? err)
  }
  return 'built'
}

test('a guard over a prerendered page fails the build naming the guard and the fix', async () => {
  const message = await build({
    'src/pages/index.tscl': '<h1>Home</h1>\n',
    'src/pages/x/index.tscl': '<h1>X</h1>\n',
    'src/pages/x/+guard.ts': "export function guard() {\n  return new Response(null, { status: 303, headers: { location: '/login' } })\n}\n",
  })
  // The guard never runs at build (it would never run on a static host): the build says so, naming the guard.
  expect(message).toContain("src/pages/x/+guard.ts: a guard runs per request, on 'server' routes and on a 'client' route's data; /x is built once (a public file): make it 'server' or 'client', or move the guard into the folder it protects")
}, 120_000)

test('a load() that redirects while prerendering fails the build naming the load file and where it sent', async () => {
  const message = await build({
    'src/pages/index.tscl': '<h1>Home</h1>\n',
    'src/pages/x.tscl': '<h1>X</h1>\n',
    'src/pages/x.load.ts': "export function load() {\n  return new Response(null, { status: 303, headers: { location: '/login' } })\n}\n",
  })
  expect(message).toBe("prerender /x: src/pages/x.load.ts answered 303 → /login. A prerendered page can't depend on the request: make the route 'server' (routes: { '/x': 'server' }) or move the check to the client.")
}, 120_000)

test("#772: a load() answering error(403) while prerendering fails the build naming the load file", async () => {
  const message = await build({
    'src/pages/index.tscl': '<h1>Home</h1>\n',
    'src/pages/403.tscl': '<h1>Forbidden</h1>\n',
    'src/pages/x.tscl': '<h1>X</h1>\n',
    'src/pages/x.load.ts': "import { error } from 'clarusjs/server'\nexport function load() {\n  return error(403)\n}\n",
  })
  expect(message).toBe("prerender /x: src/pages/x.load.ts answered 403. A prerendered page can't depend on the request: make the route 'server' (routes: { '/x': 'server' }) or move the check to the client.")
}, 120_000)

test("#1531: a prerendered page's load() setting its status fails the build naming the route and the fix", async () => {
  const message = await build({
    'src/pages/index.tscl': '<h1>Home</h1>\n',
    'src/pages/x.tscl': '<h1>X</h1>\n',
    'src/pages/x.load.ts': 'export function load({ status }) {\n  status(404)\n  return {}\n}\n',
  })
  expect(message).toContain("/x sets its status, but static and client routes are built once, as files a host serves with 200: make it 'server' (routes in vite.config.ts)")
}, 120_000)

test("handle() answering with its own Response while prerendering fails the build naming handle() and the fix", async () => {
  const message = await build({
    'src/pages/index.tscl': '<h1>Home</h1>\n',
    'src/pages/x.tscl': '<h1>X</h1>\n',
    'src/server.ts': "export function handle({ request }) {\n  if (new URL(request.url).pathname === '/x') return new Response(null, { status: 302, headers: { location: '/login' } })\n}\n",
  })
  expect(message).toBe("prerender /x: handle() in src/server.ts answered 302 → /login. A prerendered page can't depend on the request: make the route 'server' (routes: { '/x': 'server' }) or move the check to the client.")
}, 120_000)
