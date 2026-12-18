// #1624: the Node ⇄ fetch bridge from clarusjs/node, for a host's own server (Express, Fastify, plain node:http),
// including a body a parser in front of it already read.
import { Readable } from 'node:stream'
import type { IncomingMessage } from 'node:http'
import { expect, test } from 'vitest'
import { sendResponse, toRequest } from '../../src/node/serve.ts'

// A request whose stream a body parser (express.json(), express.urlencoded(), express.raw()) already read, leaving req.body
const parsed = (body: unknown, type: string, length = '99') => {
  const req = Object.assign(Readable.from([]), { method: 'POST', url: '/api/x', headers: { host: 'site.test', 'content-type': type, 'content-length': length }, body })
  req.resume() // consumed, as the parser left it
  return new Promise<IncomingMessage>((done) => req.on('end', () => done(req as unknown as IncomingMessage)))
}

test('#1624: a body express.json() parsed is sent on as JSON, without the old Content-Length', async () => {
  const request = toRequest(await parsed({ rename: 3, tags: ['a'] }, 'application/json'))
  expect(await request.json()).toEqual({ rename: 3, tags: ['a'] })
  expect(request.headers.get('content-length')).toBeNull()
})

test('#1624: a form express.urlencoded() parsed (flat) is sent on urlencoded, repeated fields kept', async () => {
  const request = toRequest(await parsed({ name: 'Ada', tag: ['a', 'b'] }, 'application/x-www-form-urlencoded'))
  const form = await request.formData()
  expect([form.get('name'), form.getAll('tag')]).toEqual(['Ada', ['a', 'b']])
})

test('#1624: a Buffer (express.raw()) or a string (express.text()) is sent as it is', async () => {
  expect(await toRequest(await parsed(Buffer.from('raw bytes'), 'application/octet-stream')).text()).toBe('raw bytes')
  expect(await toRequest(await parsed('plain', 'text/plain')).text()).toBe('plain')
})

test('#1624: a parsed body over the limit fails to read, as a streamed one does', async () => {
  await expect(toRequest(await parsed(Buffer.alloc(20), 'application/octet-stream'), { limit: 10 }).arrayBuffer()).rejects.toThrow('request body over 10 bytes')
})

test('#1624: a nested form (extended: true) or a multipart body a parser read can\'t be rebuilt: a located error says what to do', async () => {
  const fix = 'mount clarusjs before body parsers'
  await expect((async () => toRequest(await parsed({ user: { name: 'Ada' } }, 'application/x-www-form-urlencoded')))()).rejects.toThrow(fix)
  await expect((async () => toRequest(await parsed({ file: {} }, 'multipart/form-data; boundary=x')))()).rejects.toThrow(fix)
})

test('#1624: a req.body left by a parser that didn\'t read the stream (body-parser 1 sets {}) is ignored: the stream is read', async () => {
  const req = Object.assign(Readable.from([Buffer.from('a=1')]), { method: 'POST', url: '/api/x', headers: { host: 'site.test', 'content-type': 'application/x-www-form-urlencoded' }, body: {} })
  expect(await toRequest(req as unknown as IncomingMessage).text()).toBe('a=1')
})

test('#1624: options: origin wins over Host; sendResponse writes status, headers and body', async () => {
  const req = Object.assign(Readable.from([]), { method: 'GET', url: '/x', headers: { host: 'evil.test' } }) as unknown as IncomingMessage
  expect(toRequest(req, { origin: 'https://site.example' }).url).toBe('https://site.example/x')
  const { PassThrough } = await import('node:stream')
  const sink = Object.assign(new PassThrough(), { statusCode: 0, headers: {} as Record<string, unknown>, getHeader(k: string) { return this.headers[k] }, setHeader(k: string, v: unknown) { this.headers[k] = v } })
  const out: Buffer[] = []
  sink.on('data', (c) => out.push(c))
  await sendResponse(sink as never, new Response('hi', { status: 201, headers: { 'x-a': '1' } }))
  expect([sink.statusCode, sink.headers['x-a'], Buffer.concat(out).toString()]).toEqual([201, '1', 'hi'])
})

test('#1624 review: a JSON string express.json({ strict: false }) parsed is sent on as JSON, not bare text', async () => {
  expect(await toRequest(await parsed('hi', 'application/json')).json()).toBe('hi')
})

test('#1711 review: the media type decides, not a parameter: multipart with boundary=json is still refused', async () => {
  const req = await parsed({ a: '1' }, 'multipart/form-data; boundary=json')
  expect(() => toRequest(req)).toThrow(/mount clarusjs before body parsers/)
})
