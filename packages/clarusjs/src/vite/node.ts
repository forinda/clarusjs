// Node http ⇄ fetch Request/Response, for the dev server, vite preview and clarusjs serve (bodies streamed both ways).
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

// A Host header is a host and port: a name, an IPv4 address or [an IPv6 one]. Anything else (a path, a query, userinfo)
// would change the URL the handler sees, so it isn't used.
const HOST = /^(?:[a-z0-9.-]+|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i

/**
 * The fetch Request for a Node request. `origin` (the site's public address) is trusted over the Host header, which
 * the client chooses: a URL built from the request (fetch(new URL(path, request.url))) then stays on the site.
 */
export function toRequest(req: IncomingMessage, origin?: string): Request {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v))
    else if (value !== undefined) headers.set(key, value)
  }
  const method = req.method ?? 'GET'
  // A body (POST, PUT, …) is streamed through; GET and HEAD have none.
  const body = method === 'GET' || method === 'HEAD' ? undefined : (Readable.toWeb(req) as ReadableStream)
  const host = req.headers.host
  const base = origin ? new URL(origin).origin : `http://${host && HOST.test(host) ? host : 'localhost'}`
  // An absolute target (GET http://other/x) keeps its path only; //x after the origin is a path, not a host.
  let path = req.url ?? '/'
  if (!path.startsWith('/')) try { const url = new URL(path); path = url.pathname + url.search } catch { path = '/' }
  return new Request(base + path, { method, headers, body, ...(body ? { duplex: 'half' } : {}) } as RequestInit)
}

/**
 * Streamed: a body is sent as it comes (an event stream, a long render), with backpressure. A client that goes away
 * cancels the body (pipeline destroys the source, which cancels the web stream).
 */
export async function sendResponse(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status
  response.headers.forEach((value, key) => { if (key !== 'set-cookie') res.setHeader(key, value) })
  // Each cookie its own Set-Cookie field: forEach gives them one at a time, and setHeader would keep only the last.
  const cookies = response.headers.getSetCookie()
  if (cookies.length) res.setHeader('set-cookie', cookies)
  if (!response.body) return void res.end()
  await pipeline(Readable.fromWeb(response.body as import('node:stream/web').ReadableStream), res).catch(() => {})
}

/** Whether an Accept-Encoding header allows `encoding`: named, or through `*`, and not with q=0. */
export function acceptsEncoding(header: string, encoding: string): boolean {
  let star = false
  for (const part of header.toLowerCase().split(',')) {
    const [name, ...params] = part.trim().split(';')
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
    const allowed = !q || Number(q.slice(2)) > 0
    if (name === encoding) return allowed
    if (name === '*') star = allowed
  }
  return star
}
