// #1347: a catch-all inside a section keeps that section's layouts, layout data and guards, in a real build, so the
// section's unknown URLs stay inside it (its own not-found page) rather than falling out to the site's 404.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import clarusjs from '../src/vite/plugin.ts'
import { unscoped } from './helpers.ts'

let server: { default: { fetch(r: Request): Promise<Response> } }
const call = (path: string) => server.default.fetch(new Request(`https://x.test${path}`))
const body = async (path: string) => {
  const res = await call(path)
  return { status: res.status, html: unscoped(await res.text()).replace(/^[\s\S]*<body[^>]*>|<\/body>[\s\S]*$/g, '').replace(/<script[\s\S]*?<\/script>/g, '') }
}

beforeAll(async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-catch-all-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/layouts/banner.tscl', '<div class="banner"><slot /></div>\n')
  w('src/pages/+layout.tscl', '<div class="site"><slot /></div>\n')
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/404.tscl', '<h1>Site 404</h1>\n')
  // The dashboard: a folder layout with its own data, a guard, literal and [param] pages, and a catch-all that is the
  // section's not-found page (status 404 through locals and handle(), below).
  w('src/pages/dashboard/+layout.tscl', "<script lang=\"ts\">\n  const { section = '?' } = defProps<{ section?: string }>()\n</script>\n<div class=\"dash\" data-section=\"{{ section }}\"><slot /></div>\n")
  w('src/pages/dashboard/+layout.load.ts', "export function load({ params }: { params: Record<string, string> }) { return { section: params.rest ?? params.id ?? 'home' } }\n")
  w('src/pages/dashboard/+guard.ts', "import type { GuardContext } from 'clarusjs/server'\nexport function guard({ url }: GuardContext) {\n  if (url.searchParams.has('deny')) return new Response('denied', { status: 403 })\n}\n")
  w('src/pages/dashboard/index.tscl', '<h1>Dashboard</h1>\n')
  w('src/pages/dashboard/settings.tscl', '<h1>Settings</h1>\n')
  w('src/pages/dashboard/[id].tscl', "<script lang=\"ts\">\n  const { id } = defProps<{ id: string }>()\n</script>\n<h1>Item {{ id }}</h1>\n")
  w('src/pages/dashboard/[...rest].tscl', "<script lang=\"ts\">\n  const { rest } = defProps<{ rest: string }>()\n</script>\n<h1>No dashboard page at {{ rest }}</h1>\n")
  w('src/pages/dashboard/[...rest].load.ts', "export function load({ locals }: { locals: Record<string, unknown> }) {\n  locals.status = 404\n  return {}\n}\n")
  w('src/server.ts', "import type { Handle } from 'clarusjs/server'\nexport const handle: Handle = async ({ locals, resolve }) => {\n  const response = await resolve()\n  const status = (locals as { status?: number }).status\n  return status ? new Response(response.body, { status, headers: response.headers }) : response\n}\n")
  // A section with no index: [[...rest]] answers its folder too.
  w('src/pages/admin/+layout.tscl', '<div class="admin"><slot /></div>\n')
  w('src/pages/admin/[[...rest]].tscl', "<script lang=\"ts\">\n  const { rest } = defProps<{ rest: string }>()\n</script>\n<h1>Admin [{{ rest }}]</h1>\n")
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const plugin = clarusjs({ routes: { '/dashboard/*': 'server', '/admin/*': 'server' }, layouts: [{ layout: '/src/layouts/banner.tscl', include: ['/dashboard/*'] }] })
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [plugin] })).buildApp()
  server = await import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)
}, 120_000)

test('a catch-all renders inside its folder layout (with its +layout.load.ts data), the root layout and a config layout matching the folder', async () => {
  expect(await body('/dashboard/a/b/c')).toEqual({ status: 404, html: '<div class="banner"><div class="site"><div class="dash" data-section="a/b/c"><h1>No dashboard page at a/b/c</h1></div></div></div>' })
})

test('literal and [param] pages in the folder still win over the catch-all, inside the same layouts', async () => {
  expect(await body('/dashboard')).toEqual({ status: 200, html: '<div class="banner"><div class="site"><div class="dash" data-section="home"><h1>Dashboard</h1></div></div></div>' })
  expect(await body('/dashboard/settings')).toEqual({ status: 200, html: '<div class="banner"><div class="site"><div class="dash" data-section="home"><h1>Settings</h1></div></div></div>' })
  expect(await body('/dashboard/x')).toEqual({ status: 200, html: '<div class="banner"><div class="site"><div class="dash" data-section="x"><h1>Item x</h1></div></div></div>' })
})

test('the folder guard runs for the catch-all', async () => {
  const denied = await call('/dashboard/a/b?deny')
  expect(denied.status).toBe(403)
  expect(await denied.text()).toBe('denied')
})

test('[[...rest]] answers its folder, inside its layout, when the folder has no index page', async () => {
  expect(await body('/admin')).toEqual({ status: 200, html: '<div class="site"><div class="admin"><h1>Admin []</h1></div></div>' })
  expect(await body('/admin/users/7')).toEqual({ status: 200, html: '<div class="site"><div class="admin"><h1>Admin [users/7]</h1></div></div>' })
})

test('outside the section, an unknown URL still gets the site 404', async () => {
  expect(await body('/nope/x')).toMatchObject({ status: 404 })
  expect((await body('/nope/x')).html).toContain('Site 404')
})
