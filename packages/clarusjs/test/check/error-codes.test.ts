// #2076: check reports a compiler error's code: `id` and `url` in --json (`code` stays 'clarus'), and in its text output
// the line as before, then the source line with a caret under the place and where the code is explained.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'

vi.setConfig({ testTimeout: 30_000 }) // a whole TypeScript program per test (see cli.test.ts)
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-codes-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}

test('a coded compile error: id and url in the diagnostic, the frame and the explanation under its line', () => {
  const root = project({ 'src/pages/index.tscl': '<h1>Home</h1>\n<p>{{ title </p>\n' })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  const d = result.diagnostics.find((x) => x.id)
  expect(d).toMatchObject({ file: 'src/pages/index.tscl', line: 2, column: 4, severity: 'error', code: 'clarus', id: 'CL0019', url: 'https://clarusjs.com/errors/CL0019', message: 'unclosed {{' })
  expect(result.text).toBe([
    'src/pages/index.tscl:2:4 error clarus: unclosed {{',
    '   2 | <p>{{ title </p>',
    '     |    ^',
    '     = see clarusjs explain CL0019, or https://clarusjs.com/errors/CL0019',
  ].join('\n'))
  expect(JSON.parse(result.json)[0]).toMatchObject({ id: 'CL0019', url: 'https://clarusjs.com/errors/CL0019' })
})

test('a diagnostic without a code (a TypeScript error) has no id, and its text is one line, as before', () => {
  const root = project({ 'src/pages/index.tscl': '<script lang="ts">const n: number = 1</script>\n<p>{{ n.nope }}</p>\n' })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics.map((d) => d.id)).toEqual([undefined])
  expect(result.text.split('\n')).toHaveLength(1)
})

test('#2076: a coded warning gets its id, url and frame too', () => {
  const root = project({ 'src/pages/index.tscl': "<script>\n  let rows = state([{ id: 1 }])\n</script>\n<ul>\n  @for (row of rows) {\n    <li><input type=\"checkbox\" /> {{ row.id }}</li>\n  }\n</ul>\n" })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  const d = result.diagnostics.find((x) => x.id === 'CL0038')
  expect(d).toMatchObject({ severity: 'warning', line: 5, url: 'https://clarusjs.com/errors/CL0038' })
  expect(result.text).toContain('= see clarusjs explain CL0038, or https://clarusjs.com/errors/CL0038')
})
