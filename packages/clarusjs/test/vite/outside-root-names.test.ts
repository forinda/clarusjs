// Components and stylesheets from a package that resolves outside the app's root (a pnpm workspace: or link:
// dependency): their built names must not spell out the folders between the root and the package.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import { sourceName } from '../../src/vite/shared.ts'

test('files from a package outside the root are named by the package, not by the path to it', async () => {
  const top = mkdtempSync(resolve(tmpdir(), 'clarusjs-outside-'))
  const root = resolve(top, 'deep/nested/app')
  const lib = resolve(top, 'private-folder/acme-lib')
  const w = (path: string, text: string) => { mkdirSync(resolve(path, '..'), { recursive: true }); writeFileSync(path, text) }
  w(resolve(lib, 'package.json'), JSON.stringify({ name: 'acme-lib', version: '1.0.0', type: 'module', exports: { './*': './src/*' } }))
  w(resolve(lib, 'src/theme.css'), '.acme { color: rebeccapurple }')
  w(resolve(lib, 'src/counter.tscl'), "@import './theme.css'\n<script>\n  let n = state(0)\n</script>\n<button class=\"acme\" (click)=\"n++\">{{ n }}</button>")
  w(resolve(root, 'src/pages/index.tscl'), "@import counter from 'acme-lib/counter.tscl'\n<html><head><title>Home</title></head><body><counter /></body></html>")
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(lib, resolve(root, 'node_modules/acme-lib'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  const out = resolve(root, 'dist/client')
  const files = (readdirSync(out, { recursive: true }) as string[]).map((f) => f.split(/[\\/]/).join('/'))
  const texts = files.filter((f) => /\.(html|js|css|json)$/.test(f)).map((f) => readFileSync(resolve(out, f), 'utf8'))
  for (const text of [...files, ...texts]) {
    expect(text).not.toContain('private-folder')
    expect(text).not.toContain('clarusjs-outside-')
    expect(text).not.toContain('_/_/')
  }
  const html = readFileSync(resolve(out, 'index.html'), 'utf8')
  const sheet = /<link rel="stylesheet" href="\/([^"]+)"/.exec(html)?.[1]
  const island = /<cl-island[^>]* src="\/([^"]+)"/.exec(html)?.[1]
  expect(sheet && island).toBeTruthy()
  for (const file of [sheet!, island!]) expect(files).toContain(file)
  expect(island).toContain('acme-lib/src/counter')
}, 120_000)

test('a file outside the root with no package.json is named by a hash of its folder, plus its own name', () => {
  expect(sourceName('/nowhere/deep/app', '/nowhere/private-folder/widget.tscl')).toMatch(/^_\/[0-9a-f]{8}\/widget\.tscl$/)
  // in-root names are unchanged
  expect(sourceName('/nowhere/app', '/nowhere/app/src/components/counter.tscl')).toBe('src/components/counter.tscl')
})
