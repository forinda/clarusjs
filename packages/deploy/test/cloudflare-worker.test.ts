// #2162 P2: cloudflare({ worker }) adds the app's own exports to the generated worker: scheduled() and queue()
// handlers beside its fetch, and Durable Object classes. Runs in workerd (Miniflare), as cloudflare.test.ts does.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Miniflare, Response as MfResponse } from 'miniflare'
import { createBuilder } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'
import cloudflare from '../src/cloudflare.ts'
import { quiet, site } from './helpers.ts'

const build = async (files: Record<string, string>) => {
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>', ...files }, 'clarus-cloudflare-worker-')
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [cloudflare({ worker: 'src/worker.ts' }), clarusjs()] })).buildApp()
  const modulesRoot = resolve(root, 'dist/client/_worker.js')
  const modules: Record<string, { type: 'esm'; contents: string }> = {}
  for (const file of readdirSync(modulesRoot, { recursive: true, encoding: 'utf8' })) if (/\.m?js$/.test(file)) modules[file.replaceAll('\\', '/')] = { type: 'esm', contents: readFileSync(resolve(modulesRoot, file), 'utf8') }
  const index = readFileSync(resolve(modulesRoot, 'index.js'), 'utf8')
  // Bound only when the module exports them: a worker that fails to start then fails for its own reason
  const objects = files['src/worker.ts']!.includes('class Counter')
  const mf = new Miniflare({ workers: [{ config: {
    name: 'site', compatibilityDate: '2025-09-01', compatibilityFlags: ['nodejs_compat'], manifest: { mainModule: 'index.js', modulesRoot, modules },
    ...(objects && { exports: { Counter: { type: 'durable-object', storage: 'sqlite' }, Room: { type: 'durable-object', storage: 'sqlite' } } }),
    ...(files['src/worker.ts']!.includes('async queue') && { triggers: [{ type: 'queue', name: 'jobs', maxBatchTimeout: 0 }] }),
    env: { KV: { type: 'kv' }, JOBS: { type: 'queue', name: 'jobs' }, ...(objects && { COUNTER: { type: 'durable-object', worker: 'site', exportName: 'Counter' }, ROOM: { type: 'durable-object', worker: 'site', exportName: 'Room' } }), ASSETS: { type: 'fetcher', handler: () => new MfResponse('Not Found', { status: 404 }) } },
  } }] })
  return Object.assign(mf, { index })
}

let mf: Miniflare & { index: string }
beforeAll(async () => {
  mf = await build({
    'src/worker.ts': [
      "import { DurableObject } from 'cloudflare:workers'",
      "import { dueJobs } from './server/jobs.ts'",
      'export class Counter extends DurableObject {',
      "  async fetch() { const n = ((await this.ctx.storage.get('n')) ?? 0) + 1; await this.ctx.storage.put('n', n); return Response.json({ n }) }",
      '}',
      // A chat room (#2162): every socket in it, kept by the runtime between messages (hibernation); one's message to all
      'export class Room extends DurableObject {',
      '  async fetch() {',
      '    const [client, server] = Object.values(new WebSocketPair())',
      '    this.ctx.acceptWebSocket(server)',
      '    return new Response(null, { status: 101, webSocket: client })',
      '  }',
      '  webSocketMessage(_ws, message) { for (const socket of this.ctx.getWebSockets()) socket.send(message) }',
      '}',
      'export default {',
      "  async scheduled(controller, env) { await env.KV.put('cron', `${controller.cron}: ${dueJobs()}`) },",
      // A queue's consumer (#2162 P4): each message once, acked when it's done; one that throws is retried
      '  async queue(batch, env) { for (const message of batch.messages) { await env.KV.put(`welcomed:${message.body.email}`, String(message.attempts)); message.ack() } },',
      '}',
    ].join('\n'),
    'src/server/jobs.ts': "export const dueJobs = () => 'ran'",
    'src/pages/api/signup.ts': "export async function POST({ request, platform }) { const { email } = await request.json(); await platform.env.JOBS.send({ email }); return new Response(null, { status: 202 }) }",
    // The room's door: the site lets the visitor in (their cookie, the cross-site check), then the room takes the socket
    'src/pages/api/room/[name].ts': [
      "import { error } from 'clarusjs/server'",
      'export function GET({ params, request, cookies, platform }) {',
      "  if (request.headers.get('upgrade') !== 'websocket') return error(426)",
      "  if (!cookies.get('visitor')) return error(401)",
      '  const { ROOM } = platform.env',
      '  return ROOM.get(ROOM.idFromName(params.name)).fetch(request)',
      '}',
    ].join('\n'),
    'src/pages/api/count.ts': "export async function POST({ platform }) { const { COUNTER } = platform.env; return COUNTER.get(COUNTER.idFromName('site')).fetch('https://counter/') }",
  })
}, 120_000)
afterAll(() => mf?.dispose())

test('the app\'s scheduled() runs in the worker, with the app\'s own modules', async () => {
  const worker = await mf.getWorker()
  await worker.scheduled({ cron: '*/5 * * * *' })
  expect(await (await mf.getKVNamespace('KV')).get('cron')).toBe('*/5 * * * *: ran')
})

test('a Durable Object class it exports is the worker\'s, reached from an endpoint', async () => {
  const count = () => mf.dispatchFetch('https://site.example/api/count', { method: 'POST' }).then((r) => r.json())
  expect(await count()).toEqual({ n: 1 })
  expect(await count()).toEqual({ n: 2 })
})

test('a chat room: the site lets the visitor in, the room takes the socket and sends each message to everyone in it', async () => {
  const join = async (headers: Record<string, string>) => {
    const answer = await mf.dispatchFetch('https://site.example/api/room/lobby', { headers: { upgrade: 'websocket', ...headers } })
    if (answer.status !== 101) return answer.status
    const socket = answer.webSocket!
    socket.accept()
    return socket
  }
  const visitor = { origin: 'https://site.example', cookie: 'visitor=ada' }
  type Socket = NonNullable<Awaited<ReturnType<typeof mf.dispatchFetch>>['webSocket']>
  const a = (await join(visitor)) as Socket
  const b = (await join(visitor)) as Socket
  const heard = (socket: Socket) => new Promise<string>((done) => socket.addEventListener('message', (e) => done(String(e.data)), { once: true }))
  const both = Promise.all([heard(a), heard(b)])
  a.send('hi, room')
  expect(await both).toEqual(['hi, room', 'hi, room'])
  a.close()
  b.close()
  expect(await join({ origin: 'https://site.example' })).toBe(401)
  expect(await join({ origin: 'https://evil.example', cookie: 'visitor=ada' })).toBe(403)
})

test('a queue: an endpoint sends the message, the worker\'s queue() takes it', async () => {
  const sent = await mf.dispatchFetch('https://site.example/api/signup', { method: 'POST', body: JSON.stringify({ email: 'ada@example.com' }), headers: { 'content-type': 'application/json' } })
  expect(sent.status).toBe(202)
  const kv = await mf.getKVNamespace('KV')
  await expect.poll(() => kv.get('welcomed:ada@example.com'), { timeout: 10_000 }).toBe('1')
})

test('server routes still answer through the adapter\'s fetch', async () => {
  const page = await mf.dispatchFetch('https://site.example/api/nothing')
  expect(page.status).toBe(404)
})

test('a fetch of its own is refused when the worker starts: the adapter\'s answers the site', async () => {
  const own = await build({ 'src/worker.ts': "export default { fetch() { return new Response('mine') } }" })
  // workerd logs the worker's error and says only that it couldn't start
  await expect(own.dispatchFetch('https://site.example/')).rejects.toThrow(/failed to start/)
  expect(own.index).toContain("src/worker.ts exports a fetch(): the adapter's answers the site")
  await own.dispose().catch(() => {})
}, 120_000)

// #2223: a class default export loses its methods in the generated worker's { ...own.default }, and named handler
// exports are ignored by the runtime: each is refused at build, naming the fix, and when the worker starts
test('a class default export, or a named scheduled(), is refused at build', async () => {
  await expect(build({ 'src/worker.ts': 'export default class { async scheduled() {} }' })).rejects.toThrow(
    "@clarusjs/deploy/cloudflare: src/worker.ts's default export is a class: the generated worker copies an object's handlers (scheduled(), queue()) beside its fetch. Export an object: export default { async scheduled() {} }")
  await expect(build({ 'src/worker.ts': 'export async function scheduled() {}' })).rejects.toThrow(
    "@clarusjs/deploy/cloudflare: src/worker.ts exports scheduled() by name: the runtime calls the default export's. Move it into export default { scheduled() {} }")
}, 120_000)

test('the worker refuses them when it starts too (a module the scan can\'t read)', () => {
  expect(mf.index).toContain("if (typeof own.default === 'function')")
  expect(mf.index).toContain("for (const name of ['scheduled', 'queue', 'fetch', 'email', 'tail', 'trace']) if (typeof own[name] === 'function')")
})
