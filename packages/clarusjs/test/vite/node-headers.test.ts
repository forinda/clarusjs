// #1049: a handler's answer keeps the list headers middleware before it set (Vary, Link, Set-Cookie); others it replaces.
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from 'vitest'
import { sendResponse } from '../../src/vite/node.ts'

async function send(before: (res: ServerResponse) => void, response: Response): Promise<Headers> {
  const server = createServer((_, res) => { before(res); void sendResponse(res, response) })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  try {
    return (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`)).headers
  } finally {
    server.close()
  }
}

test('Vary: the union of both, case-insensitive', async () => {
  const headers = await send((res) => res.setHeader('vary', 'Accept-Encoding, Origin'), new Response('x', { headers: { vary: 'origin, Cookie' } }))
  expect(headers.get('vary')).toBe('Accept-Encoding, Origin, Cookie')
})

test('Link: appended', async () => {
  const headers = await send((res) => res.setHeader('link', '</a.css>; rel=preload'), new Response('x', { headers: { link: '</b.js>; rel=modulepreload' } }))
  expect(headers.get('link')).toBe('</a.css>; rel=preload, </b.js>; rel=modulepreload')
})

test('Set-Cookie: each kept, the earlier first', async () => {
  const response = new Response('x')
  response.headers.append('set-cookie', 'b=2')
  response.headers.append('set-cookie', 'c=3')
  const headers = await send((res) => res.setHeader('set-cookie', 'a=1'), response)
  expect(headers.getSetCookie()).toEqual(['a=1', 'b=2', 'c=3'])
})

test('a single-valued header is the answer\'s', async () => {
  const headers = await send((res) => res.setHeader('cache-control', 'no-store'), new Response('x', { headers: { 'cache-control': 'max-age=60' } }))
  expect(headers.get('cache-control')).toBe('max-age=60')
})
