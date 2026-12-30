// #2076: the MCP check tool gives a coded error's code and where it's explained, as `clarusjs check` prints them, so
// an agent can look the rule up (the explain tool with its code) before fixing it.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { createMcp } from '../src/mcp.ts'

const workspace = resolve(import.meta.dirname, '../../..')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-mcp-codes-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(workspace, 'packages/clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  symlinkSync(resolve(workspace, 'packages/clarusjs/node_modules/typescript'), resolve(root, 'node_modules/typescript'), 'junction')
  return root
}
const check = async (root: string) => {
  const server = createMcp({ cwd: root, fetch: (async () => new Response('')) as typeof fetch, cacheDir: mkdtempSync(resolve(tmpdir(), 'clarus-mcp-cache-')) })
  const r = (await server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check', arguments: {} } })) as { result: { content: { text: string }[]; isError?: boolean } }
  return { isError: r.result.isError, text: r.result.content.map((c) => c.text).join('\n') }
}

test('check: a coded error comes with its code and the page that explains it', async () => {
  const r = await check(project({ 'src/pages/index.tscl': '<script lang="js">const n = 1</script>\n<p>{{ n }}</p>\n' }))
  expect(r.isError).toBe(true)
  const lines = r.text.split('\n')
  const at = lines.findIndex((l) => l.startsWith('src/pages/index.tscl:1:9 error'))
  expect(at, r.text).not.toBe(-1)
  expect(lines[at]).toContain('<script lang> takes "ts"')
  expect(lines[at + 1]).toBe('  CL0004: explain with code CL0004, or https://clarusjs.com/errors/CL0004')
}, 60_000)

test('check: a built-in lint rule\'s finding has its code line too; a TypeScript error has none', async () => {
  const r = await check(project({ 'src/pages/index.tscl': '@input n: number\n<p>{{ n.foo }}</p>\n<img src="/a.png" />\n' }))
  const lines = r.text.split('\n')
  const ts = lines.findIndex((l) => l.startsWith('src/pages/index.tscl:2:9 error TS2339'))
  expect(ts, r.text).not.toBe(-1)
  expect(lines[ts + 1]).not.toMatch(/CL\d{4}: explain with code/)
  const img = lines.findIndex((l) => l.startsWith('src/pages/index.tscl:3:1 warning img-alt'))
  expect(lines[img + 1]).toBe('  CL0083: explain with code CL0083, or https://clarusjs.com/errors/CL0083')
}, 60_000)
