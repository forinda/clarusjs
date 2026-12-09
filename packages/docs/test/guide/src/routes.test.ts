// Request your pages and endpoints as a server would: build the site once, then call the built handler with Requests.
import { beforeAll, expect, test } from 'vitest'
import { createBuilder } from 'vite'
import { fileURLToPath } from 'node:url'

let app: { fetch(request: Request): Promise<Response> }

beforeAll(async () => {
  // vite build, from the folder with vite.config.ts: what you deploy, in dist/
  const root = fileURLToPath(new URL('..', import.meta.url))
  await (await createBuilder({ root, logLevel: 'warn' })).buildApp()
  app = (await import(new URL('../dist/server/index.mjs', import.meta.url).href)).default
}, 60_000)

const get = (path: string, headers?: HeadersInit) => app.fetch(new Request(`http://localhost${path}`, { headers }))

test('a page', async () => {
  const res = await get('/')
  expect(res.status).toBe(200)
  expect(await res.text()).toContain('<h1>Notes</h1>')
})

test('a server page reads the cookie its request carries', async () => {
  const res = await get('/account', { cookie: 'user=Ada' })
  expect(await res.text()).toContain('Signed in as Ada')
})

test('a server page redirects', async () => {
  const res = await get('/account')
  expect(res.status).toBe(302)
  expect(res.headers.get('location')).toBe('/login')
})

test('an endpoint', async () => {
  const post = (body: object) => app.fetch(new Request('http://localhost/api/notes', { method: 'POST', body: JSON.stringify(body) }))
  expect((await post({ text: 'Milk' })).status).toBe(201)
  expect((await post({})).status).toBe(422)
})

test('a write with a cookie needs its Origin, as a browser sends it', async () => {
  const post = (headers: HeadersInit) => app.fetch(new Request('http://localhost/api/notes', { method: 'POST', headers, body: '{"text":"Milk"}' }))
  expect((await post({ cookie: 'user=Ada' })).status).toBe(403)
  expect((await post({ cookie: 'user=Ada', origin: 'http://localhost' })).status).toBe(201)
})

test('a missing page', async () => {
  expect((await get('/nope')).status).toBe(404)
})
