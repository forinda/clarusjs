// #803 / #805: Vite's console forwarding maps an error's stack frames to modules; a frame from a component whose only
// module-graph entry is file-only (its stylesheet watches it) crashed the dev server.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

test('#805: an error forwarded from the browser with a frame in a styled island not loaded yet is logged; the server stays up', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-fwd-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/components/boom-button.tscl', "<script>\n  let n = state(0)\n</script>\n<button (click)=\"n++\">{{ n }}</button>\n<style>\n  button { color: red; }\n</style>\n")
  w('src/pages/index.tscl', "@import boomButton from '../components/boom-button.tscl'\n<h1>Home</h1>\n<boom-button />\n")
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const errors: string[] = []
  const logger = { info() {}, warn() {}, warnOnce() {}, error: (m: string) => { errors.push(m) }, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  const crashes: unknown[] = []
  const crash = (e: unknown) => { crashes.push(e) }
  process.on('uncaughtException', crash)
  const s = await createServer({ root, configFile: false, customLogger: logger, plugins: [clarusjs()], server: { port: 0, forwardConsole: true } })
  try {
    await s.listen()
    const address = s.httpServer!.address()
    const port = typeof address === 'object' && address ? address.port : 0
    const url = `http://localhost:${port}`
    // The page and the island's stylesheet load; the island's module doesn't (it attaches later).
    expect(await (await fetch(`${url}/`)).text()).toContain('/src/components/boom-button.tscl.css')
    await fetch(`${url}/src/components/boom-button.tscl.css`, { headers: { accept: 'text/css' } })
    // By its path's end: on Windows the temp folder's short name (RUNNER~1) isn't the path Vite keys the graph by
    const graph = s.environments.client.moduleGraph.fileToModulesMap
    const files = [...graph.keys()].filter((f) => f.endsWith('/src/components/boom-button.tscl'))
    expect(files, [...graph.keys()].join('\n')).toHaveLength(1)
    expect([...graph.get(files[0]!)!].map((m) => m.id)).toEqual([null]) // file-only
    const ws = new WebSocket(`ws://localhost:${port}/?token=${s.config.webSocketToken}`, 'vite-hmr')
    await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail })
    ws.send(JSON.stringify({ type: 'custom', event: 'vite:forward-console', data: { type: 'error', data: { name: 'Error', message: 'boom', stack: 'Error: boom\n    at go (/src/components/boom-button.tscl:3:24)' } } }))
    for (let i = 0; i < 100 && !errors.some((e) => e.includes('boom')) && !crashes.length; i++) await new Promise((r) => setTimeout(r, 20))
    ws.close()
    expect(crashes).toEqual([])
    expect(errors.join('\n')).toMatch(/Error.*boom[\s\S]*boom-button\.tscl:3:24/)
    expect((await fetch(`${url}/`)).status).toBe(200)
  } finally {
    process.off('uncaughtException', crash)
    await s.close()
  }
}, 30_000)
