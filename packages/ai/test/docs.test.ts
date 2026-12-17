// #873 P4: docs_search links each section by the anchor the docs site gives its heading (@clarusjs/content's rules):
// a {#id} as written, a {since=…} badge left out, another script's letters kept, a repeated heading numbered.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { sections } from '../src/docs.ts'
import { createMcp } from '../src/mcp.ts'

test('section anchors match the docs site: {#id}, {since=…}, other scripts, repeats', () => {
  const full = '# Docs\n\n---\n\nSource: https://x.test/guide/a\n\n# A\n\nTop.\n\n## The hash {since=0.32.0}\n\nx\n\n## Custom name {#own-id}\n\ny\n\n## 日本語の見出し\n\nz\n\n## Errors\n\n1\n\n### Errors\n\n2\n'
  expect(sections(full).map((s) => `${s.url} | ${s.heading}`)).toEqual([
    'https://x.test/guide/a | A',
    'https://x.test/guide/a#the-hash | The hash',
    'https://x.test/guide/a#own-id | Custom name',
    'https://x.test/guide/a#日本語の見出し | 日本語の見出し',
    'https://x.test/guide/a#errors | Errors',
    'https://x.test/guide/a#errors-1 | Errors',
  ])
})

test('#873 P18: the MCP server reports its package version', async () => {
  const { version } = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'))
  const mcp = createMcp({ cwd: import.meta.dirname } as never)
  const res = await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } } as never)
  expect((res as { result: { serverInfo: { version: string } } }).result.serverInfo.version).toBe(version)
})

test('#1669 review: badge-like text inside inline code stays part of the heading and its anchor', () => {
  const full = '# Docs\n\n---\n\nSource: https://x.test/guide/a\n\n# A\n\n## `{since=1.0.0}`\n\nx\n\n## Use `x` {since=0.32.0}\n\ny\n\n## Use \\`x {since=1.0.0} \\`\n\nz\n'
  expect(sections(full).slice(1).map((s) => `${s.url} | ${s.heading}`)).toEqual([
    'https://x.test/guide/a#since100 | `{since=1.0.0}`',
    'https://x.test/guide/a#use-x | Use `x`',
    'https://x.test/guide/a#use-x-1 | Use \\`x \\`',
  ])
})
