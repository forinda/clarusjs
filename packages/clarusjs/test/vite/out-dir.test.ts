// #2079: build.outDir is where the build writes: client/ and server/ under it, not dist/; and `clarusjs serve`,
// createListener() and createMiddleware() serve a site from that folder (root: the output folder itself).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, preview } from 'vite'
import { expect, test } from 'vitest'
import { explain } from '../../src/cli/explain.ts'
import { createListener } from '../../src/node/serve.ts'
import clarusjs from '../../src/vite/plugin.ts'

const logger = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
function site(): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-out-dir-'))
  const files: Record<string, string> = {
    'src/pages/index.tscl': '<h1>home</h1>\n',
    'src/pages/api/hello.ts': "export const GET = () => new Response('hi from the server')\n",
  }
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const get = async (listener: Awaited<ReturnType<typeof createListener>>, path: string) => {
  const server = createServer(listener)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  try {
    const at = server.address() as { port: number }
    const res = await fetch(`http://127.0.0.1:${at.port}${path}`)
    return { status: res.status, text: await res.text() }
  } finally { server.close() }
}

test('#2079 build.outDir holds client/ and server/; nothing is written to dist/; the output folder is served', async () => {
  const root = site()
  await (await createBuilder({ root, configFile: false, customLogger: logger, plugins: [clarusjs()], build: { outDir: 'dist-clarus' } })).buildApp()
  expect(existsSync(resolve(root, 'dist'))).toBe(false)
  expect(existsSync(resolve(root, 'dist-clarus/client/index.html'))).toBe(true)
  expect(existsSync(resolve(root, 'dist-clarus/server/index.mjs'))).toBe(true)
  expect(readdirSync(resolve(root, 'dist-clarus')).sort()).toEqual(['clarusjs-manifest.json', 'client', 'server'])
  const listener = await createListener(resolve(root, 'dist-clarus'))
  expect((await get(listener, '/')).text).toMatch(/<h1[^>]*>home<\/h1>/)
  expect((await get(listener, '/api/hello')).text).toBe('hi from the server')
  // vite preview serves the pages and the server routes from there
  const server = await preview({ root, configFile: false, customLogger: logger, plugins: [clarusjs()], build: { outDir: 'dist-clarus' }, preview: { port: 0 } })
  try {
    const url = server.resolvedUrls!.local[0]!
    expect(await (await fetch(url)).text()).toMatch(/<h1[^>]*>home<\/h1>/)
    expect(await (await fetch(new URL('api/hello', url))).text()).toBe('hi from the server')
  } finally { await server.close() }
  // clarusjs explain reads the build there, and names its files there
  const explained = explain({ root, outDir: 'dist-clarus' })
  expect(explained.exitCode, explained.text).toBe(0)
  expect(explain({ root, route: '/', outDir: resolve(root, 'dist-clarus') }).text).toContain('dist-clarus/client/index.html')
  expect(explain({ root }).text).toContain('No dist/clarusjs-manifest.json')
}, 60_000)

test('#2079 an absolute build.outDir, outside the project, works too; the project folder still serves dist/ as before', async () => {
  const root = site()
  const out = resolve(mkdtempSync(resolve(tmpdir(), 'clarus-out-abs-')), 'site')
  await (await createBuilder({ root, configFile: false, customLogger: logger, plugins: [clarusjs()], build: { outDir: out } })).buildApp()
  expect(existsSync(resolve(out, 'client/index.html'))).toBe(true)
  expect(existsSync(resolve(root, 'dist'))).toBe(false)
  const other = site()
  await (await createBuilder({ root: other, configFile: false, customLogger: logger, plugins: [clarusjs()] })).buildApp()
  const served = await get(await createListener(other), '/')
  expect(served.text, served.text.slice(0, 400)).toMatch(/<h1[^>]*>home<\/h1>/) // the project folder, dist/ in it
}, 60_000)

test('#2082 review: a source folder named client/ is never served as a build: a build is known by its manifest', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-out-src-'))
  mkdirSync(resolve(root, 'client'))
  writeFileSync(resolve(root, 'client/index.html'), '<p>source, not a build</p>')
  await expect(createListener(root)).rejects.toThrow(/run vite build first/)
})
