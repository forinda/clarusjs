// #2076: the AI coding guide gives the agent loop, check → explain a code → fix → check, and the MCP explain tool's code.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const guide = readFileSync(resolve(import.meta.dirname, '../src/pages/guide/ai-coding.md'), 'utf8')

test("the MCP table says explain takes an error code", () => {
  const row = guide.split('\n').find((l) => l.startsWith('| `explain` |'))
  expect(row).toMatch(/with `code`, what an error code means/)
})

test('a section gives the loop, with an example diagnostic, its explanation and the fix', () => {
  expect(guide).toMatch(/^## Fixing what check reports( \{since=[\d.]+\})?$/m)
  const section = guide.slice(guide.indexOf('## Fixing what check reports'))
  expect(section).toContain('= see clarusjs explain CL')
  expect(section).toContain('{ "code": "CL')
  expect(section).toMatch(/\[errors\]\(\/errors\)/)
})
