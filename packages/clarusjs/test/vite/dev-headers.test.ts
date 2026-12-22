// #869·7: vite dev sends the headers rules as `clarusjs serve` does: on pages, server routes and static files, after the
// built-in ones, under the base. Vite's own Cache-Control wins on the files it serves (no immutable source in dev), and
// no Content-Security-Policy is sent: dev's pages load Vite's client and inject styles a built site's policy blocks.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import type { ClarusOptions } from '../../src/vite/options.ts'

async function dev(options: ClarusOptions, base = '/') {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-devheaders-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>Home</h1>')
  w('src/pages/guide/intro.tscl', '<h1>Intro</h1>')
  w('src/pages/api/ping.ts', "export const GET = () => new Response('pong')")
  w('public/robots.txt', 'User-agent: *')
  w('public/assets/logo.txt', 'logo')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const server = await createServer({ root, base, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs(options)] })
  await server.listen()
  return { server, url: server.resolvedUrls!.local[0]! }
}

const rules: ClarusOptions['headers'] = {
  '/*': { 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'self'" },
  '/guide/*': { 'X-Robots-Tag': 'noindex' },
  '/assets/*': { 'Cache-Control': 'no-transform' },
}

test('dev: a headers rule is on a page, a server route and a public file; the built-in ones too; no CSP; Vite\'s cache', async () => {
  const { server, url } = await dev({ headers: rules })
  try {
    const page = await fetch(new URL('/guide/intro', url))
    expect(page.status).toBe(200)
    expect(page.headers.get('x-frame-options')).toBe('DENY')
    expect(page.headers.get('x-robots-tag')).toBe('noindex')
    expect(page.headers.get('x-content-type-options')).toBe('nosniff')
    expect(page.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    expect(page.headers.get('content-security-policy')).toBeNull()
    const home = await fetch(new URL('/', url))
    expect(home.headers.get('x-frame-options')).toBe('DENY')
    expect(home.headers.get('x-robots-tag')).toBeNull()
    const api = await fetch(new URL('/api/ping', url))
    expect(await api.text()).toBe('pong')
    expect(api.headers.get('x-frame-options')).toBe('DENY')
    const file = await fetch(new URL('/robots.txt', url))
    expect(file.status).toBe(200)
    expect(file.headers.get('x-frame-options')).toBe('DENY')
    // public/assets/ isn't hashed: Vite's revalidation wins over the built-in immutable (and the rule's value)
    const asset = await fetch(new URL('/assets/logo.txt', url))
    expect(asset.status).toBe(200)
    expect(asset.headers.get('cache-control')).toBe('no-cache')
  } finally {
    await server.close()
  }
}, 30_000)

test('dev under a base: rules match the path inside it; headers: false sends none', async () => {
  const { server, url } = await dev({ headers: rules }, '/docs/')
  try {
    const page = await fetch(new URL('/docs/guide/intro', url))
    expect(page.status).toBe(200)
    expect(page.headers.get('x-robots-tag')).toBe('noindex')
    expect((await fetch(new URL('/docs/robots.txt', url))).headers.get('x-frame-options')).toBe('DENY')
  } finally {
    await server.close()
  }
  const off = await dev({ headers: false })
  try {
    const page = await fetch(new URL('/', off.url))
    expect(page.headers.get('x-content-type-options')).toBeNull()
  } finally {
    await off.server.close()
  }
}, 30_000)

// Review: the rules are the app's, for the app's own answers (pages, endpoints, public/ files). Vite's module, source,
// /@fs/ and client responses keep Vite's headers, and CORS stays Vite's (server.cors): a '*' rule must never let any
// site the developer visits read the app's source.
test('dev: rules never reach Vite\'s own responses, and Access-Control-* rules are left to Vite', async () => {
  const { server, url } = await dev({ headers: { '/*': { 'Access-Control-Allow-Origin': '*', 'X-Frame-Options': 'DENY' } } })
  try {
    const cross = { headers: { origin: 'https://elsewhere.example' } }
    for (const path of ['/src/pages/index.tscl', `/@fs${server.config.root}/src/pages/index.tscl`, '/@vite/client']) {
      const res = await fetch(new URL(path, url), cross)
      expect(res.status, path).toBe(200)
      expect(res.headers.get('access-control-allow-origin'), path).toBeNull()
      expect(res.headers.get('x-frame-options'), path).toBeNull()
    }
    const page = await fetch(new URL('/', url), cross)
    expect(page.headers.get('x-frame-options')).toBe('DENY')
    expect(page.headers.get('access-control-allow-origin')).toBeNull()
    const file = await fetch(new URL('/robots.txt', url), cross)
    expect(file.headers.get('x-frame-options')).toBe('DENY')
    expect(file.headers.get('access-control-allow-origin')).toBeNull()
  } finally {
    await server.close()
  }
}, 30_000)
