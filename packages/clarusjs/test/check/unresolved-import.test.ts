// #2097: check resolves a .tscl file's @import as the build does, and reports one that points nowhere at its line and
// column: a stylesheet, a module, a component, through a path, an alias or a package.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'

vi.setConfig({ testTimeout: 30_000 }) // a whole TypeScript program per test (see cli.test.ts)
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-unresolved-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}
const unresolved = (files: Record<string, string>, viteAliases?: unknown) =>
  check({ root: project(files), typescript, lint: { 'multi-word-name': 'off' }, ...(viteAliases ? { viteAliases } : {}) }).diagnostics
    .filter((d) => d.message.startsWith('cannot resolve'))
    .map((d) => `${d.file}:${d.line}:${d.column} ${d.message}`)

test('a stylesheet, a module and a component that point nowhere are errors where they are written', () => {
  expect(unresolved({
    'src/pages/index.tscl': "@import './nowhere.css'\n@import { thing } from './nowhere.ts'\n@import ghost-card from '~/components/ghost-card.tscl'\n<p>Probe</p>\n",
  })).toEqual([
    "src/pages/index.tscl:1:1 cannot resolve './nowhere.css': no file, package or path alias (~/, tsconfig paths, resolve.alias) matches it",
    "src/pages/index.tscl:2:1 cannot resolve './nowhere.ts': no file, package or path alias (~/, tsconfig paths, resolve.alias) matches it",
    "src/pages/index.tscl:3:1 cannot resolve '~/components/ghost-card.tscl': no file, package or path alias (~/, tsconfig paths, resolve.alias) matches it",
  ])
})

test('a tsconfig alias that points elsewhere than the file is an error too (#2096 as it was found)', () => {
  expect(unresolved({
    'tsconfig.json': '{ "compilerOptions": { "paths": { "#style/*": ["./src/styles/*"] } } }',
    'src/client/app.css': 'h1 { color: red; }\n',
    'src/pages/index.tscl': "@import '#style/app.css'\n<p>Probe</p>\n",
  })).toEqual(["src/pages/index.tscl:1:1 cannot resolve '#style/app.css': no file, package or path alias (~/, tsconfig paths, resolve.alias) matches it"])
})

test('what resolves is fine: paths with or without an extension, root paths, aliases, packages, Vite regex aliases, queries and URLs', () => {
  expect(unresolved({
    'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
    'src/lib/name.ts': "export const name = 'x'\n",
    'src/lib/index.ts': "export const all = 1\n",
    'src/app.css': 'h1 { color: red; }\n',
    'src/components/user-card.tscl': '<p>Card</p>\n',
    'node_modules/some-esm-only/package.json': '{ "name": "some-esm-only", "type": "module", "exports": { ".": { "import": "./index.js" } } }',
    'node_modules/some-esm-only/index.js': 'export const x = 1\n',
    'src/pages/index.tscl': [
      "@import '../app.css'",
      "@import '/src/app.css'",
      "@import { name } from '../lib/name'",
      "@import { all } from '../lib'",
      "@import { name as n2 } from '@/lib/name.ts'",
      "@import user-card from '~/components/user-card.tscl?lazy'",
      "@import { x } from 'some-esm-only'",
      "@import { y } from 'virtual-thing/y'",
      "@import 'https://example.com/a.css'",
      '<p>{{ name }} {{ n2 }} {{ all }} {{ x }} {{ y }}</p>',
    ].join('\n') + '\n',
  }, [{ find: /^virtual-thing\//, replacement: '/somewhere/' }])).toEqual([])
})

import { symlinkSync } from 'node:fs'
import { createBuilder } from 'vite'
import clarusjs from '../../src/vite/plugin.ts'

test('vite build says the same, at the same place, for a relative path too', async () => {
  const root = project({ 'src/pages/index.tscl': "@import './nowhere.css'\n<p>Probe</p>\n" })
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  const built = (async () => (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp())()
  await expect(built).rejects.toThrow("src/pages/index.tscl:1:1 cannot resolve './nowhere.css': no file, package or path alias")
}, 120_000)
