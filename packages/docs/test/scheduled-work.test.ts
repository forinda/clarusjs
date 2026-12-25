// #1822: the Scheduled work guide (/guide/scheduled-work) shows test/scheduled's files as they are; this checks them
// with clarusjs check, builds the app and calls it as cron would.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, expect, test } from 'vitest'
import { createBuilder } from 'vite'
import { hasKey } from './scheduled/src/server/jobs.ts'

const app = resolve(import.meta.dirname, 'scheduled')
const guide = readFileSync(resolve(import.meta.dirname, '../src/pages/guide/scheduled-work.md'), 'utf8')
const cli = resolve(import.meta.dirname, '../../clarusjs/src/cli/index.ts')

test('the guide shows the app\'s files as they are', () => {
  for (const file of ['src/server/jobs.ts', 'src/pages/api/jobs/run.ts', 'src/pages/api/jobs/health.ts', 'src/pages/+guard.ts']) {
    const text = readFileSync(resolve(app, file), 'utf8').trimEnd()
    expect(guide, file).toContain('```ts\n' + text + '\n```')
  }
})

test('clarusjs check passes on the guide\'s app', () => {
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', '--strict', app], { encoding: 'utf8' })
  expect(`${run.stdout}${run.stderr}`.trim()).toBe('No errors.')
}, 60_000)

test('hasKey: only the exact key, as a Bearer token', async () => {
  const req = (authorization?: string) => new Request('http://x/', { headers: authorization ? { authorization } : {} })
  expect(await hasKey(req('Bearer s3cret'), 's3cret')).toBe(true)
  expect(await hasKey(req('Bearer s3cre'), 's3cret')).toBe(false)
  expect(await hasKey(req('Bearer s3cret!'), 's3cret')).toBe(false)
  expect(await hasKey(req('s3cret'), 's3cret')).toBe(false)
  expect(await hasKey(req(), 's3cret')).toBe(false)
  expect(await hasKey(req('Bearer anything'), undefined)).toBe(false) // no key set: nothing gets in
})

let server: { fetch(request: Request): Promise<Response> }
beforeAll(async () => {
  await (await createBuilder({ root: app, logLevel: 'warn' })).buildApp()
  server = (await import(resolve(app, 'dist/server/index.mjs'))).default
}, 120_000)

const call = (path: string, init: RequestInit = {}) => server.fetch(new Request(`http://localhost${path}`, init))

test('cron gets past the guard and the Origin check with its key; nothing else does', async () => {
  process.env.JOBS_KEY = 'k-123'
  expect((await call('/')).status).toBe(302) // the guard: no session
  expect((await call('/api/jobs/health')).status).toBe(503) // not run yet
  expect((await call('/api/jobs/run', { method: 'POST' })).status).toBe(401)
  expect((await call('/api/jobs/run', { method: 'POST', headers: { authorization: 'Bearer wrong' } })).status).toBe(401)
  // A browser's cross-site write is still refused, key or not
  expect((await call('/api/jobs/run', { method: 'POST', headers: { authorization: 'Bearer k-123', origin: 'https://evil.example' } })).status).toBe(403)

  // Two calls at once, as two cron runs that overlap: each job runs once
  const key = { authorization: 'Bearer k-123' }
  const answers = await Promise.all([call('/api/jobs/run', { method: 'POST', headers: key }), call('/api/jobs/run', { method: 'GET', headers: key })])
  const results = await Promise.all(answers.map((r) => r.json() as Promise<{ ran: string[]; failed: string[] }>))
  expect(results.flatMap((r) => r.ran)).toEqual(['r1'])
  expect(results.flatMap((r) => r.failed)).toEqual(['b1']) // and its call answered 500, so cron sees it
  expect(answers.find((_, i) => results[i]!.failed.length)!.status).toBe(500)
  expect((await call('/api/jobs/health')).status).toBe(200)
})
