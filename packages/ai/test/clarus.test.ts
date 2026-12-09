// The project's clarusjs runs as a child process: one that never finishes (a check stuck on something) must not block
// the MCP server for good.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { runClarus } from '../src/clarus.ts'

test('a clarusjs command that runs past the timeout is stopped, with a message that says so', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-ai-timeout-'))
  const pkg = resolve(root, 'node_modules/clarusjs')
  mkdirSync(pkg, { recursive: true })
  writeFileSync(resolve(pkg, 'package.json'), '{ "name": "clarusjs", "bin": { "clarusjs": "cli.js" } }')
  writeFileSync(resolve(pkg, 'cli.js'), 'setTimeout(() => {}, 60_000)\n')
  const started = Date.now()
  const run = runClarus(['check', root, '--json'], root, 500)
  expect(Date.now() - started).toBeLessThan(10_000)
  expect(run.status).toBe(1)
  expect(run.stderr).toMatch(/clarusjs check didn't finish in 0\.5 s/)
}, 20_000)
