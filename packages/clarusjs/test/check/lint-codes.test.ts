// #2076: check reports a built-in lint rule's code as a coded error's: `id` and `url` in --json (`code` stays the rule's
// name, what lint levels use), and its frame in the text output. A project's own rule has no code.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'

vi.setConfig({ testTimeout: 30_000 }) // a whole TypeScript program per test (see cli.test.ts)
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-lint-codes-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}

test('a lint finding: its rule as code, its id and url, and the frame under its line', () => {
  const root = project({ 'src/pages/index.tscl': '<main>\n  <img src="/a.png" />\n</main>\n' })
  const result = check({ root, typescript })
  const d = result.diagnostics.find((x) => x.code === 'img-alt')
  expect(d).toMatchObject({ file: 'src/pages/index.tscl', line: 2, column: 3, severity: 'warning', id: 'CL0083', url: 'https://clarusjs.com/errors/CL0083' })
  expect(result.text).toBe([
    'src/pages/index.tscl:2:3 warning img-alt: <img> without alt: describe the image, or use alt="" when it is decoration',
    '   2 |   <img src="/a.png" />',
    '     |   ^',
    '     = see clarusjs explain CL0083, or https://clarusjs.com/errors/CL0083',
  ].join('\n'))
  expect(JSON.parse(result.json)[0]).toMatchObject({ code: 'img-alt', id: 'CL0083', url: 'https://clarusjs.com/errors/CL0083' })
})

test("a project rule's finding has no id, and its text is one line", () => {
  const root = project({ 'src/pages/index.tscl': '<p>TODO</p>\n' })
  const mine = { name: 'no-todo', check: (c: { source: string; report(start: number, message: string): void }) => { const i = c.source.indexOf('TODO'); if (i !== -1) c.report(i, 'a TODO is left') } }
  const result = check({ root, typescript, lintRules: [mine] })
  const d = result.diagnostics.find((x) => x.code === 'no-todo')
  expect(d).toBeDefined()
  expect(d).not.toHaveProperty('id')
  expect(result.text.split('\n').filter((l) => l.includes('no-todo'))).toHaveLength(1)
  expect(result.text).not.toContain('clarusjs explain')
})
