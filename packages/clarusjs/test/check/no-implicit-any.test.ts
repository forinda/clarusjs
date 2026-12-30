// #2091: check keeps the project's noImplicitAny. Forcing it off changed TypeScript's inference (evolving arrays, a rest
// parameter's tuple from a spread), so a strict project got errors tsc doesn't give. A component's script may be plain
// JavaScript, so implicit-any errors are still left out in .tscl files, as before.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'

vi.setConfig({ testTimeout: 30_000 }) // a whole TypeScript program per test (see cli.test.ts)
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-implicit-any-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}
const compilerOptions = { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', strict: true, noEmit: true, lib: ['ES2023', 'DOM'] }

test('#2091 a strict project: evolving arrays and forwarded rest parameters check as tsc checks them', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions, include: ['src'] }),
    'src/lists.ts': "declare function item(): Promise<string>\nexport async function many() {\n  const xs = []\n  for (let i = 0; i < 3; i++) xs.push(await item())\n  return xs\n}\nexport const fetchFn: typeof fetch = (...args) => globalThis.fetch(...args)\n",
    'src/pages/index.tscl': '<script>\n  function label(x) { return String(x) }\n</script>\n<p>{{ label(1) }}</p>\n',
  })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}: ${d.message}`)).toEqual([])
  expect(JSON.parse(readFileSync(resolve(root, '.clarusjs/tsconfig.check.json'), 'utf8')).compilerOptions.noImplicitAny).toBeUndefined()
})

test('#2091 the project\'s own implicit-any errors in .ts files are reported, as tsc reports them', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions, include: ['src'] }),
    'src/untyped.ts': 'export function twice(n) { return n * 2 }\n',
    'src/pages/index.tscl': '<p>home</p>\n',
  })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/untyped.ts:1 TS7006'])
})

test('#2091 without a tsconfig, implicit any stays off, as before', () => {
  const root = project({ 'src/untyped.ts': 'export function twice(n) { return n * 2 }\n', 'src/pages/index.tscl': '<p>home</p>\n' })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual([])
})

test('#2092 review: other TS7xxx errors in a component still show (TS7036, a dynamic import of a number)', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions, include: ['src'] }),
    'src/pages/index.tscl': '<script lang="ts">\n  const mod = import(123 as never as number)\n</script>\n<p>{{ String(!!mod) }}</p>\n',
  })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics.map((d) => `${d.code}: ${d.message}`)).toEqual([expect.stringMatching(/^TS7036: /)])
})
