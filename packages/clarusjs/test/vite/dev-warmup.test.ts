// #889 P10: once the dev server listens, it loads the server entry in the SSR runner and transforms its pages (lazy
// imports there: transformed, not run), before anyone asks, so the first page a person opens after "ready" doesn't
// wait for that compile. No page is rendered, so no load() runs until a request does.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

test('#889 P10: the server entry is loaded and its pages transformed right after listen, with no page rendered', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-dev-warmup-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/index.load.ts', "export function load() { (globalThis as { __loaded?: number }).__loaded = 1; return {} }\n")
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  try {
    await server.listen()
    // found by its path's end: on Windows a temp folder's real path can differ from tmpdir()'s (short names, junctions)
    const transformed = () => [...server.environments.ssr.moduleGraph.idToModuleMap.values()].some((m) => m.file?.endsWith('/src/pages/index.tscl') && !!m.transformResult)
    let warm = false
    for (let i = 0; i < 400 && !warm; i++) {
      warm = transformed()
      if (!warm) await new Promise((done) => setTimeout(done, 50))
    }
    expect(warm).toBe(true)
    expect((globalThis as { __loaded?: number }).__loaded).toBeUndefined()
  } finally {
    await server.close()
  }
}, 60_000)

test('#889 P10: a page that fails to compile at warm-up still reports its error on the request, and recovers once fixed', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-dev-warmup-broken-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>{{ </h1>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  try {
    await server.listen()
    await new Promise((done) => setTimeout(done, 1000)) // the warm-up has failed by now
    const url = server.resolvedUrls!.local[0]!
    const first = await fetch(url)
    expect(first.status).toBe(500)
    expect(await first.text()).toContain('index.tscl:1')
    w('src/pages/index.tscl', '<h1>Fixed</h1>\n')
    let html = ''
    for (let i = 0; i < 50 && !html.includes('>Fixed</h1>'); i++) {
      await new Promise((done) => setTimeout(done, 100))
      html = await (await fetch(url)).text()
    }
    expect(html).toContain('>Fixed</h1>')
  } finally {
    await server.close()
  }
}, 30_000)
