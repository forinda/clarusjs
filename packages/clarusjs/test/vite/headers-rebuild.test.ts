// #1857 review: with build.emptyOutDir off, _headers is the build's own each time: the last build's is never built on,
// and one another Vite plugin emits into the output is kept, with its rules' .html copies.
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, type Plugin } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

function site(): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-headers-rebuild-'))
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/index.tscl'), '<h1>Home</h1>')
  writeFileSync(resolve(root, 'src/pages/about.tscl'), '<h1>About</h1>')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}

test('a rebuild into a kept output folder writes the same _headers', async () => {
  const root = site()
  const build = async () => (await createBuilder({ root, configFile: false, logLevel: 'silent', build: { emptyOutDir: false }, plugins: [clarusjs({ headers: { '/about': { 'X-A': '1' } } })] })).buildApp()
  await build()
  const first = readFileSync(resolve(root, 'dist/client/_headers'), 'utf8')
  await build()
  expect(readFileSync(resolve(root, 'dist/client/_headers'), 'utf8')).toBe(first)
}, 120_000)

test('a _headers another Vite plugin emits is kept, its rules first', async () => {
  const root = site()
  const emits: Plugin = { name: 'emits-headers', generateBundle() { if (this.environment.name === 'client') this.emitFile({ type: 'asset', fileName: '_headers', source: '/about\n  X-Mine: 1\n' }) } }
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', build: { emptyOutDir: false }, plugins: [emits, clarusjs()] })).buildApp()
  const text = readFileSync(resolve(root, 'dist/client/_headers'), 'utf8')
  expect(text.startsWith('/about\n  X-Mine: 1\n')).toBe(true)
  expect(text).toContain('/about.html\n  X-Mine: 1\n')
}, 120_000)
