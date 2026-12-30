// #2079: with build.outDir set, each adapter writes into that folder's client/ (and cPanel's app.cjs beside it), not
// into dist/; the cPanel startup file serves the site from there.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { afterAll, expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'
import cloudflare from '../src/cloudflare.ts'
import cpanel from '../src/cpanel.ts'
import netlify from '../src/netlify.ts'

const FUNCTION = '.netlify/v1/functions/clarusjs-server.mjs'
import { site } from './helpers.ts'

const stop: (() => void)[] = []
afterAll(() => { for (const s of stop) s() })
const files = { 'src/pages/index.tscl': '<h1>Home</h1>', 'src/pages/api/ping.ts': "export const GET = () => new Response('pong')" }
async function build(adapter: ReturnType<typeof cpanel>) {
  const root = site(files, 'clarus-out-dir-')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', build: { outDir: 'site-out' }, plugins: [adapter, clarusjs()] })).buildApp()
  expect(existsSync(resolve(root, 'dist'))).toBe(false)
  return root
}

test("#2079 netlify and cloudflare write into build.outDir's client/", async () => {
  const nf = await build(netlify())
  // the function imports the server build from build.outDir's server/
  expect(readFileSync(resolve(nf, FUNCTION), 'utf8')).toContain('site-out/server/index.mjs')
  const cf = await build(cloudflare())
  expect(existsSync(resolve(cf, 'site-out/client/_worker.js'))).toBe(true)
  expect(existsSync(resolve(cf, 'site-out/client/_routes.json'))).toBe(true)
}, 180_000)

test("#2079 cpanel's app.cjs is in build.outDir, and serves the site from there", async () => {
  const root = await build(cpanel())
  expect(existsSync(resolve(root, 'site-out/client/.htaccess'))).toBe(true)
  const app = resolve(root, 'site-out/app.cjs')
  const child = spawn(process.execPath, [app], { cwd: root, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'] })
  stop.push(() => child.kill())
  const port = await new Promise<string>((done) => child.stdout.on('data', (d: Buffer) => { const m = /listening on (\d+)/.exec(String(d)); if (m) done(m[1]!) }))
  expect(await (await fetch(`http://127.0.0.1:${port}/api/ping`)).text()).toBe('pong')
  expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toContain('Home')
}, 180_000)

test('#2082 review: cpanel refuses a build.outDir outside the project for a site with server routes (app.cjs there finds no clarusjs)', async () => {
  const root = site(files, 'clarus-out-dir-')
  const build = async () => (await createBuilder({ root, configFile: false, logLevel: 'silent', build: { outDir: '../outside-' + Date.now() }, plugins: [cpanel(), clarusjs()] })).buildApp()
  await expect(build()).rejects.toThrow(/cpanel.*outside the project/)
}, 180_000)
