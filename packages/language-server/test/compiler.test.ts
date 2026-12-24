// Which compiler the server runs: the project's own clarusjs in a trusted workspace (when it has both compile and
// parse), else the one bundled with the server; never a mix, and never the project's code without trust.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { loadCompiler } from '../src/compiler.ts'

/** A project whose node_modules/clarusjs/compiler.js is `code`. */
function project(code: string): string {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-ls-compiler-'))
  writeFileSync(resolve(root, 'package.json'), '{"name":"app"}')
  const pkg = resolve(root, 'node_modules/clarusjs')
  mkdirSync(pkg, { recursive: true })
  writeFileSync(resolve(pkg, 'package.json'), JSON.stringify({ name: 'clarusjs', type: 'module', exports: { './compiler': './compiler.js' } }))
  writeFileSync(resolve(pkg, 'compiler.js'), code)
  return root
}

test('trusted, and the project\'s compiler has compile and parse: the project\'s', async () => {
  const root = project('export const compile = () => ({ code: "project" }); export const parse = () => ({}); export class ClarusError extends Error {}')
  const logs: string[] = []
  const c = await loadCompiler(root, true, (m) => logs.push(m))
  expect(c.source).toBe('project')
  expect(c.compile('', { file: 'a.tscl', target: 'client' }).code).toBe('project')
  expect(logs.join('\n')).toMatch(/project/)
})

test('untrusted: the bundled compiler, and the project\'s module is never imported', async () => {
  const root = project('globalThis.__clImported = true; export const compile = () => {}; export const parse = () => {}; export class ClarusError extends Error {}')
  const c = await loadCompiler(root, false, () => {})
  expect(c.source).toBe('bundled')
  expect((globalThis as { __clImported?: boolean }).__clImported).toBeUndefined()
})

test('trusted, but too old (no parse) or missing: the bundled compiler for both, logged', async () => {
  const logs: string[] = []
  expect((await loadCompiler(project('export const compile = () => {}; export class ClarusError extends Error {}'), true, (m) => logs.push(m))).source).toBe('bundled')
  expect(logs.join('\n')).toMatch(/bundled/)
  const empty = mkdtempSync(resolve(tmpdir(), 'cl-ls-empty-'))
  expect((await loadCompiler(empty, true, () => {})).source).toBe('bundled')
})

test('a clarusjs above the trusted folder (a parent\'s node_modules) is not the project\'s: the bundled one', async () => {
  const outer = project('globalThis.__clOuter = true; export const compile = () => {}; export const parse = () => {}; export class ClarusError extends Error {}')
  const inner = resolve(outer, 'app')
  mkdirSync(inner)
  writeFileSync(resolve(inner, 'package.json'), '{"name":"inner"}')
  const c = await loadCompiler(inner, true, () => {})
  expect(c.source).toBe('bundled')
  expect((globalThis as { __clOuter?: boolean }).__clOuter).toBeUndefined()
})

test('#879·2 review: an app in a trusted monorepo gets the clarusjs the monorepo hoisted; never one above the trusted folder', async () => {
  const good = 'export const compile = () => ({ code: "hoisted" }); export const parse = () => ({}); export class ClarusError extends Error {}'
  const mono = project(good)
  const app = resolve(mono, 'apps/web')
  mkdirSync(resolve(app, 'src'), { recursive: true })
  writeFileSync(resolve(app, 'package.json'), '{"name":"web"}')
  expect((await loadCompiler(app, true, () => {}, mono)).source).toBe('project')
  // the app opened as the trusted folder itself: the monorepo's is above it
  expect((await loadCompiler(app, true, () => {})).source).toBe('bundled')
  // and nothing without trust
  expect((await loadCompiler(app, false, () => {}, mono)).source).toBe('bundled')
})
