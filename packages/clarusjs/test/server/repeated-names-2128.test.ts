// #2128: a field a form sends once, where the body schema declares an array (a checkbox list with one box ticked),
// arrives as a one-item array, not a string the schema refuses. Two or more already arrive as an array. The same for
// a query parameter. JSON bodies are taken as sent.
import { expect, test } from 'vitest'
import { z } from 'zod'
import { createHandler, defineHandler } from '../../src/server/handler.ts'

const seen: unknown[] = []
const alerts = defineHandler({
  query: z.object({ tag: z.array(z.string()).optional() }),
  body: z.object({ alerts: z.array(z.string()).default([]), name: z.string(), rows: z.array(z.object({ tags: z.array(z.string()) })).optional(), either: z.union([z.string(), z.array(z.string())]).optional() }),
}, ({ query, body }) => { seen.push({ query, body }); return { ok: true } })
const h = createHandler(
  { '/src/pages/index.tscl': async () => ({ render: () => '<h1>home</h1>' }) },
  { endpoints: { '/src/pages/api/alerts.ts': async () => ({ POST: alerts }) } },
)
const post = (body: string | FormData, search = '') => h.fetch(new Request(`https://x.test/api/alerts${search}`, {
  method: 'POST', body, headers: { origin: 'https://x.test', ...(typeof body === 'string' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
}))

test('one ticked box of a list is a one-item array; none is the default; two are both', async () => {
  seen.length = 0
  expect((await post('alerts=messages%3Apush&name=Ada')).status).toBe(200)
  expect((await post('name=Ada')).status).toBe(200)
  expect((await post('alerts=a&alerts=b&name=Ada')).status).toBe(200)
  expect(seen.map((s) => (s as { body: { alerts: string[] } }).body.alerts)).toEqual([['messages:push'], [], ['a', 'b']])
})

test('in multipart form data, in nested rows, and in the query string too; a union is left as sent', async () => {
  seen.length = 0
  const fd = new FormData()
  fd.append('alerts', 'one')
  fd.append('name', 'Ada')
  fd.append('rows.0.tags', 'x')
  fd.append('either', 'y')
  expect((await post(fd, '?tag=t')).status).toBe(200)
  expect(seen[0]).toEqual({ query: { tag: ['t'] }, body: { alerts: ['one'], name: 'Ada', rows: [{ tags: ['x'] }], either: 'y' } })
})

test('a JSON body is taken as sent: a string where an array belongs is still refused', async () => {
  const r = await h.fetch(new Request('https://x.test/api/alerts', { method: 'POST', body: JSON.stringify({ alerts: 'a', name: 'Ada' }), headers: { origin: 'https://x.test', 'content-type': 'application/json' } }))
  expect(r.status).toBe(400)
})

test('review: rows with a gap in their indices (rows.1 alone) stay an object the schema refuses, not one row with its fields lost', async () => {
  const rows = defineHandler({ body: z.object({ rows: z.array(z.object({ name: z.string().default('') })) }) }, ({ body }) => body)
  const site = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => 'x' }) }, { endpoints: { '/src/pages/api/rows.ts': async () => ({ POST: rows }) } })
  const send = (body: string) => site.fetch(new Request('https://x.test/api/rows', { method: 'POST', body, headers: { origin: 'https://x.test', 'content-type': 'application/x-www-form-urlencoded' } }))
  expect((await send('rows.1.name=Ada')).status).toBe(400)
  expect(await (await send('rows.0.name=Ada')).json()).toEqual({ rows: [{ name: 'Ada' }] })
})
