// #2230: compressing, send() says on HEAD what GET does (Content-Encoding, though HEAD has no body to measure), and a
// strong ETag becomes weak: RFC 9110 §8.8.3 wants a strong validator to differ per content coding.
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, expect, test } from 'vitest'
import { send } from '../../src/vite/node.ts'

const long = 'x'.repeat(4096)
const server = createServer((req, res) => {
  const body = req.method === 'HEAD' ? null : long
  void send(res, new Response(body, { headers: { 'content-type': 'text/plain', etag: req.url === '/weak' ? 'W/"v1"' : '"v1"' } }), 'gzip')
}).listen(0)
afterAll(() => server.close())
const call = (method: string, path = '/') => new Promise<Record<string, unknown>>((done) => {
  request({ port: (server.address() as AddressInfo).port, method, path }, (res) => { res.resume(); res.on('end', () => done(res.headers)) }).end()
})

test('HEAD and GET agree on Content-Encoding', async () => {
  expect((await call('GET'))['content-encoding']).toBe('gzip')
  expect((await call('HEAD'))['content-encoding']).toBe('gzip')
})

test('a strong ETag is weakened when the body is compressed; a weak one stays', async () => {
  expect((await call('GET')).etag).toBe('W/"v1"')
  expect((await call('HEAD')).etag).toBe('W/"v1"')
  expect((await call('GET', '/weak')).etag).toBe('W/"v1"')
})
