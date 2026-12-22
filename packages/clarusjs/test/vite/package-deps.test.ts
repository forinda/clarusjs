// #1166: Vite's dependency scan never reads .tscl files under node_modules, so a package part's imports loaded raw
// (/node_modules/...) next to the app's pre-bundled copies: two copies of one module (ProseMirror's model, whose
// classes are compared by identity). The plugin lists the parts' imports for pre-bundling, so both get one copy.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

let root = ''
const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }

beforeAll(() => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-pkg-deps-'))
  w('package.json', JSON.stringify({ name: 'app', private: true, dependencies: { '@clarusjs/fake-ed': '1.0.0', 'fake-model': '1.0.0' } }))
  w('node_modules/fake-model/package.json', JSON.stringify({ name: 'fake-model', version: '1.0.0', type: 'module', exports: { '.': './index.js' } }))
  w('node_modules/fake-model/index.js', 'export class Node {}\n')
  w('node_modules/@clarusjs/fake-ed/package.json', JSON.stringify({ name: '@clarusjs/fake-ed', version: '1.0.0', type: 'module', dependencies: { 'fake-model': '1.0.0' }, exports: { '.': './dist/index.js', './core': './dist/core.js', './parts/*': './parts/*' } }))
  w('node_modules/@clarusjs/fake-ed/dist/index.js', "export { make } from './core.js'\n")
  w('node_modules/@clarusjs/fake-ed/dist/core.js', "import { Node } from 'fake-model'\nexport const make = () => new Node()\n")
  w('node_modules/@clarusjs/fake-ed/parts/field.tscl', "<script lang=\"ts\">\n  import { make } from '@clarusjs/fake-ed/core'\n  import type { Node } from 'fake-model'\n  let n = state(0)\n  function go() { const x: Node = make(); n = n + (x ? 1 : 0) }\n</script>\n<button (click)=\"go()\">{{ n }}</button>\n")
  w('src/components/app-part.tscl', "<script lang=\"ts\">\n  import { make } from '@clarusjs/fake-ed'\n  let n = state(0)\n</script>\n<button (click)=\"n = make() ? n + 1 : n\">{{ n }}</button>\n")
  w('src/pages/index.tscl', "@import field from '@clarusjs/fake-ed/parts/field.tscl'\n<main><field /><app-part /></main>\n")
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
})

test("dev: a package part's imports come from the pre-bundled dependencies, as the app's do", async () => {
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  try {
    const base = server.resolvedUrls!.local[0]!
    const html = await (await fetch(base)).text()
    const src = /<cl-island c="field" src="([^"]+)"/.exec(html)?.[1]
    expect(src).toBeDefined()
    const code = await (await fetch(new URL(src!, base))).text()
    const imports = [...code.matchAll(/from ["']([^"']+)["']/g)].map((m) => m[1]!).filter((s) => s.includes('fake-'))
    expect(imports.length).toBeGreaterThan(0)
    for (const s of imports) expect(s).toMatch(/\/node_modules\/\.vite\/deps\//)
  } finally {
    await server.close()
  }
}, 60_000)

test('packageImports: bare runtime imports; the package by name, others through it; no types, parts, styles or clarusjs', async () => {
  const { packageImports } = await import('../../src/vite/plugin.ts')
  const file = resolve(root, 'part.tscl')
  writeFileSync(file, "@import other from './other.tscl'\n<script lang=\"ts\">\n  import { effect } from 'clarusjs/runtime'\n  import { a } from '@x/ed/core'\n  import type { T } from 'dep-types'\n  import { b, type C } from 'prosemirror-state'\n  import './side.css'\n  import other2 from '@x/ed/parts/b.tscl'\n  import { c } from './local.ts'\n</script>\n<p>x</p>\n")
  expect(packageImports([['@x/ed', file]])).toEqual(['@x/ed > prosemirror-state', '@x/ed/core'])
})

test('#1331 review: packageImports reads the template\'s @import of a module too (not its components or types)', async () => {
  const { packageImports } = await import('../../src/vite/plugin.ts')
  const file = resolve(root, 'directive.tscl')
  writeFileSync(file, "@import other from './other.tscl'\n@import { Node } from 'fake-model'\n@import type { T } from 'dep-types'\n<p>@import { x } from 'not-a-directive'</p>\n")
  expect(packageImports([['@x/ed', file]])).toEqual(['@x/ed > fake-model'])
})

test('#1331 review: packageImports skips a <style> block\'s @import, and reads an import with a comment in it', async () => {
  const { packageImports } = await import('../../src/vite/plugin.ts')
  const file = resolve(root, 'commented.tscl')
  writeFileSync(file, "<script>\n  import { Node } from /* c */ 'fake-model'\n  import /* x */ { y } from 'other-dep' // trailing\n</script>\n<p>x</p>\n<style>\n@import 'style-only';\n</style>\n")
  expect(packageImports([['@x/ed', file]])).toEqual(['@x/ed > fake-model', '@x/ed > other-dep'])
})
