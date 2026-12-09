// #889 P11: clarusjs linked from outside the app (pnpm link, a monorepo outside the root) is outside Vite's default
// server.fs.allow (the workspace root), so the runtime the dev pages load was refused.
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { expect, test } from 'vitest'

// Vite writes its default allow entry from the root's real path (on Windows runners the temp folder is a short name,
// C:/Users/RUNNER~1/…, and its real path the long one), so compare in both forms.
const forms = (p: string) => [p, realpathSync.native(p)].map((d) => d.replace(/\\/g, '/'))
import clarusjs from '../../src/vite/plugin.ts'

const app = () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-linked-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('package.json', '{ "name": "app", "private": true }')
  w('src/pages/index.tscl', '<script lang="ts">\nlet n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}

test('dev: the runtime is served when clarusjs lives outside the app, keeping Vite\'s default fs.allow', async () => {
  const root = app()
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  try {
    const url = server.resolvedUrls!.local[0]!
    const loader = await fetch(new URL('/cl-loader.js', url))
    expect(loader.status).toBe(200)
    // Its own imports (runtime/dom, …) are served by path, outside the app.
    const dep = /from\s+["']([^"']+)["']/.exec(await loader.text())?.[1]
    expect(dep).toBeTruthy()
    expect((await fetch(new URL(dep!, url))).status).toBe(200)
    expect(server.config.server.fs.allow.map((d) => d.replace(/\\/g, '/')).some((d) => forms(root).includes(d))).toBe(true)
  } finally {
    await server.close()
  }
}, 30_000)

test('dev: a project\'s own fs.allow is kept, with the runtime added', async () => {
  const root = app()
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0, fs: { allow: [resolve(root, 'src')] } }, plugins: [clarusjs()] })
  await server.listen()
  try {
    const url = server.resolvedUrls!.local[0]!
    expect((await fetch(new URL('/cl-loader.js', url))).status).toBe(200)
    // Not widened to the app root: only what the project allowed, plus the runtime.
    expect(server.config.server.fs.allow.map((d) => d.replace(/\\/g, '/')).some((d) => forms(root).includes(d))).toBe(false)
  } finally {
    await server.close()
  }
}, 30_000)

// Vite resolves the root through symlinks (and Windows short names, RUNNER~1) before computing its default allow list;
// a list computed from the root as given named a path no requested file is under, so dev pages got 403s on Windows.
test('dev: a root given through a symlink keeps Vite\'s default fs.allow (the real path)', async () => {
  const real = app()
  const root = resolve(mkdtempSync(resolve(tmpdir(), 'clarus-alias-')), 'app')
  symlinkSync(real, root, 'junction')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  try {
    const url = server.resolvedUrls!.local[0]!
    const page = await (await fetch(url)).text()
    expect(page).toContain('<button')
    // The island's module, a file under the app's real path.
    const src = /<cl-island[^>]* src="([^"]+)"/.exec(page)?.[1]
    expect(src).toBeTruthy()
    expect((await fetch(new URL(src!.replace(/&amp;/g, '&'), url))).status).toBe(200)
    expect((await fetch(new URL('/cl-loader.js', url))).status).toBe(200)
  } finally {
    await server.close()
  }
}, 30_000)
