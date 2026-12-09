// A clarusjs run the server stopped (past its timeout or its output limit) is reported as stopped, even when what it
// printed before that reads as a clean result.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test, vi } from 'vitest'

vi.mock('../src/clarus.ts', () => ({
  runClarus: async () => ({ status: 1, stdout: '[]', stderr: "clarusjs check didn't finish in 600 s and was stopped", stopped: true }),
}))
const { createMcp } = await import('../src/mcp.ts')

test("check: a run stopped by the timeout is an error, not 'No errors.', whatever it printed", async () => {
  const server = createMcp({ cwd: resolve(import.meta.dirname, '../../..'), cacheDir: mkdtempSync(resolve(tmpdir(), 'clarus-mcp-cache-')) })
  const r = await server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check', arguments: {} } }) as { result: { content: { text: string }[]; isError?: boolean } }
  expect(r.result.content[0]!.text).toMatch(/didn't finish/)
  expect(r.result.isError).toBe(true)
})
