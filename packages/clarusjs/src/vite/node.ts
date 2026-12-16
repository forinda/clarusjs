// Node http ⇄ fetch Request/Response, for the dev server, vite preview and clarusjs serve (bodies streamed both ways).
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

// A Host header is a host and port: a name, an IPv4 address or [an IPv6 one]. Anything else (a path, a query, userinfo)
// would change the URL the handler sees, so it isn't used.
const HOST = /^(?:[a-z0-9.-]+|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i

export { bodyLimit } from '../server/body-limit.ts'
import { bodyLimit } from '../server/body-limit.ts'

/** Whether a request declares a body over the limit (answer it 413 without reading it). */
export const bodyTooLarge = (req: IncomingMessage, limit = bodyLimit()): boolean => Number(req.headers['content-length']) > limit

/**
 * The status to refuse a request with before it reaches the handler, if any: 501 for a method fetch can't make a
 * Request for (TRACE, CONNECT, TRACK: `new Request()` throws), 413 for a body declared over the limit.
 */
export const refused = (req: IncomingMessage, limit = bodyLimit()): number | undefined =>
  /^(?:TRACE|CONNECT|TRACK)$/i.test(req.method ?? '') ? 501 : bodyTooLarge(req, limit) ? 413 : undefined

const TITLES: Record<number, string> = { 413: 'Payload too large', 501: 'Not implemented' }

/** Answers a refusal from refused() with problem details (RFC 9457), as defineHandler() answers its own. */
export function sendRefusal(res: ServerResponse, status: number): void {
  res.writeHead(status, { 'content-type': 'application/problem+json' }).end(JSON.stringify({ type: 'about:blank', title: TITLES[status] ?? 'Refused', status }))
}

/**
 * The fetch Request for a Node request. `origin` (the site's public address) is trusted over the Host header, which
 * the client chooses: a URL built from the request (fetch(new URL(path, request.url))) then stays on the site.
 * With `res`, `request.signal` aborts when the client goes away before the answer is sent, so work it started (a model
 * call, a long query) can stop.
 */
/**
 * The URL toRequest() gives the Request, so what looks a route up before (a route's body limit, #1609) reads the
 * same path fetch() routes on.
 */
export function requestUrl(req: Pick<IncomingMessage, 'url' | 'headers'>, origin?: string): string {
  const host = req.headers.host
  const base = origin ? new URL(origin).origin : `http://${host && HOST.test(host) ? host : 'localhost'}`
  // An absolute target (GET http://other/x) keeps its path only; //x after the origin is a path, not a host.
  let path = req.url ?? '/'
  if (!path.startsWith('/')) try { const url = new URL(path); path = url.pathname + url.search } catch { path = '/' }
  return base + path
}

export function toRequest(req: IncomingMessage, origin?: string, limit = bodyLimit(), res?: ServerResponse): Request {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v))
    else if (value !== undefined) headers.set(key, value)
  }
  const method = req.method ?? 'GET'
  // A body (POST, PUT, …) is streamed through; GET and HEAD have none.
  // Counted as it comes: past the limit (a missing or false Content-Length) reading it fails, so memory stays bounded.
  let size = 0
  const body = method === 'GET' || method === 'HEAD' ? undefined : (Readable.toWeb(req) as ReadableStream<Uint8Array>).pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, out) {
      // Marked, so defineHandler() answers it 413 (and no other read error).
      if ((size += chunk.byteLength) > limit) out.error(Object.assign(new RangeError(`request body over ${limit} bytes`), { [Symbol.for('clarusjs.body-limit')]: true }))
      else out.enqueue(chunk)
    },
  }))
  const gone = new AbortController()
  // addListener, not on/once: vite preview's compression replaces res.on and holds its listeners until the answer
  // starts, so 'close' before that (the client gone mid-guard) would never reach them. 'close' fires once.
  res?.addListener('close', () => { if (!res.writableFinished) gone.abort() })
  return new Request(requestUrl(req, origin), { method, headers, body, signal: gone.signal, ...(body ? { duplex: 'half' } : {}) } as RequestInit)
}

/**
 * Streamed: a body is sent as it comes (an event stream, a long render), with backpressure. A client that goes away
 * cancels the body (pipeline destroys the source, which cancels the web stream).
 */
export async function sendResponse(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status
  // List headers an earlier middleware set (Vary, Link, Set-Cookie) are added to, not replaced (#1049).
  const before = (key: string) => [res.getHeader(key) ?? []].flat().map(String)
  response.headers.forEach((value, key) => {
    if (key === 'set-cookie') return
    const had = key === 'vary' || key === 'link' ? before(key) : []
    if (key === 'vary') {
      const names = had.concat(value).flatMap((v) => v.split(',')).map((v) => v.trim()).filter(Boolean)
      value = names.filter((n, i) => names.findIndex((m) => m.toLowerCase() === n.toLowerCase()) === i).join(', ')
    } else if (had.length) value = [...had, value].join(', ')
    res.setHeader(key, value)
  })
  // Each cookie its own Set-Cookie field: forEach gives them one at a time, and setHeader would keep only the last.
  const cookies = response.headers.getSetCookie()
  if (cookies.length) res.setHeader('set-cookie', [...before('set-cookie'), ...cookies])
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
