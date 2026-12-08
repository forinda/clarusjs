// #53: in dev, a changed island swaps itself in place; a change only the server sees (a page, a layout, a stateless
// component) reloads the browser. Builds carry none of it.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer, normalizePath, type HotPayload, type Plugin, type ViteDevServer } from 'vite'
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
async function devServer(setup: (w: ReturnType<typeof app>['w']) => void) {
  const st = app()
  setup(st.w)
  const s = await createServer({ root: st.root, configFile: false, customLogger: quiet, plugins: [clarusjs()], server: { port: 0 } })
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
