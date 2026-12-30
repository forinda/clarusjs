// #2076: the MCP explain tool takes an error code, as `clarusjs explain CL0004` does, so an agent can read why a rule
// exists and a wrong and a right example before fixing what check reported.
import { mkdirSync, mkdtempSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { createMcp } from '../src/mcp.ts'

const workspace = resolve(import.meta.dirname, '../../..')
function project(): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-mcp-explain-'))
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(workspace, 'packages/clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const server = () => createMcp({ cwd: project(), fetch: (async () => new Response('')) as typeof fetch, cacheDir: mkdtempSync(resolve(tmpdir(), 'clarus-mcp-cache-')) })
type Reply = { result: { content: { text: string }[]; isError?: boolean } }
const call = async (args: Record<string, unknown>) => {
  const r = (await server().handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'explain', arguments: args } })) as Reply
  return { isError: r.result.isError, text: r.result.content.map((c) => c.text).join('\n') }
}

test('explain: a code gives its page, the why and a wrong and a right example', async () => {
  const r = await call({ code: 'CL0004' })
  expect(r.isError).toBeFalsy()
  expect(r.text).toMatch(/^# CL0004: /)
  expect(r.text).toContain('## Why')
  expect(r.text).toContain('## Wrong')
  expect(r.text).toContain('## Right')
  expect(r.text.trimEnd().endsWith('https://clarusjs.com/errors/CL0004')).toBe(true)
}, 60_000)

test('explain: a lowercase code works, and json gives the fields', async () => {
  const r = await call({ code: 'cl0083', json: true })
  expect(r.isError).toBeFalsy()
  expect(JSON.parse(r.text)).toMatchObject({ code: 'CL0083', area: 'lint', url: 'https://clarusjs.com/errors/CL0083' })
}, 60_000)

test('explain: something not a code is refused without running anything, and a code with a route is too', async () => {
  for (const code of ['--root', 'CL42', 'E0382']) {
    const r = await call({ code })
    expect(r.isError).toBe(true)
    expect(r.text).toContain('CL and four digits')
  }
  for (const args of [{ code: '' }, { code: '', route: '/' }, { code: 4 }]) {
    const r = await call(args)
    expect(r.isError, JSON.stringify(args)).toBe(true)
    expect(r.text).toContain('CL and four digits')
  }
  const both = await call({ code: 'CL0004', route: '/' })
  expect(both.isError).toBe(true)
  expect(both.text).toContain('code or route')
}, 60_000)

test('explain: an unknown code says so', async () => {
  const r = await call({ code: 'CL9999' })
  expect(r.isError).toBe(true)
  expect(r.text).toContain('CL9999 is not a clarusjs error code')
}, 60_000)

test("tools/list: explain's schema has code, and its description says what a code gives", async () => {
  const r = (await server().handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' })) as { result: { tools: { name: string; description: string; inputSchema: { properties: Record<string, unknown> } }[] } }
  const explain = r.result.tools.find((t) => t.name === 'explain')!
  expect(explain.inputSchema.properties).toHaveProperty('code')
  expect(explain.description).toMatch(/error code/)
})

test('initialize: the instructions give the loop, check then explain a code then fix then check again', async () => {
  const r = (await server().handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } })) as { result: { instructions: string } }
  expect(r.result.instructions).toMatch(/explain with its code/)
  expect(r.result.instructions).toMatch(/run check again/)
})
