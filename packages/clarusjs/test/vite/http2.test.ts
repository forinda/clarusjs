// #2011: dev and preview over HTTP/2 (server.https).
// Vite's dev and preview servers speak HTTP/2 when server.https is set (http2.createSecureServer, allowHTTP1).
// Node's HTTP/2 compatibility request carries pseudo-headers (:method, :path, :authority, :scheme) and no Host.
import http2 from 'node:http2'
import { expect, test } from 'vitest'
import { toRequest, sendResponse } from '../../src/vite/node.ts'
test('#2011 toRequest over HTTP/2: no throw on pseudo-headers, URL from :authority', async () => {
  const seen: string[] = []
  const server = http2.createServer(async (req, res) => {
    try {
      const request = toRequest(req)
      seen.push(request.url)
      await sendResponse(res, new Response('ok'))
    } catch (err) {
      seen.push('ERR ' + (err as Error).message)
      res.statusCode = 500
      res.end()
    }
  })
  await new Promise<void>((r) => server.listen(0, r))
  const port = (server.address() as { port: number }).port
  const client = http2.connect(`http://localhost:${port}`)
  const status = await new Promise<number>((done) => {
    const s = client.request({ ':path': '/about?x=1' })
    s.on('response', (h) => done(Number(h[':status'])))
    s.resume()
  })
  client.close(); server.close()
  expect(seen[0]).toBe(`http://localhost:${port}/about?x=1`)
  expect(status).toBe(200)
})
