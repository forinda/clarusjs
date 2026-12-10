// #1170: in dev under a Vite base, the assets a page links (its stylesheets, components' stylesheets, the island
// loader, islands' modules, the router, the fragment navigator, client pages' render modules) are under the base.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import type { ClarusOptions } from '../../src/vite/options.ts'

function app(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-devbase-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(resolve(root, path, '..'), { recursive: true })
    writeFileSync(resolve(root, path), text)
  }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}

const files = {
  'src/app.css': 'body { margin: 0; }\n',
  'src/components/click-counter.tscl': '<script>\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n<style>\n  button { color: red; }\n</style>\n',
  'src/components/site-note.tscl': '<p>note</p>\n<style>\n  p { color: blue; }\n</style>\n',
  'src/pages/index.tscl': "@import './../app.css'\n<html><head><title>Home</title></head><body><site-note /><click-counter /></body></html>\n",
  'src/pages/app/one.tscl': '<html><head><title>App</title></head><body><site-note /><click-counter /></body></html>\n',
}

// Every asset a page links: <link href>, <script src>, <cl-island src>, and client routes' modules in #cl-routes.
const assets = (html: string) => [
  ...[...html.matchAll(/<(?:link|script|cl-island)\b[^>]*?\s(?:href|src)="([^"]+)"/g)].map((m) => m[1]!.replace(/&amp;/g, '&')),
  ...[...html.matchAll(/"(\/[^"]*\?render[^"]*)"/g)].map((m) => m[1]!),
]

type Get = (path: string, init?: RequestInit) => Promise<Response>

async function serve(options: ClarusOptions, check: (get: Get) => Promise<void>) {
  const root = app(files)
  const server = await createServer({ root, configFile: false, base: '/docs/', logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs(options)] })
  await server.listen()
  try {
    const url = server.resolvedUrls!.local[0]!
    await check((path, init) => fetch(new URL(path, url), init))
  } finally {
    await server.close()
  }
}

async function linked(get: Get, page: string) {
  const res = await get(page)
  const html = await res.text()
  expect(res.status, html.slice(0, 300)).toBe(200)
  const urls = assets(html)
  for (const u of urls) {
    expect(u, `${page} links ${u} outside the base`).toMatch(/^\/docs\//)
    // A <link rel="stylesheet"> asks for CSS (as a browser does, by its Accept header); everything else is a module.
    const css = /\.css$/.test(u.replace(/\?.*$/, ''))
    const asset = await get(u, css ? { headers: { accept: 'text/css,*/*;q=0.1' } } : undefined)
    expect(asset.status, u).toBe(200)
    expect(asset.headers.get('content-type') ?? '', u).toMatch(css ? /^text\/css/ : /javascript/)
    await asset.arrayBuffer()
  }
  return urls
}

test('dev under /docs/: a page\'s stylesheets, the loader and its islands are under the base and served', async () => {
  await serve({}, async (get) => {
    const urls = await linked(get, '/docs/')
    expect(urls.some((u) => u.endsWith('/src/app.css'))).toBe(true)
    expect(urls.some((u) => u.endsWith('/src/components/site-note.tscl.css'))).toBe(true)
    expect(urls.some((u) => /cl-loader\.js$/.test(u))).toBe(true)
    expect(urls.some((u) => /\/src\/components\/click-counter\.tscl\?/.test(u))).toBe(true)
    expect(urls.some((u) => /cl-dev\.js$/.test(u))).toBe(true) // the dev soft-reload script
  })
}, 30_000)

test('dev under /docs/: the fragment navigator is under the base and served', async () => {
  await serve({ fragments: true }, async (get) => {
    const urls = await linked(get, '/docs/')
    expect(urls.some((u) => /cl-nav\.js$/.test(u))).toBe(true)
  })
}, 30_000)

test('dev under /docs/: a client route\'s router and render modules are under the base and served', async () => {
  await serve({ routes: { '/app/*': 'client' } }, async (get) => {
    const urls = await linked(get, '/docs/app/one')
    expect(urls.some((u) => /cl-router\.js$/.test(u))).toBe(true)
    expect(urls.some((u) => /\/src\/pages\/app\/one\.tscl\?render/.test(u))).toBe(true)
  })
}, 30_000)
