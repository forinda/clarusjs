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
  const mf = new Miniflare({ workers: [{ config: {
    name: 'site', compatibilityDate: '2025-09-01', compatibilityFlags: ['nodejs_compat'], manifest: { mainModule: 'index.js', modulesRoot, modules },
    ...(files['src/worker.ts']!.includes('class Counter') && { exports: { Counter: { type: 'durable-object', storage: 'sqlite' } } }),
    env: { KV: { type: 'kv' }, COUNTER: { type: 'durable-object', worker: 'site', exportName: 'Counter' }, ASSETS: { type: 'fetcher', handler: () => new MfResponse('Not Found', { status: 404 }) } },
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
      'export default {',
      "  async scheduled(controller, env) { await env.KV.put('cron', `${controller.cron}: ${dueJobs()}`) },",
      '}',
    ].join('\n'),
    'src/server/jobs.ts': "export const dueJobs = () => 'ran'",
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
