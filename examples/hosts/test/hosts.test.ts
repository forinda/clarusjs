// #1627: one built site, served by each host's recipe (hosts/*.ts), checked the same way: a page rendered per request,
// an endpoint's POST body, a static file, the host's own route next to the site, a body over the limit answered 413
// as problem details, and the plugin's values (app.greeting, useLocals().visitor) right in concurrent requests.
import { spawn, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Running } from '../hosts/listen.ts'

const root = resolve(import.meta.dirname, '../site')
beforeAll(async () => { await (await createBuilder({ root, logLevel: 'silent' })).buildApp() }, 120_000)

// Bun and Deno run the recipe as a script (it prints its address); skipped where the runtime isn't installed
// (CI's hosts job sets REQUIRE_RUNTIMES to the ones it installs, bun, so a missing one fails there instead)
const has = (bin: string) => spawnSync(bin, ['--version']).status === 0 || (process.env.REQUIRE_RUNTIMES ?? '').split(',').includes(bin)
const script = (bin: string, args: string[]) => async (): Promise<Running> => {
  const child = spawn(bin, [...args, root], { cwd: resolve(import.meta.dirname, '..'), stdio: ['ignore', 'pipe', 'inherit'] })
  const url = await new Promise<string>((done, fail) => {
    child.stdout.on('data', (d: Buffer) => { const m = /http:\/\/\S+/.exec(String(d)); if (m) done(m[0]) })
    child.once('exit', (code) => fail(new Error(`${bin} exited with ${code}`)))
  })
  return { url, close: async () => { child.kill() } }
}
const node = (name: string) => async () => (await import(`../hosts/${name}.ts`)).start(root) as Promise<Running>

const hosts: [string, () => Promise<Running>, boolean?][] = [
  ['express', node('express')],
  ['fastify', node('fastify')],
  ['koa', node('koa')],
  ['h3', node('h3')],
  ['hono', node('hono')],
  ['bun', script('bun', ['hosts/bun.ts']), !has('bun')],
  ['deno', script('deno', ['run', '--allow-net', '--allow-read', '--allow-env', 'hosts/deno.ts']), !has('deno')],
]

describe.each(hosts)('%s', (_name, start, skip) => {
  let host: Running
  beforeAll(async () => { if (!skip) host = await start() }, 60_000)
  afterAll(() => host?.close())
  const at = (path: string, init?: RequestInit) => fetch(host.url + path, init)
  const echo = (body: string, visitor = 'ada') => at('/api/echo', { method: 'POST', headers: { 'content-type': 'application/json', 'x-visitor': visitor }, body })

  test.skipIf(skip)('a page rendered per request, with the plugin\'s values', async () => {
    const html = await (await at('/', { headers: { 'x-visitor': 'grace' } })).text()
    expect(html).toContain('Served by the host</h1>')
    expect(html).toMatch(/id="greeting"[^>]*>hello from the plugin</)
    expect(html).toMatch(/id="visitor"[^>]*>grace</)
  })

  test.skipIf(skip)('an endpoint gets its POST body; concurrent requests each see their own visitor', async () => {
    const answers = await Promise.all(['ada', 'grace', 'linus', 'barbara'].map(async (v) => (await echo(JSON.stringify({ n: v }), v)).json()))
    expect(answers).toEqual(['ada', 'grace', 'linus', 'barbara'].map((v) => ({ body: { n: v }, visitor: v, greeting: 'hello from the plugin' })))
  })

  test.skipIf(skip)('a file with an escaped % in its name (#1711 review: decoded once, not twice)', async () => {
    const file = await at('/100%25.txt')
    expect([file.status, await file.text()]).toEqual([200, 'a hundred percent\n'])
  })

  test.skipIf(skip)('a file with a reserved character in its name, escaped (#1711 review: hash#.txt as /hash%23.txt)', async () => {
    const file = await at('/hash%23.txt')
    expect([file.status, await file.text()]).toEqual([200, 'a hash\n'])
    expect((await at('/..%2Fpackage.json')).status).toBeGreaterThanOrEqual(400) // an escaped slash still leaves nothing
    for (const sep of ['/%2Fhello.txt', '/%5Chello.txt']) expect((await at(sep)).status, sep).toBeGreaterThanOrEqual(400) // nor names a file inside: escaped separators aren't separators
  })

  test.skipIf(skip)('a page built ahead, at its address without a slash, as HTML', async () => {
    const about = await at('/about')
    expect([about.status, about.headers.get('content-type')?.split(';')[0], (await about.text()).includes('About</h1>')]).toEqual([200, 'text/html', true])
  })

  test.skipIf(skip)('a static file, and the host\'s own route next to the site', async () => {
    expect(await (await at('/hello.txt')).text()).toBe('a static file\n')
    expect(await (await at('/healthz')).text()).toBe('ok from the host')
  })

  test.skipIf(skip)('a body over the endpoint\'s limit answers 413 as problem details', async () => {
    const big = await echo(JSON.stringify({ pad: 'x'.repeat(2000) }))
    expect([big.status, big.headers.get('content-type')]).toEqual([413, 'application/problem+json'])
    expect((await big.json()).status).toBe(413)
  })
})
