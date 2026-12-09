// The project's clarusjs runs as a child process: one that never finishes (a check stuck on something) must not block
// the MCP server for good, nor leave processes it started (check's tsc) running.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { runClarus } from '../src/clarus.ts'

const alive = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }

test('a clarusjs command that runs past the timeout is stopped, with the processes it started, and says so', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-ai-timeout-'))
  const pkg = resolve(root, 'node_modules/clarusjs')
  mkdirSync(pkg, { recursive: true })
  writeFileSync(resolve(pkg, 'package.json'), '{ "name": "clarusjs", "bin": { "clarusjs": "cli.js" } }')
  // As check does with tsc: a child of its own, waited on synchronously.
  const pidFile = resolve(root, 'child.pid')
  writeFileSync(resolve(pkg, 'cli.js'), `const { spawnSync } = require('node:child_process')\nspawnSync(process.execPath, ['-e', ${JSON.stringify(`require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setTimeout(() => {}, 60_000)`)}], { stdio: 'inherit' })\n`)
  const started = Date.now()
  const run = await runClarus(['check', root, '--json'], root, 1_000)
  expect(Date.now() - started).toBeLessThan(10_000)
  expect(run.status).toBe(1)
  expect(run.stderr).toMatch(/clarusjs check didn't finish in 1 s/)
  expect(run.stopped).toBe(true)
  expect(existsSync(pidFile)).toBe(true)
  const child = Number(readFileSync(pidFile, 'utf8'))
  for (let i = 0; i < 50 && alive(child); i++) await new Promise((r) => setTimeout(r, 100))
  expect(alive(child)).toBe(false)
}, 20_000)

test('a run that finishes in time gives its output and status', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-ai-quick-'))
  const pkg = resolve(root, 'node_modules/clarusjs')
  mkdirSync(pkg, { recursive: true })
  writeFileSync(resolve(pkg, 'package.json'), '{ "name": "clarusjs", "bin": { "clarusjs": "cli.js" } }')
  writeFileSync(resolve(pkg, 'cli.js'), "process.stdout.write('[]'); process.stderr.write('note'); process.exitCode = 3\n")
  expect(await runClarus(['check', root, '--json'], root)).toEqual({ status: 3, stdout: '[]', stderr: 'note', stopped: false })
})

test('a run that prints more than the output limit is stopped, and says so', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-ai-noisy-'))
  const pkg = resolve(root, 'node_modules/clarusjs')
  mkdirSync(pkg, { recursive: true })
  writeFileSync(resolve(pkg, 'package.json'), '{ "name": "clarusjs", "bin": { "clarusjs": "cli.js" } }')
  writeFileSync(resolve(pkg, 'cli.js'), "const line = 'x'.repeat(1024) + '\\n'\nsetInterval(() => process.stdout.write(line), 1)\n")
  const run = await runClarus(['check', root, '--json'], root, 20_000, 64 * 1024)
  expect(run.stopped).toBe(true)
  expect(run.status).toBe(1)
  expect(run.stdout.length).toBeLessThanOrEqual(64 * 1024)
  expect(run.stderr).toMatch(/clarusjs check printed more than 64 KiB and was stopped/)
}, 30_000)
