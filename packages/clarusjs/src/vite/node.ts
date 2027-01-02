// Node http ⇄ fetch Request/Response, for the dev server, vite preview and clarusjs serve (bodies streamed both ways).
// Its declarations name node:http: a reference to Node's types, kept in them, so an app needs no types: ["node"] (#2251)
/// <reference types="node" preserve="true" />
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Http2ServerRequest, Http2ServerResponse } from 'node:http2'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { brotliCompress, constants, createBrotliCompress, createGzip, gzip } from 'node:zlib'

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
 * The URL toRequest() gives the Request, so what looks a route up before (a route's body limit, #1609) reads the
 * same path fetch() routes on.
 */
export function requestUrl(req: Pick<IncomingMessage, 'url' | 'headers'> & { socket?: object }, origin?: string): string {
  // HTTP/2 names the host :authority, not Host (#2011); a request that came over TLS is https (Vite's server.https, #2012)
  const host = req.headers.host ?? (req.headers[':authority'] as string | undefined)
  const scheme = (req.socket as { encrypted?: boolean } | undefined)?.encrypted ? 'https' : 'http'
  const base = origin ? new URL(origin).origin : `${scheme}://${host && HOST.test(host) ? host : 'localhost'}`
  // An absolute target (GET http://other/x) keeps its path only; //x after the origin is a path, not a host.
  let path = req.url ?? '/'
  if (!path.startsWith('/')) try { const url = new URL(path); path = url.pathname + url.search } catch { path = '/' }
  return base + path
}

/** @stability stable @see https://clarusjs.com/guide/own-server */
export type ToRequestOptions = {
  /** The site's public address: trusted over the Host header, which the client chooses. */
  origin?: string
  /** The most bytes a body may have (default: $BODY_LIMIT, else 1 MB); past it, reading the body fails (413 from defineHandler()). */
  limit?: number
  /** The response: with it, `request.signal` aborts when the client goes away before the answer is sent. */
  res?: ServerResponse | Http2ServerResponse
}

// A body a parser already read (req.body), as bytes again; undefined when the stream is still there to read.
function parsedBody(req: IncomingMessage | Http2ServerRequest): Uint8Array | string | undefined {
  const body = (req as { body?: unknown }).body
  // body-parser 1 sets {} on every request, read or not: only a consumed stream means req.body holds the body
  if (body === undefined || !req.readableEnded) return
  if (body instanceof Uint8Array) return body
  // the media type alone (multipart/form-data; boundary=json isn't JSON, #1711 review)
  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim()
  // JSON as parsed (a string too: express.json({ strict: false })), so not the bytes sent: a check over the raw
  // body (a webhook's signature) needs clarusjs mounted before the parser
  if (/^application\/([\w.-]+\+)?json$/i.test(type)) return JSON.stringify(body)
  if (typeof body == 'string') return body
  const flat = body && typeof body == 'object' && Object.values(body).every((v) => typeof v == 'string' || (Array.isArray(v) && v.every((x) => typeof x == 'string')))
  if (flat && /^application\/x-www-form-urlencoded$/i.test(type)) return new URLSearchParams(Object.entries(body as Record<string, string | string[]>).flatMap(([k, v]) => [v].flat().map((x) => [k, x]))).toString()
  // Marked, so the middleware answers it with its message (and no other error's)
  throw Object.assign(new TypeError(`clarusjs: ${req.method} ${req.url}: a body parser already read this ${type || 'request'} body, which can't be sent on as it was (a nested form, multipart); mount clarusjs before body parsers`), { [Symbol.for('clarusjs.parsed-body')]: true })
}

/**
 * The fetch Request for a Node request (node:http, Express, Fastify's raw request), its body streamed and counted
 * against `limit`. A body a parser in front already read (`req.body`: a Buffer, a string, JSON, a flat form) is sent
 * on from that, its Content-Length dropped (as parsed, so not byte for byte: a webhook checking a signature over the
 * raw body needs clarusjs before the parser); one it can't rebuild throws, saying to mount clarusjs first.
 * @stability stable
 * @see https://clarusjs.com/guide/own-server
 * @example
 * import express from 'express'
 * import { sendResponse, toRequest } from 'clarusjs/node'
 * const app = express()
 * app.use(async (req, res) => sendResponse(res, await handler.fetch(toRequest(req, { res }))))
 */
export function toRequest(req: IncomingMessage | Http2ServerRequest, { origin, limit = bodyLimit(), res }: ToRequestOptions = {}): Request {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (key.startsWith(':')) continue // HTTP/2's pseudo-headers (:method, :path, :authority): no header of fetch's (#2011)
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v))
    else if (value !== undefined) headers.set(key, value)
  }
  const method = req.method ?? 'GET'
  const read = method === 'GET' || method === 'HEAD' ? undefined : parsedBody(req)
  if (read !== undefined) headers.delete('content-length')
  // A body (POST, PUT, …) is streamed through; GET and HEAD have none.
  // Counted as it comes: past the limit (a missing or false Content-Length) reading it fails, so memory stays bounded.
  let size = 0
  const source = read !== undefined ? new Blob([read as BlobPart]).stream() : (Readable.toWeb(req as Readable) as ReadableStream<Uint8Array>)
  const body = method === 'GET' || method === 'HEAD' ? undefined : source.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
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
 * Writes a fetch Response to a Node response: status, headers (Vary, Link and Set-Cookie an earlier middleware set are
 * added to), and the body streamed as it comes (an event stream, a long render), with backpressure. A client that goes
 * away cancels the body (pipeline destroys the source, which cancels the web stream).
 * @stability stable
 * @see https://clarusjs.com/guide/own-server
 * @example
 * import { createServer } from 'node:http'
 * import { sendResponse, toRequest } from 'clarusjs/node'
 * createServer(async (req, res) => {
 *   // toRequest() throws for a request fetch can't carry (TRACE): caught, or Node stops on the unhandled rejection
 *   try { await sendResponse(res, await handler.fetch(toRequest(req, { res }))) }
 *   catch { res.headersSent ? res.destroy() : res.writeHead(500).end() }
 * })
 */
export async function sendResponse(res: ServerResponse | Http2ServerResponse, response: Response): Promise<void> {
  return send(res, response)
}

const TICK = Symbol()
// On the fly: quick levels (a build's precompressed copies are the best ones), each chunk of a stream flushed as it comes
const BR = { params: { [constants.BROTLI_PARAM_QUALITY]: 5 }, flush: constants.BROTLI_OPERATION_FLUSH }
const GZ = { flush: constants.Z_SYNC_FLUSH }
const packed = { br: promisify(brotliCompress), gzip: promisify(gzip) }

// Marked compressed: a strong ETag made weak (#2230: RFC 9110 wants a strong one to differ per content coding)
function encoded(res: ServerResponse | Http2ServerResponse, encoding: string): void {
  res.setHeader('content-encoding', encoding)
  const etag = res.getHeader('etag')
  if (typeof etag === 'string' && etag.startsWith('"')) res.setHeader('etag', `W/${etag}`)
}

/**
 * @internal sendResponse(), the body compressed as `encoding` (clarusjs serve, #2151): a body that's complete at once
 * (a rendered page) with its Content-Length, compressed only from 1 KB; one that streams, chunk by chunk.
 */
export async function send(res: ServerResponse | Http2ServerResponse, response: Response, encoding?: 'br' | 'gzip'): Promise<void> {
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
  if (!response.body) {
    // HEAD (review): what GET would send, compressed. A length under 1 KB isn't; with none, GET's body is taken to be
    // compressed (#2230). ponytail: a page under 1 KB then says gzip on HEAD only; knowing needs GET's body.
    const length = res.getHeader('content-length')
    if (encoding && (length === undefined || Number(length) >= 1024)) {
      encoded(res, encoding)
      res.removeHeader('content-length')
    }
    return void res.end()
  }
  // The client left while the response was being made (a slow load()): its close event has passed, so stop here.
  if (res.destroyed) return void response.body.cancel().catch(() => {})
  // What the body already holds, read before anything is sent: all of it, for a page rendered whole (#2151). At most
  // 1 MB: past that it streams, so a body that's all there at once is never held whole to measure it.
  let held = 0
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  const now = new Promise<typeof TICK>((done) => setImmediate(done, TICK))
  let next: Promise<ReadableStreamReadResult<Uint8Array>> | undefined = reader.read()
  let whole = false
  try {
    for (let got; (got = await Promise.race([next, now])) !== TICK; next = reader.read()) {
      if (got.done) { whole = true; break }
      chunks.push(got.value)
      // at most 1 MB, or 1024 chunks: each wait costs a little (review)
      if ((held += got.value.byteLength) > 1 << 20 || chunks.length >= 1024) { next = undefined; break }
    }
  } catch {}
  // The read still pending, awaited by pull(); handled now, so a body failing before then is never an unhandled
  // rejection (which would end the process): pull() still sees it fail, as a body does.
  next?.catch(() => {})
  if (whole) {
    let bytes: Uint8Array = Buffer.concat(chunks)
    if (encoding && bytes.length >= 1024) {
      bytes = await packed[encoding](bytes, encoding === 'br' ? BR : {})
      encoded(res, encoding)
    }
    if (res.getHeader('transfer-encoding') !== undefined) res.removeHeader('transfer-encoding') // never both (a response may name one of its own)
    res.setHeader('content-length', bytes.length)
    return void res.end(bytes)
  }
  // Compressed as it streams, a length the response declared isn't the bytes sent
  if (encoding) {
    encoded(res, encoding)
    res.removeHeader('content-length')
  }
  const rest = new ReadableStream<Uint8Array>({
    start(c) { for (const chunk of chunks) c.enqueue(chunk) },
    async pull(c) {
      // each read made here, when it's wanted, and awaited at once
      const got = await (next ?? reader.read())
      next = undefined
      if (got.done) return c.close()
      c.enqueue(got.value)
    },
    cancel: (reason) => reader.cancel(reason),
  })
  const body = Readable.fromWeb(rest as import('node:stream/web').ReadableStream)
  // Which side ended it first (#875·4 review): the connection closing, or the body failing. Listened to before the
  // pipeline's own listeners, so each is seen before the pipeline tears the other side down. An error's name or code
  // can't tell them apart: a body's source can fail with ECONNRESET or an AbortError of its own.
  let first: 'client' | 'body' | undefined
  res.once('close', () => { first ??= res.writableFinished ? undefined : 'client' })
  body.once('error', () => { first ??= 'body' })
  await (encoding ? pipeline(body, encoding === 'br' ? createBrotliCompress(BR) : createGzip(GZ), res) : pipeline(body, res)).catch((err: unknown) => {
    // The client going away (a closed tab, Stop) is normal: the body is cancelled. Anything else is the body's own
    // failure after the status went out (a model failing mid-answer, #875·4), which nothing else would report.
    if (first === 'client') return
    // The path only: a query string may carry a token or a reset code, which a log mustn't keep.
    console.error(`[clarusjs] ${res.req?.method ?? ''} ${(res.req?.url ?? '').split('?')[0]}: the response body failed after it started:`, err)
  })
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
