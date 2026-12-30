// #2076 P4: the MCP check tool names an error's other places under it, as notes, so an agent sees both ends of a
// duplicate, and says when check --fix can fix it.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { createMcp } from '../src/mcp.ts'

const workspace = resolve(import.meta.dirname, '../../..')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-mcp-related-'))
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
  const r = (await server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check', arguments: {} } })) as { result: { content: { text: string }[] } }
  return r.result.content.map((c) => c.text).join('\n')
}

test('check: a note names the other place, and a fixable error says check --fix fixes it', async () => {
  const page = "@import infoCard from '../components/info-card.tscl'\n@import infoCard from '../components/info-card.tscl'\n<info-card />\n"
  const text = await check(project({ 'src/pages/index.tscl': page, 'src/components/info-card.tscl': '<p>card</p>\n' }))
  const lines = text.split('\n')
  const at = lines.findIndex((l) => l.startsWith('src/pages/index.tscl:2:1 error'))
  expect(at, text).not.toBe(-1)
  expect(lines.slice(at + 1, at + 4)).toEqual([
    '  note: first imported here, src/pages/index.tscl:1:1',
    '  fix: npx clarusjs check --fix applies it',
    '  CL0002: explain with code CL0002, or https://clarusjs.com/errors/CL0002',
  ])
}, 60_000)
