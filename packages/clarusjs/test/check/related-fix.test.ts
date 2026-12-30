// #2076 P4: check passes on an error's related places and fix: in --json, as a note under the frame, and --fix applies
// a compile error's fix (a repeated import), as it does a lint finding's.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'

vi.setConfig({ testTimeout: 30_000 }) // a whole TypeScript program per test (see cli.test.ts)
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-related-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}
const twice = '@input title: string\n@input title: string\n<p>{{ title }}</p>\n'

test('an error about two places: related in --json, and a note line under its frame', () => {
  const root = project({ 'src/pages/index.tscl': twice })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  const d = result.diagnostics.find((x) => x.id === 'CL0002')
  expect(d).toMatchObject({ line: 2, column: 8, related: [{ file: 'src/pages/index.tscl', line: 1, column: 8, label: 'first declared here' }] })
  expect(JSON.parse(result.json)[0].related).toEqual([{ file: 'src/pages/index.tscl', line: 1, column: 8, label: 'first declared here' }])
  expect(result.text).toBe([
    'src/pages/index.tscl:2:8 error clarus: "title" is declared twice: also at line 1',
    '   2 | @input title: string',
    '     |        ^',
    '     = note: first declared here, src/pages/index.tscl:1:8',
    '     = see clarusjs explain CL0002, or https://clarusjs.com/errors/CL0002',
  ].join('\n'))
})

test('a compile error with a certain fix: the fix in --json, and --fix applies it', () => {
  const page = "@import infoCard from '../components/info-card.tscl'\n@import infoCard from '../components/info-card.tscl'\n<info-card />\n"
  const root = project({ 'src/pages/index.tscl': page, 'src/components/info-card.tscl': '<p>card</p>\n' })
  const before = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  const d = before.diagnostics.find((x) => x.id === 'CL0002')
  const second = page.indexOf('@import', 1)
  expect(d?.fix).toEqual([{ start: second, end: page.length - '<info-card />\n'.length, text: '' }])
  const after = check({ root, typescript, lint: { 'multi-word-name': 'off' }, fix: true })
  expect(after.fixed).toEqual(['src/pages/index.tscl'])
  expect(readFileSync(resolve(root, 'src/pages/index.tscl'), 'utf8')).toBe("@import infoCard from '../components/info-card.tscl'\n<info-card />\n")
  expect(after.diagnostics.filter((x) => x.severity === 'error')).toEqual([])
})

test('an error without another place or a fix has neither', () => {
  const root = project({ 'src/pages/index.tscl': '<p>{{ title </p>\n' })
  const d = check({ root, typescript }).diagnostics.find((x) => x.id === 'CL0019')
  expect(d).toBeDefined()
  expect(d).not.toHaveProperty('related')
  expect(d).not.toHaveProperty('fix')
})

test('--fix applies a compile error\'s fix with its lint rule off (a factory\'s old name)', () => {
  const page = '<script lang="ts">\n  const p = props<{ a: string }>()\n</script>\n<p>{{ p.a }}</p>\n'
  const root = project({ 'src/pages/index.tscl': page })
  const after = check({ root, typescript, lint: { 'multi-word-name': 'off', 'deprecated-factory': 'off' }, fix: true })
  expect(readFileSync(resolve(root, 'src/pages/index.tscl'), 'utf8')).toBe(page.replace('props<', 'defProps<'))
  expect(after.diagnostics.filter((x) => x.id === 'CL0050')).toEqual([])
})

test('--fix fixes the files before the component graph is read: an island fixed by it is checked as one', () => {
  const root = project({
    'src/pages/index.tscl': "@import counterBox from '../components/counter-box.tscl'\n<counter-box />\n",
    'src/components/counter-box.tscl': "@import infoLabel from './info-label.tscl'\n@import infoLabel from './info-label.tscl'\n<script>\n  let n = state(0)\n</script>\n<button (click)=\"n++\">{{ n }} <info-label /></button>\n",
    'src/components/info-label.tscl': '<script server>\n  const label = "hi"\n</script>\n<span>{{ label }}</span>\n',
  })
  const fixing = check({ root, typescript, lint: { 'multi-word-name': 'off' }, fix: true })
  const again = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  const errors = (r: typeof fixing) => r.diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.file}:${d.line} ${d.message}`)
  expect(errors(again).some((e) => e.startsWith('src/components/info-label.tscl'))).toBe(true)
  expect(errors(fixing)).toEqual(errors(again))
})
