// #53: in dev, a changed island swaps itself in place; a change only the server sees (a page, a layout, a stateless
// component) reloads the browser. Builds carry none of it.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer, normalizePath, preview as vitePreview, type HotPayload, type Plugin, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }

function app(): { root: string; w: (path: string, text: string) => void } {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-hmr-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/components/counter.tscl', '<script>\n  let count = state(0)\n</script>\n<button (click)="count++">{{ count }}</button>\n')
  w('src/components/note.tscl', '<p>note</p>\n')
  w('src/pages/index.tscl', "@import counter from '../components/counter.tscl'\n@import note from '../components/note.tscl'\n<h1>Home</h1>\n<note />\n<counter />\n")
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return { root, w }
}

let server: ViteDevServer
let base: string
let sent: HotPayload[]
let dev: ReturnType<typeof app>

beforeAll(async () => {
  dev = app()
  server = await createServer({ root: dev.root, configFile: false, customLogger: quiet, plugins: [clarusjs()], server: { port: 0 } })
  await server.listen()
  const address = server.httpServer!.address()
  base = `http://localhost:${typeof address === 'object' && address ? address.port : 0}`
  sent = []
  const client = server.environments.client.hot
  const send = client.send.bind(client)
  client.send = ((payload: HotPayload) => { sent.push(payload); send(payload) }) as typeof client.send
})
afterAll(async () => { await server?.close() })

const until = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 50)) }

test("an island's dev module accepts its own updates and swaps itself in through the hot runtime", async () => {
  const js = await (await fetch(`${base}/src/components/counter.tscl?import`)).text()
  expect(js).toContain('import.meta.hot.accept()')
  expect(js).toContain('__cl_root.__cl_hot = () => ({ count: count.get() })')
  const hot = /import \{ swap as __cl_swap \} from "([^"]+)"/.exec(js)?.[1]
  expect(hot).toBeTruthy()
  const runtime = await fetch(base + hot)
  expect(runtime.status).toBe(200)
  expect(await runtime.text()).toContain('export async function swap')
})

test('a change only the server sees reloads the browser; a change to an island the browser has loaded does not', async () => {
  await fetch(`${base}/`) // the page and its components are in the server's module graph
  await fetch(`${base}/src/components/counter.tscl?import`) // and the island in the browser's
  sent.length = 0
  dev.w('src/components/note.tscl', '<p>changed</p>\n')
  await until(() => sent.some((p) => p.type === 'full-reload'))
  expect(sent).toContainEqual(expect.objectContaining({ type: 'full-reload' }))

  sent.length = 0
  dev.w('src/components/counter.tscl', '<script>\n  let count = state(0)\n</script>\n<button (click)="count++">n = {{ count }}</button>\n')
  await until(() => sent.some((p) => p.type === 'update'))
  expect(sent.some((p) => p.type === 'update')).toBe(true)
  expect(sent.some((p) => p.type === 'full-reload')).toBe(false)
}, 20_000)

test('vite build: no hot code in the island chunks', async () => {
  const { root } = app()
  const env = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
    await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()
  } finally {
    process.env.NODE_ENV = env
  }
  const dir = resolve(root, 'dist/client/assets')
  const js = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith('.js')).map((f) => readFileSync(resolve(dir, f), 'utf8')).join('\n')
  expect(js).toContain('attach')
  expect(js).not.toContain('__cl_hot')
  expect(js).not.toContain('could not be swapped')
}, 60_000)

test('vite build: no dev reload code in the build (client assets, prerendered pages, the preview server), and the server never writes it', async () => {
  const { root } = app()
  const env = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
    await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ fragments: true })] })).buildApp()
  } finally {
    process.env.NODE_ENV = env
  }
  const dir = resolve(root, 'dist/client')
  const files = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => /\.(js|html)$/.test(f))
  expect(files.some((f) => f.endsWith('.html'))).toBe(true)
  for (const f of files) {
    const text = readFileSync(resolve(dir, f), 'utf8')
    for (const word of ['cl-dev', 'clarusjs:reload', 'clarusjs:soft', '__cl_hot']) expect(text, `${f}: ${word}`).not.toContain(word)
  }
  const preview = await vitePreview({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ fragments: true })], preview: { port: 0 } })
  try {
    expect(await (await fetch(preview.resolvedUrls!.local[0]!)).text()).not.toContain('cl-dev')
  } finally {
    await new Promise((r) => preview.httpServer.close(r))
  }
  // Only the dev server's middleware writes the script tag: not the request handler, not the build.
  const src = resolve(import.meta.dirname, '../../src')
  for (const f of [...(readdirSync(resolve(src, 'server'), { recursive: true }) as string[]).map((f) => `server/${f}`), 'vite/build-app.ts', 'vite/server-entry.ts', 'vite/preview.ts']) {
    if (f.endsWith('.ts')) expect(readFileSync(resolve(src, f), 'utf8'), f).not.toContain('cl-dev')
  }
}, 60_000)

test('a stateless component a stylesheet depends on (Tailwind scans it for classes) still reloads the browser', async () => {
  const tw = app()
  tw.w('src/app.css', 'p { color: red; }\n')
  tw.w('src/pages/index.tscl', "@import './../app.css'\n@import note from '../components/note.tscl'\n<h1>Home</h1>\n<note />\n")
  // Like @tailwindcss/vite: the stylesheet's transform watches the templates it reads classes from
  const scanner: Plugin = { name: 'scanner', transform(code, id) { if (id.split('?')[0]!.endsWith('/src/app.css')) { this.addWatchFile(resolve(tw.root, 'src/components/note.tscl')); return code } } }
  const s = await createServer({ root: tw.root, configFile: false, customLogger: quiet, plugins: [clarusjs(), scanner], server: { port: 0 } })
  await s.listen()
  try {
    const address = s.httpServer!.address()
    const url = `http://localhost:${typeof address === 'object' && address ? address.port : 0}`
    const got: HotPayload[] = []
    const hot = s.environments.client.hot
    const send = hot.send.bind(hot)
    hot.send = ((p: HotPayload) => { got.push(p); send(p) }) as typeof hot.send
    await fetch(`${url}/`)
    await fetch(`${url}/src/app.css`, { headers: { accept: 'text/css' } }) // the browser's <link>: its graph now has note.tscl
    expect(s.environments.client.moduleGraph.getModulesByFile(normalizePath(resolve(tw.root, 'src/components/note.tscl')))?.size).toBeGreaterThan(0)
    tw.w('src/components/note.tscl', '<p class="mt-4">changed</p>\n')
    await until(() => got.some((p) => p.type === 'full-reload'))
    expect(got).toContainEqual(expect.objectContaining({ type: 'full-reload' }))
  } finally {
    await s.close()
  }
}, 20_000)

test('an app with no <style> at startup: a style added later is linked and served without restarting', async () => {
  const bare = app() // no component has a <style>
  const s = await createServer({ root: bare.root, configFile: false, customLogger: quiet, plugins: [clarusjs()], server: { port: 0 } })
  await s.listen()
  try {
    const address = s.httpServer!.address()
    const url = `http://localhost:${typeof address === 'object' && address ? address.port : 0}`
    await fetch(`${url}/`)
    bare.w('src/components/note.tscl', '<p>note</p>\n<style>\n  p { color: rgb(1, 2, 3); }\n</style>\n')
    let html = '', css = ''
    for (let i = 0; i < 40 && !/rgb\(1, 2, 3\)/.test(css); i++) {
      html = await (await fetch(`${url}/`)).text()
      const href = /<link rel="stylesheet" href="([^"]*note\.tscl\.css)"/.exec(html)?.[1]
      css = href ? await (await fetch(url + href, { headers: { accept: 'text/css' } })).text() : ''
      await new Promise((r) => setTimeout(r, 100))
    }
    expect(html).toContain('/src/components/note.tscl.css')
    expect(css).toMatch(/rgb\(1, 2, 3\)/)
  } finally {
    await s.close()
  }
}, 30_000)

test('#728 dev: a page links one stylesheet per styled component it uses, served by Vite; a style-only edit updates just that one', async () => {
  const st = app()
  st.w('src/components/note.tscl', '<p>note</p>\n<style scoped>\n  p { color: rgb(1, 1, 1); }\n</style>\n')
  st.w('src/components/unused.tscl', '<i>unused</i>\n<style>\n  i { color: red; }\n</style>\n')
  const s = await createServer({ root: st.root, configFile: false, customLogger: quiet, plugins: [clarusjs()], server: { port: 0 } })
  await s.listen()
  try {
    const address = s.httpServer!.address()
    const url = `http://localhost:${typeof address === 'object' && address ? address.port : 0}`
    const got: HotPayload[] = []
    const hot = s.environments.client.hot
    const send = hot.send.bind(hot)
    hot.send = ((p: HotPayload) => { got.push(p); send(p) }) as typeof hot.send
    const html = await (await fetch(`${url}/`)).text()
    const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]!.replaceAll('&amp;', '&'))
    expect(links).toEqual(['/src/components/note.tscl.css']) // the page's styled components only; no unused one, no app-wide sheet
    const res = await fetch(url + links[0], { headers: { accept: 'text/css' } })
    expect(res.headers.get('content-type')).toMatch(/^text\/css/) // a stylesheet, not the module a JS import gets
    const css = await res.text()
    expect(css).not.toMatch(/^import /)
    expect(css).toMatch(/cl-c-[\w-]+[\s\S]*rgb\(1, 1, 1\)/) // scoped, as the server's markup is
    got.length = 0
    st.w('src/components/note.tscl', '<p>note</p>\n<style scoped>\n  p { color: rgb(9, 9, 9); }\n</style>\n')
    await until(() => got.some((p) => p.type === 'update'))
    const updates = got.flatMap((p) => (p.type === 'update' ? p.updates : []))
    expect(updates).toContainEqual(expect.objectContaining({ type: 'css-update', path: expect.stringMatching(/^\/src\/components\/note\.tscl\.css(\?|$)/) }))
    expect(got.some((p) => p.type === 'full-reload')).toBe(false) // the markup didn't change: no reload
    expect(await (await fetch(url + links[0], { headers: { accept: 'text/css' } })).text()).toMatch(/rgb\(9, 9, 9\)/)
  } finally {
    await s.close()
  }
}, 30_000)

test('#728 dev: a style-only edit to an island updates its stylesheet without swapping the island (its state stays)', async () => {
  const st = app()
  st.w('src/components/counter.tscl', '<script>\n  let count = state(0)\n</script>\n<button (click)="count++">{{ count }}</button>\n<style scoped>\n  button { color: rgb(1, 1, 1); }\n</style>\n')
  const s = await createServer({ root: st.root, configFile: false, customLogger: quiet, plugins: [clarusjs()], server: { port: 0 } })
  await s.listen()
  try {
    const address = s.httpServer!.address()
    const url = `http://localhost:${typeof address === 'object' && address ? address.port : 0}`
    const got: HotPayload[] = []
    const hot = s.environments.client.hot
    const send = hot.send.bind(hot)
    hot.send = ((p: HotPayload) => { got.push(p); send(p) }) as typeof hot.send
    await fetch(`${url}/`)
    await fetch(`${url}/src/components/counter.tscl?import`) // the island, loaded by the browser
    await fetch(`${url}/src/components/counter.tscl.css`, { headers: { accept: 'text/css' } })
    got.length = 0
    st.w('src/components/counter.tscl', '<script>\n  let count = state(0)\n</script>\n<button (click)="count++">{{ count }}</button>\n<style scoped>\n  button { color: rgb(9, 9, 9); }\n</style>\n')
    await until(() => got.some((p) => p.type === 'update'))
    const updates = got.flatMap((p) => (p.type === 'update' ? p.updates : []))
    expect(updates.map((u) => u.type)).toEqual(['css-update'])
    expect(got.some((p) => p.type === 'full-reload')).toBe(false)
  } finally {
    await s.close()
  }
}, 30_000)

test('#728 dev: a component stylesheet outside server.fs.allow is never served (no reading .tscl files elsewhere on disk)', async () => {
  const outside = mkdtempSync(resolve(tmpdir(), 'clarus-outside-'))
  writeFileSync(resolve(outside, 'secret.tscl'), '<p>x</p>\n<style>\n  p { color: rgb(6, 6, 6); }\n</style>\n')
  const st = app()
  const s = await createServer({ root: st.root, configFile: false, customLogger: quiet, plugins: [clarusjs()], server: { port: 0, fs: { allow: [st.root] } } })
  await s.listen()
  try {
    const address = s.httpServer!.address()
    const url = `http://localhost:${typeof address === 'object' && address ? address.port : 0}`
    const res = await fetch(`${url}/@fs${normalizePath(resolve(outside, 'secret.tscl'))}.css`, { headers: { accept: 'text/css' } })
    expect(await res.text()).not.toMatch(/rgb\(6, 6, 6\)/)
  } finally {
    await s.close()
  }
}, 30_000)

// Review on #726: edits the style-only path must not take
async function devServer(setup: (w: ReturnType<typeof app>['w']) => void, more: Plugin[] = [], base = '/') {
  const st = app()
  setup(st.w)
  const s = await createServer({ root: st.root, base, configFile: false, customLogger: quiet, plugins: [clarusjs(), ...more], server: { port: 0 } })
  await s.listen()
  const address = s.httpServer!.address()
  const url = `http://localhost:${typeof address === 'object' && address ? address.port : 0}`
  const got: HotPayload[] = []
  const hot = s.environments.client.hot
  const send = hot.send.bind(hot)
  hot.send = ((p: HotPayload) => { got.push(p); send(p) }) as typeof hot.send
  return { st, s, url, got }
}

test('review: a component whose <style> was empty is linked already; its first rule reaches the page as a stylesheet update', async () => {
  const { st, s, url, got } = await devServer((w) => w('src/components/note.tscl', '<p>note</p>\n<style>\n</style>\n'))
  try {
    expect(await (await fetch(`${url}/`)).text()).toContain('/src/components/note.tscl.css')
    await fetch(`${url}/src/components/note.tscl.css`, { headers: { accept: 'text/css' } })
    got.length = 0
    st.w('src/components/note.tscl', '<p>note</p>\n<style>\n  p { color: rgb(4, 4, 4); }\n</style>\n')
    await until(() => got.some((p) => p.type === 'update'))
    expect(got.flatMap((p) => (p.type === 'update' ? p.updates : [])).map((u) => u.type)).toContain('css-update')
    expect(await (await fetch(`${url}/src/components/note.tscl.css`, { headers: { accept: 'text/css' } })).text()).toMatch(/rgb\(4, 4, 4\)/)
  } finally {
    await s.close()
  }
}, 30_000)

test('#1744 dev: emptying a <style> (every rule removed) takes its rules off the page as a stylesheet update', async () => {
  const { st, s, url, got } = await devServer((w) => w('src/components/note.tscl', '<p>note</p>\n<style>\n  p { color: rgb(3, 3, 3); }\n</style>\n'))
  try {
    expect(await (await fetch(`${url}/`)).text()).toContain('/src/components/note.tscl.css')
    expect(await (await fetch(`${url}/src/components/note.tscl.css`, { headers: { accept: 'text/css' } })).text()).toMatch(/rgb\(3, 3, 3\)/)
    got.length = 0
    st.w('src/components/note.tscl', '<p>note</p>\n<style>\n</style>\n')
    await until(() => got.some((p) => p.type === 'update' || p.type === 'full-reload' || (p.type === 'custom' && p.event === 'clarusjs:reload')))
    const css = await (await fetch(`${url}/src/components/note.tscl.css`, { headers: { accept: 'text/css' } })).text()
    const page = await (await fetch(`${url}/`)).text()
    // A stylesheet update, no entry rebuild: an empty <style> stays linked (as one that starts empty), its sheet now empty.
    expect(got.flatMap((p) => (p.type === 'update' ? p.updates : [])).map((u) => u.type)).toEqual(['css-update'])
    expect(css).not.toMatch(/rgb\(3, 3, 3\)/)
    expect(page).toContain('/src/components/note.tscl.css')
  } finally {
    await s.close()
  }
}, 30_000)

test('review: an island gaining its first <style> reloads the page (its swap adds no <link>)', async () => {
  const { st, s, url, got } = await devServer(() => {})
  try {
    await fetch(`${url}/`)
    await fetch(`${url}/src/components/counter.tscl?import`)
    got.length = 0
    st.w('src/components/counter.tscl', '<script>\n  let count = state(0)\n</script>\n<button (click)="count++">{{ count }}</button>\n<style scoped>\n  button { color: rgb(5, 5, 5); }\n</style>\n')
    await until(() => got.some((p) => p.type === 'full-reload'))
    expect(got.some((p) => p.type === 'full-reload')).toBe(true)
  } finally {
    await s.close()
  }
}, 30_000)

test('review: <style> text inside a <script> is script: changing it is not a style-only edit', async () => {
  const { st, s, url, got } = await devServer((w) => w('src/components/counter.tscl', "<script>\n  let html = state('<style>A</style>')\n</script>\n<button (click)=\"html = ''\">{{ html }}</button>\n<style scoped>\n  button { color: red; }\n</style>\n"))
  try {
    await fetch(`${url}/`)
    await fetch(`${url}/src/components/counter.tscl?import`)
    got.length = 0
    st.w('src/components/counter.tscl', "<script>\n  let html = state('<style>B</style>')\n</script>\n<button (click)=\"html = ''\">{{ html }}</button>\n<style scoped>\n  button { color: red; }\n</style>\n")
    await until(() => got.some((p) => p.type === 'update' && p.updates.some((u) => u.type === 'js-update')))
    expect(got.flatMap((p) => (p.type === 'update' ? p.updates : [])).some((u) => u.type === 'js-update')).toBe(true) // the island updates itself
  } finally {
    await s.close()
  }
}, 30_000)

test("#824: an edit to a <style> inside markup (a page's <head>) is not style-only: the page reloads", async () => {
  const head = (c: string) => `<html><head><style>h1 { color: ${c}; }</style></head><body><h1>Home</h1></body></html>\n<style>\n  p { color: red; }\n</style>\n`
  const { st, s, url, got } = await devServer((w) => w('src/pages/index.tscl', head('blue')))
  try {
    await fetch(`${url}/`)
    got.length = 0
    st.w('src/pages/index.tscl', head('green'))
    await until(() => got.some((p) => p.type === 'full-reload'))
    expect(got.some((p) => p.type === 'full-reload')).toBe(true)
    expect(await (await fetch(`${url}/`)).text()).toContain('color: green')
  } finally {
    await s.close()
  }
}, 30_000)

test('#889: a style-only edit stays CSS-only when another plugin transforms .tscl before clarusjs (highlightTemplates)', async () => {
  const st = app()
  st.w('src/components/note.tscl', '<p>note</p>\n<style scoped>\n  p { color: rgb(1, 1, 1); }\n</style>\n')
  const pre: Plugin = { name: 'pre', enforce: 'pre', transform: (code, id) => (id.endsWith('.tscl') ? code.replace('<p>note</p>', '<p>note!</p>') : null) }
  const s = await createServer({ root: st.root, configFile: false, customLogger: quiet, plugins: [pre, clarusjs()], server: { port: 0 } })
  await s.listen()
  try {
    const address = s.httpServer!.address()
    const url = `http://localhost:${typeof address === 'object' && address ? address.port : 0}`
    const got: HotPayload[] = []
    const hot = s.environments.client.hot
    const send = hot.send.bind(hot)
    hot.send = ((p: HotPayload) => { got.push(p); send(p) }) as typeof hot.send
    const html = await (await fetch(`${url}/`)).text()
    expect(html).toContain('note!')
    const link = html.match(/<link rel="stylesheet" href="([^"]+)"/)![1]!.replaceAll('&amp;', '&')
    await fetch(url + link, { headers: { accept: 'text/css' } }) // the browser loads the page's stylesheet
    got.length = 0
    st.w('src/components/note.tscl', '<p>note</p>\n<style scoped>\n  p { color: rgb(9, 9, 9); }\n</style>\n')
    await until(() => got.some((p) => p.type === 'update' || p.type === 'full-reload'))
    await new Promise((r) => setTimeout(r, 200))
    expect(got.some((p) => p.type === 'full-reload')).toBe(false)
    expect(got.flatMap((p) => (p.type === 'update' ? p.updates : []))).toContainEqual(expect.objectContaining({ type: 'css-update' }))
  } finally {
    await s.close()
  }
}, 30_000)

// Dev soft reload: a tab whose dev script registered (clarusjs:soft) gets clarusjs:reload, and morphs the page in place;
// any other tab (Vite's error page, a tab still loading) still gets a full reload.
type Msg = { type: string; event?: string; data?: { t: number; islands: string[] }; updates?: { type: string; path: string; timestamp: number }[] }
async function tab(s: ViteDevServer, url: string, register = true) {
  const ws = new WebSocket(`${url.replace(/^http/, 'ws')}${s.config.base}?token=${s.config.webSocketToken}`, 'vite-hmr')
  const got: Msg[] = []
  ws.onmessage = (e) => { got.push(JSON.parse(String(e.data))) }
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail })
  if (register) ws.send(JSON.stringify({ type: 'custom', event: 'clarusjs:soft' }))
  await new Promise((r) => setTimeout(r, 100)) // the server has read it
  const soft = () => got.filter((m) => m.type === 'custom' && m.event === 'clarusjs:reload')
  const full = () => got.filter((m) => m.type === 'full-reload')
  return { got, soft, full, close: () => ws.close() }
}

test('soft reload: the event never renders stale server code (a page or a component it uses, fetched the moment it arrives, 20 times)', async () => {
  // A plugin after clarusjs whose hotUpdate takes a while (real work, I/O): the server's runner hears of the edit only
  // after it, so the page fetched on clarusjs:reload would render the old code unless the hook invalidated it already.
  const slow: Plugin = { name: 'slow', hotUpdate() { if (this.environment.name === 'ssr') return new Promise<void>((r) => setTimeout(r, 300)) } }
  const { st, s, url } = await devServer(() => {}, [slow])
  const t = await tab(s, url)
  try {
    expect(await (await fetch(`${url}/`)).text()).toContain('>Home</h1>')
    for (let i = 1; i <= 20; i++) {
      const before = t.soft().length
      // Odd: the page itself; even: a stateless component it uses (cached in the server's runner).
      if (i % 2) st.w('src/pages/index.tscl', `@import counter from '../components/counter.tscl'\n@import note from '../components/note.tscl'\n<h1>Home ${i}</h1>\n<note />\n<counter />\n`)
      else st.w('src/components/note.tscl', `<p>note ${i}</p>\n`)
      const html = await new Promise<string>((ok, fail) => {
        const timer = setTimeout(() => fail(new Error(`no clarusjs:reload for edit ${i}`)), 10_000)
        const poll = setInterval(() => {
          if (t.soft().length <= before) return
          clearInterval(poll)
          clearTimeout(timer)
          fetch(`${url}/`).then((r) => r.text()).then(ok, fail)
        }, 1)
      })
      expect(html, `edit ${i}`).toContain(i % 2 ? `>Home ${i}</h1>` : `>note ${i}</p>`)
      await new Promise((r) => setTimeout(r, 30))
    }
    expect(t.full()).toEqual([])
  } finally {
    t.close()
    await s.close()
  }
}, 60_000)

const waitFor = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 50)) }

test('soft reload: a page edit sends registered tabs clarusjs:reload and the others a full reload', async () => {
  const { st, s, url } = await devServer(() => {})
  const reg = await tab(s, url)
  const other = await tab(s, url, false)
  try {
    await fetch(`${url}/`)
    st.w('src/pages/index.tscl', "@import note from '../components/note.tscl'\n<h1>Changed</h1>\n<note />\n")
    await waitFor(() => reg.soft().length > 0 && other.full().length > 0)
    expect(reg.soft()[0]!.data).toEqual({ t: expect.any(Number), islands: [] })
    expect(reg.full()).toEqual([])
    expect(other.soft()).toEqual([])
    expect(other.full()).toHaveLength(1)
  } finally {
    reg.close()
    other.close()
    await s.close()
  }
}, 30_000)

test("soft reload: an island edit lists the island (its swap replaces it) with the update's timestamp; no full reload", async () => {
  const { st, s, url } = await devServer(() => {})
  const reg = await tab(s, url)
  try {
    await fetch(`${url}/`)
    await fetch(`${url}/src/components/counter.tscl?import`) // the browser loaded the island
    st.w('src/components/counter.tscl', '<script>\n  let count = state(0)\n</script>\n<button (click)="count++">n = {{ count }}</button>\n')
    await waitFor(() => reg.soft().length > 0 && reg.got.some((m) => m.type === 'update'))
    const update = reg.got.find((m) => m.type === 'update')!.updates!
    expect(update.map((u) => u.path)).toContain('/src/components/counter.tscl')
    expect(reg.soft()[0]!.data).toEqual({ t: update[0]!.timestamp, islands: ['/src/components/counter.tscl'] })
    expect(reg.full()).toEqual([])
  } finally {
    reg.close()
    await s.close()
  }
}, 30_000)

test('soft reload: an island gaining its first <style> is a soft reload (the head gets its link) and a swap, not a full reload', async () => {
  const { st, s, url } = await devServer(() => {})
  const reg = await tab(s, url)
  try {
    await fetch(`${url}/`)
    await fetch(`${url}/src/components/counter.tscl?import`)
    st.w('src/components/counter.tscl', '<script>\n  let count = state(0)\n</script>\n<button (click)="count++">{{ count }}</button>\n<style scoped>\n  button { color: rgb(5, 5, 5); }\n</style>\n')
    await waitFor(() => reg.soft().length > 0 && reg.got.some((m) => m.type === 'update'))
    expect(reg.soft()[0]!.data!.islands).toEqual(['/src/components/counter.tscl'])
    expect(reg.full()).toEqual([])
    expect(await (await fetch(`${url}/`)).text()).toContain('/src/components/counter.tscl.css')
  } finally {
    reg.close()
    await s.close()
  }
}, 30_000)

test('soft reload: a .ts an island and a page loader both import re-renders the page too, the island listed', async () => {
  const { st, s, url } = await devServer((w) => {
    w('src/shared.ts', "export const word = 'one'\n")
    w('src/components/counter.tscl', "<script>\n  import { word } from '../shared.ts'\n  let count = state(0)\n</script>\n<button (click)=\"count++\">{{ word }} {{ count }}</button>\n")
    w('src/pages/index.load.ts', "import { word } from '../shared.ts'\nexport const load = () => ({ word })\n")
    w('src/pages/index.tscl', "@import counter from '../components/counter.tscl'\n@input word: string\n<h1>{{ word }}</h1>\n<counter />\n")
  })
  const reg = await tab(s, url)
  try {
    expect(await (await fetch(`${url}/`)).text()).toMatch(/>one<\/h1>/)
    await fetch(`${url}/src/components/counter.tscl?import`)
    await fetch(`${url}/src/shared.ts`)
    st.w('src/shared.ts', "export const word = 'two'\n")
    await waitFor(() => reg.soft().length > 0)
    expect(reg.soft()[0]!.data!.islands).toEqual(['/src/components/counter.tscl'])
    expect(await (await fetch(`${url}/`)).text()).toMatch(/>two<\/h1>/)
  } finally {
    reg.close()
    await s.close()
  }
}, 30_000)

test('soft reload: a stateless component a stylesheet watches (Tailwind) is a soft reload for registered tabs, full for others', async () => {
  const scanner: Plugin = { name: 'scanner', transform(code, id) { if (id.split('?')[0]!.endsWith('/src/app.css')) { this.addWatchFile(resolve(id.split('?')[0]!, '../components/note.tscl')); return code } } }
  const { st, s, url } = await devServer((w) => {
    w('src/app.css', 'p { color: red; }\n')
    w('src/pages/index.tscl', "@import './../app.css'\n@import note from '../components/note.tscl'\n<h1>Home</h1>\n<note />\n")
  }, [scanner])
  const reg = await tab(s, url)
  const other = await tab(s, url, false)
  try {
    await fetch(`${url}/`)
    await fetch(`${url}/src/app.css`, { headers: { accept: 'text/css' } })
    st.w('src/components/note.tscl', '<p class="mt-4">changed</p>\n')
    await waitFor(() => reg.soft().length > 0 && other.full().length > 0)
    expect(reg.soft()).toHaveLength(1)
    expect(reg.full()).toEqual([])
    expect(other.full()).toHaveLength(1)
  } finally {
    reg.close()
    other.close()
    await s.close()
  }
}, 30_000)

test('soft reload: a +layout.tscl or a component added sends registered tabs clarusjs:reload', async () => {
  const { st, s, url } = await devServer((w) => w('src/pages/docs/a.tscl', '<h1>A</h1>\n<site-card />\n'))
  const reg = await tab(s, url)
  try {
    await fetch(`${url}/docs/a`)
    st.w('src/pages/docs/+layout.tscl', '<div class="frame"><slot /></div>\n')
    await waitFor(() => reg.soft().length > 0)
    expect(reg.soft()).toHaveLength(1)
    st.w('src/components/site-card.tscl', '<p>card</p>\n')
    await waitFor(() => reg.soft().length > 1)
    expect(reg.soft()).toHaveLength(2)
    expect(reg.full()).toEqual([])
  } finally {
    reg.close()
    await s.close()
  }
}, 30_000)

test('soft reload: every HTML page loads the dev script first in <head>, once, even with @vite/client already there', async () => {
  const { s, url } = await devServer((w) => {
    w('src/pages/doc.tscl', '<!doctype html><html><head><meta charset="utf-8"><script inline type="module" src="/@vite/client"></script><title>D</title></head><body><p>d</p></body></html>\n')
  })
  try {
    for (const path of ['/', '/doc']) {
      const html = await (await fetch(url + path)).text()
      expect(html.match(/cl-dev\.js/g)?.length, html.slice(0, 600)).toBe(1)
      expect(html, path).toMatch(/<head>(<meta charset="utf-8">)?<script type="module" src="\/cl-dev\.js"><\/script>/)
      expect(html.match(/@vite\/client/g), path).toHaveLength(1)
    }
    const js = await fetch(`${url}/cl-dev.js`)
    expect(js.status).toBe(200)
    const code = await js.text()
    expect(code).toContain('clarusjs:soft')
    // The dev script and the islands' swaps share one hot runtime (one queue, one render per edit).
    const island = await (await fetch(`${url}/src/components/counter.tscl?import`)).text()
    const hot = /import \{ swap as __cl_swap \} from "([^"]+)"/.exec(island)?.[1]
    expect(hot).toBeTruthy()
    expect(code).toContain(`from "${hot}"`)
  } finally {
    await s.close()
  }
}, 30_000)

// A plugin that adds a tag to the page in dev, as the Vite DevTools hub adds its dock.
const hubTag = (src: string): Plugin => ({ name: 'hub-tag', transformIndexHtml: () => [{ tag: 'script', attrs: { type: 'module', src }, injectTo: 'head' }] })

test("dev pages run Vite's transformIndexHtml: a plugin's head tag is on the page, @vite/client once", async () => {
  const { s, url } = await devServer((w) => {
    w('src/pages/doc.tscl', '<!doctype html><html><head><meta charset="utf-8"><script inline type="module" src="/@vite/client"></script><title>D</title></head><body><p>d</p></body></html>\n')
  }, [hubTag('/__hub.js')])
  try {
    for (const path of ['/', '/doc']) {
      const html = await (await fetch(url + path)).text()
      expect(html.match(/src="\/__hub\.js"/g), path).toHaveLength(1)
      expect(html.match(/@vite\/client/g), path).toHaveLength(1)
      expect(html, path).toMatch(/<head>(<meta charset="utf-8">)?<script type="module" src="\/cl-dev\.js"><\/script>/)
    }
  } finally {
    await s.close()
  }
}, 30_000)

test('review: transformIndexHtml tags keep their place: head-prepend before the page\'s head, body-prepend before its body, appends at the ends', async () => {
  const placed: Plugin = { name: 'placed', transformIndexHtml: () => (['head-prepend', 'head', 'body-prepend', 'body'] as const).map((injectTo) => ({ tag: 'script', attrs: { 'data-at': injectTo }, children: '', injectTo })) }
  const { s, url } = await devServer((w) => {
    w('src/pages/doc.tscl', '<!doctype html><html><head><meta charset="utf-8"><title>D</title></head><body><p>d</p></body></html>\n')
  }, [placed])
  try {
    const html = await (await fetch(url + '/doc')).text()
    const at = (k: string) => html.indexOf(k)
    expect(at('data-at="head-prepend"')).toBeGreaterThan(at('cl-dev.js'))
    expect(at('data-at="head-prepend"')).toBeLessThan(at('<title>'))
    expect(at('data-at="head"')).toBeGreaterThan(at('<title>'))
    expect(at('data-at="head"')).toBeLessThan(at('</head>'))
    expect(at('data-at="body-prepend"')).toBeGreaterThan(at('<body>'))
    expect(at('data-at="body-prepend"')).toBeLessThan(at('<p>d</p>'))
    expect(at('data-at="body"')).toBeGreaterThan(at('<p>d</p>'))
  } finally {
    await s.close()
  }
}, 30_000)

test("transformIndexHtml leaves fragments alone, and a plugin that throws doesn't stop the page", async () => {
  const st = app()
  const throws: Plugin = { name: 'throws', transformIndexHtml: () => { throw new Error('broken plugin') } }
  const errors: string[] = []
  const logger = { ...quiet, error: (m: string) => void errors.push(m) }
  const s = await createServer({ root: st.root, configFile: false, customLogger: logger, plugins: [clarusjs({ fragments: true }), hubTag('/__hub.js'), throws], server: { port: 0 } })
  await s.listen()
  try {
    const url = s.resolvedUrls!.local[0]!.replace(/\/$/, '')
    const page = await fetch(`${url}/`)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('cl-dev.js')
    expect(errors.join('\n')).toContain('broken plugin')
    expect(await (await fetch(`${url}/index.frag.html`)).text()).not.toContain('__hub.js')
  } finally {
    await s.close()
  }
}, 30_000)

test('transformIndexHtml keeps the base', async () => {
  const { s, url } = await devServer(() => {}, [hubTag('/docs/__hub.js')], '/docs/')
  try {
    const html = await (await fetch(`${url}/docs/`)).text()
    expect(html.match(/src="\/docs\/cl-dev\.js"/g)).toHaveLength(1)
    expect(html.match(/src="\/docs\/@vite\/client"/g)).toHaveLength(1)
    expect(html).toContain('src="/docs/__hub.js"')
  } finally {
    await s.close()
  }
}, 30_000)

test('soft reload: fragment responses carry no dev script', async () => {
  const st = app()
  const s = await createServer({ root: st.root, configFile: false, customLogger: quiet, plugins: [clarusjs({ fragments: true })], server: { port: 0 } })
  await s.listen()
  try {
    const url = s.resolvedUrls!.local[0]!.replace(/\/$/, '')
    expect(await (await fetch(`${url}/`)).text()).toContain('cl-dev.js')
    const frag = await fetch(`${url}/index.frag.html`)
    expect(frag.status).toBe(200)
    expect(await frag.text()).not.toContain('cl-dev')
  } finally {
    await s.close()
  }
}, 30_000)

test('soft reload: under base /sub/ the dev script is /sub/cl-dev.js, served, and tabs register on /sub/', async () => {
  const { st, s, url } = await devServer(() => {}, [], '/sub/')
  const reg = await tab(s, url)
  try {
    const html = await (await fetch(`${url}/sub/`)).text()
    expect(html).toContain('<script type="module" src="/sub/cl-dev.js">')
    const js = await fetch(`${url}/sub/cl-dev.js`)
    expect(js.status).toBe(200)
    expect(js.headers.get('content-type')).toMatch(/javascript/)
    st.w('src/pages/index.tscl', '<h1>Changed</h1>\n')
    await waitFor(() => reg.soft().length > 0)
    expect(reg.soft()).toHaveLength(1)
  } finally {
    reg.close()
    await s.close()
  }
}, 30_000)
