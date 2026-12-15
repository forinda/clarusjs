// #1052: `clarusjs check` keeps .clarusjs/virtual and check.tsbuildinfo between runs, so two runs on one project take
// turns: .clarusjs/check.lock is held for a run, a second run waits for it, and a lock left by a dead process is taken over.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'

const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
const cli = resolve(import.meta.dirname, '../../src/cli/index.ts')

function project(): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-check-lock-'))
  const files: Record<string, string> = {
    'src/pages/index.tscl': '@input n: number\n<p>{{ n.foo }}</p>\n',
    'src/components/badge.tscl': '@input label: string\n<b>{{ label }}</b>\n',
  }
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(typescript, resolve(root, 'node_modules/typescript'), 'junction')
  return root
}
/** `onStderr`: called with what the check has written to stderr so far, each time it writes. */
const run = (root: string, onStderr?: (stderr: string) => void) => new Promise<{ status: number | null; stdout: string; stderr: string }>((done) => {
  const child = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', root, '--json'], { stdio: ['ignore', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (d) => (stdout += d))
  child.stderr.on('data', (d) => { stderr += d; onStderr?.(stderr) })
  child.on('close', (status) => done({ status, stdout, stderr }))
})
const errors = (stdout: string) => (JSON.parse(stdout) as { file: string; code: string }[]).map((d) => `${d.file} ${d.code}`)

test('two checks of one project at once both report the same, and leave no lock or temporary file', async () => {
  const root = project()
  const [a, b] = await Promise.all([run(root), run(root)])
  for (const r of [a, b]) {
    expect(r.status).toBe(1)
    expect(errors(r.stdout)).toEqual(['src/pages/index.tscl TS2339'])
  }
  expect(readdirSync(resolve(root, '.clarusjs')).filter((f) => /lock|tmp/.test(f))).toEqual([])
  expect(existsSync(resolve(root, '.clarusjs/check.tsbuildinfo'))).toBe(true)
}, 60_000)

test('a check waits for a live lock, saying so, and goes on once it is released', async () => {
  const root = project()
  mkdirSync(resolve(root, '.clarusjs'))
  const lock = resolve(root, '.clarusjs/check.lock')
  writeFileSync(lock, String(process.pid)) // this test process: alive
  // Released once the check says it is waiting, not after a fixed time: a check started under load may reach the lock
  // only after that time, and never wait.
  let released = 0
  const r = await run(root, (stderr) => {
    if (released || !/waiting for another clarusjs check/.test(stderr)) return
    spawnSync(process.execPath, ['-e', `require('fs').rmSync(${JSON.stringify(lock)})`])
    released = Date.now()
  })
  expect(released).toBeGreaterThan(0) // it waited, and said so
  expect(r.stderr).toMatch(/waiting for another clarusjs check/)
  expect(r.status).toBe(1)
  expect(errors(r.stdout)).toEqual(['src/pages/index.tscl TS2339'])
}, 60_000)

test('a lock left by a process that has ended is taken over', async () => {
  const root = project()
  mkdirSync(resolve(root, '.clarusjs'))
  const dead = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout
  writeFileSync(resolve(root, '.clarusjs/check.lock'), dead)
  const r = await run(root)
  expect(r.status).toBe(1)
  expect(r.stderr).toBe('')
  expect(existsSync(resolve(root, '.clarusjs/check.lock'))).toBe(false)
}, 60_000)

test('a lock naming a live process is taken over once it has not been refreshed for ten minutes', async () => {
  const root = project()
  mkdirSync(resolve(root, '.clarusjs'))
  const lock = resolve(root, '.clarusjs/check.lock')
  // pid 1 is always running (and another user's: EPERM), as is this test's own process: a pid alone proves nothing.
  for (const pid of [1, process.pid]) {
    writeFileSync(lock, String(pid)) // a pid alone, as older runs wrote it
    const old = new Date(Date.now() - 11 * 60_000)
    utimesSync(lock, old, old)
    const r = await run(root)
    expect(r.status).toBe(1)
    expect(errors(r.stdout)).toEqual(['src/pages/index.tscl TS2339'])
    expect(existsSync(lock)).toBe(false)
  }
}, 60_000)

test('a lock path that cannot be read as a lock (a folder) is an error, not an endless wait', async () => {
  const root = project()
  mkdirSync(resolve(root, '.clarusjs/check.lock'), { recursive: true })
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', root, '--json'], { encoding: 'utf8', timeout: 15_000 })
  expect(r.error).toBeUndefined() // not stopped by the timeout
  expect(r.status).not.toBe(0)
  expect(r.stderr).toMatch(/can't read the lock .*check\.lock/)
}, 30_000)

test('TypeScript is stopped before the lock could be taken over, with an error that says so', async () => {
  const root = project()
  // A TypeScript whose tsc never finishes.
  const ts = resolve(root, 'slow-typescript')
  mkdirSync(resolve(ts, 'bin'), { recursive: true })
  writeFileSync(resolve(ts, 'package.json'), '{ "name": "typescript", "bin": { "tsc": "bin/tsc" } }')
  writeFileSync(resolve(ts, 'bin/tsc'), 'setTimeout(() => {}, 60_000)\n')
  const { check } = await import('../../src/cli/check.ts')
  const started = Date.now()
  const result = check({ root, typescript: ts, tscTimeout: 500 })
  expect(Date.now() - started).toBeLessThan(20_000)
  expect(result.diagnostics.map((d) => `${d.code}: ${d.message}`)).toContainEqual(expect.stringMatching(/^tsc: TypeScript didn't finish in 0\.5 s/))
  expect(existsSync(resolve(root, '.clarusjs/check.lock'))).toBe(false)
}, 30_000)

test('the lock is refreshed while files are read and compiled, not only before TypeScript', async () => {
  const root = project()
  for (const name of ['a', 'b', 'c']) writeFileSync(resolve(root, `src/pages/${name}.page`), `<p>${name}</p>\n`)
  const lock = resolve(root, '.clarusjs/check.lock')
  const seen: number[] = []
  const wait = new Int32Array(new SharedArrayBuffer(4))
  // A slow page source (a large Markdown site): each conversion takes longer than the refresh interval.
  const source = { extension: '.page', toTscl: (code: string) => { seen.push(statSync(lock).mtimeMs); Atomics.wait(wait, 0, 0, 150); return code } }
  const { check } = await import('../../src/cli/check.ts')
  check({ root, typescript, sources: [source], touchEvery: 100 })
  expect(seen.length).toBeGreaterThanOrEqual(3)
  expect(seen.at(-1)!).toBeGreaterThan(seen[0]!)
}, 30_000)
