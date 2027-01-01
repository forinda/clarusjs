---
title: "Your own server"
group: "Build & deploy"
order: 4
description: "Serve a built clarusjs site from Express, Fastify, Koa, Hono, h3, Bun or Deno, next to your own routes."
---

# Your own server {since=0.35.0}

<p class="td-lead">A built site can run inside a server you already have. Node frameworks (Express, Fastify, Koa) mount it as middleware. Fetch-based hosts (Hono, h3 and Nitro, Bun, Deno) call its handler's <code>fetch()</code>. Your own routes keep working next to it.</p>

Every recipe below is tested against the same built site in [`examples/hosts`](https://github.com/forinda/clarusjs/tree/main/examples/hosts). Each test covers a page, an endpoint's `POST` body, a static file, the host's own route, and a body over the limit. If you don't need another server, [`clarusjs serve`](/guide/deploy#node) does all of this alone.

## Node frameworks

`createMiddleware()` from `clarusjs/node` gives a `(req, res, next)` middleware. It answers `dist/client`'s files and the site's [server routes](/guide/rendering-modes) and [endpoints](/reference/server#endpoints). For anything else it calls `next()`, so your routes after it run.

```ts [server.ts]
import express from 'express'
import { createMiddleware } from 'clarusjs/node'

const app = express()
app.use(await createMiddleware('.')) // the folder with dist/
app.get('/healthz', (req, res) => { res.send('ok') })
app.listen(3000)
```

Its options:

- `static: false` leaves `dist/client`'s files to you, for example to a CDN or your own static middleware.
- `notFound: true` answers the site's 404 page instead of calling `next()`.
- `origin` and `allowedHosts` work as they do for [`clarusjs serve`](/guide/deploy#node).
- `compress: false` doesn't compress responses as they're sent (the `.br` and `.gz` copies from `compress: true` are still sent). By default it compresses text the client accepts (Brotli, else gzip; a complete answer from 1 KB, one that streams whatever its size), as `clarusjs serve` does; a compression middleware in front sees the `Content-Encoding` and leaves it {since=0.46.0}.

**Fastify** takes it through `@fastify/middie`, which runs middleware before Fastify's routing and body parsing:

```ts
import Fastify from 'fastify'
import middie from '@fastify/middie'
import { createMiddleware } from 'clarusjs/node'

const app = Fastify()
await app.register(middie)
app.use(await createMiddleware('.'))
app.get('/healthz', async () => 'ok')
await app.listen({ port: 3000 })
```

**Koa**'s `next()` is a promise and the middleware's is a callback. Once the site has answered, `ctx.respond = false` tells Koa to leave the response alone:

```ts
import Koa from 'koa'
import { createMiddleware } from 'clarusjs/node'

const site = await createMiddleware('.')
const app = new Koa()
app.use(async (ctx, next) => {
  let passed = false
  await site(ctx.req, ctx.res, (err) => { if (err) throw err; passed = true })
  if (passed) return next()
  ctx.respond = false
})
app.listen(3000)
```

**Mount it before body parsers.** The site reads request bodies itself. A body that a parser in front already read is sent on from `req.body` when that is possible: a Buffer, a string, JSON, or a flat form. A nested form (`extended: true`) or a multipart body can't be rebuilt, so it is answered `500` with problem details saying so. A rebuilt body is the parsed value written out again, not the bytes that were sent. An endpoint that checks a signature over the raw body, such as a webhook's, needs clarusjs mounted before the parser.

**Under a path, mount it at the base.** A site built with `base: '/docs/'` mounts with `app.use('/docs', …)`. Mounted at any other path, each request is passed to your error handler with an error naming both paths. See [Deploy under a path](/guide/deploy-under-a-path).

**A path that only normalizes to another is refused.** `/x/../admin`, `//admin` and `/%61dmin` are answered `400`. A guard of yours in front, such as `app.use('/admin', auth)`, matched the path as it was sent, so serving it as `/admin` would get past that guard.

## Fetch-based hosts

The build's server module, `dist/server/index.mjs`, exports a handler: `fetch(request, platform?)` answers a `Request`, and `isServerPath(pathname)` says which paths are the site's. Its files are under `dist/client`, so serve them with the host's own static helper.

```ts [Hono]
import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import site from './dist/server/index.mjs'

const app = new Hono()
app.get('/healthz', (c) => c.text('ok'))
app.all('*', (c, next) => (site.isServerPath(c.req.path) ? site.fetch(c.req.raw, { c }) : next()))
app.use('*', serveStatic({ root: './dist/client' }))
serve({ fetch: app.fetch, port: 3000 })
```

```ts [Bun]
import site from './dist/server/index.mjs'
import { resolve } from 'node:path'
import { filesFor } from './files.ts' // from examples/hosts/hosts/site.ts

Bun.serve({
  port: 3000,
  async fetch(request, server) {
    const { pathname } = new URL(request.url)
    if (site.isServerPath(pathname)) return site.fetch(request, { server })
    for (const path of filesFor(resolve('dist/client'), pathname)) { // /about, then /about/index.html, inside dist/client
      const file = Bun.file(path)
      if ((await file.exists()) && !(await file.stat()).isDirectory()) return new Response(file)
    }
    return new Response('Not Found', { status: 404 })
  },
})
```

h3 2 (the server inside Nitro) and Deno follow the same pattern, with h3's `serveStatic` and `Deno.serve`. Their tested versions are in [`examples/hosts/hosts`](https://github.com/forinda/clarusjs/tree/main/examples/hosts/hosts). Each one finds a page at its address without a trailing slash, keeps file paths inside `dist/client`, and sends a `Content-Type`: browsers refuse a module script that has none.

**The build's headers are yours to send.** `clarusjs serve` and `createMiddleware()` apply the build's `_headers` file to the files they serve: the cache rules, your [`headers`](/guide/deploy#headers) and the [`csp`](/reference/vite-plugin#csp) policy. A fetch host's static helper, or `static: false`, doesn't apply them, so pages go out without that policy. Send them from the host, or keep the files on `createMiddleware()`.

With a fetch handler, the host decides how large a request may be. A [`defineHandler()`](/reference/server#definehandler) endpoint still answers `413` past its own `bodyLimit` (1 MB by default). Plugin values, such as [`useLocals()`](/reference/server#uselocals) and `app`, work in every host above. Each request keeps its own values across `await`, including under concurrent requests.

## WebSockets

The site's handler answers a `Request` with a `Response`. A WebSocket upgrade isn't one, so the server around it takes the upgrade itself, next to the site. Each recipe here is tested in [`examples/hosts`](https://github.com/forinda/clarusjs/tree/main/examples/hosts) (`test/websockets.test.ts`). Each test covers an echo on `/ws`, an upgrade from another origin refused, another path's upgrade refused, and the site still answered on the same server. A malformed frame, or an upgrade on a path that isn't one, closes that socket and nothing else.

**Check the origin.** A browser sends the page's `Origin` with an upgrade, and CORS doesn't apply to sockets. A page on another site could open one with your users' cookies. Accept only your own origin, or none (a client that isn't a browser):

```ts [origin.ts]
export const sameOrigin = (origin: string | null | undefined, host: string | null | undefined) => {
  if (!origin) return true
  try { return new URL(origin).host === host } catch { return false }
}
```

### Node

Express, Fastify and Koa don't see upgrades: they arrive as the HTTP server's `upgrade` event. With [`ws`](https://github.com/websockets/ws):

```ts [sockets.ts]
import type { Server } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocketServer } from 'ws'
import { sameOrigin } from './origin.ts'

// a reset while it's answered mustn't throw out of the process
const refuse = (socket: Duplex, status: string) => {
  socket.on('error', () => socket.destroy()).end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
}

// path: under a base ('/docs/'), the base's /ws (/docs/ws): what the page's withBase('/ws') opens
export function attachSockets(server: Server, { others = 'refuse', path = '/ws' } = {}) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  sockets.on('connection', (ws) => {
    ws.on('error', () => ws.terminate()) // a malformed frame: without it, the error ends the process
    ws.on('message', (data) => ws.send(`echo: ${data}`))
  })
  server.on('upgrade', (request, socket, head) => {
    // the path as sent: new URL() throws on some (`//`), and nothing here would catch it
    if ((request.url ?? '/').split('?', 1)[0] !== path) {
      if (others === 'refuse') refuse(socket, '404 Not Found')
      return // 'leave': another listener's (Vite's HMR)
    }
    socket.on('error', () => socket.destroy())
    if (!sameOrigin(request.headers.origin, request.headers.host)) return refuse(socket, '403 Forbidden')
    sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit('connection', ws, request))
  })
}
```

```ts [server.ts]
const app = express()
app.use(await createMiddleware('.'))
attachSockets(app.listen(3000)) // app.listen() gives the http server
```

`clarusjs serve` takes no upgrades. A site with sockets runs in a server of its own, as above.

### The visitor on a socket {since=0.46.0}

The origin check keeps other sites out, but not who the visitor is: the upgrade listener runs beside the site, so its guards and signed cookies don't run for it. Let the site decide. Give the socket's path an endpoint of its own, and ask it with the upgrade request before taking the socket:

```ts [src/pages/chat.ts]
import { defineHandler, error } from 'clarusjs/server'

// The socket's door: asked with the upgrade request, before the socket is taken
export const GET = defineHandler(({ request, cookies }) => {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return error(426)
  const visitor = cookies.get('visitor')
  return visitor ? { visitor } : error(401)
})
```

```ts [sockets.ts]
import { toRequest } from 'clarusjs/node'
import site from './dist/server/index.mjs'

// The listener above, now async: it waits for the site's answer
server.on('upgrade', async (request, socket, head) => {
  // …the path and origin checks, as above, then:
  if (request.method !== 'GET') return refuse(socket, '405 Method Not Allowed')
  // toRequest() throws at once for a request fetch can't carry (a bad Host): inside then(), so it's a 500 here, not
  // a rejection of this async listener, which would end the process. ORIGIN: the public address behind a TLS proxy,
  // as clarusjs serve and createMiddleware() read it, so the site's own origin check sees https://
  const answer = await Promise.resolve()
    .then(() => site.fetch(toRequest(request, { origin: process.env.ORIGIN }), { req: request }))
    .catch(() => new Response(null, { status: 500 }))
  if (!answer.ok) return refuse(socket, `${answer.status} Refused`)
  const { visitor } = await answer.json()
  sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit('connection', ws, request, visitor))
})
```

The endpoint runs as any request does: through `handle()` and the guards, with the visitor's cookies, signed ones checked. An upgrade is checked as a write is, so one from another site gets a 403 there too, even without an `Origin` (cookies with nothing to say where they came from). Tested in `examples/hosts` (`startGated()` in `hosts/express.ts`).

### In dev and preview

`vite dev` and `vite preview` run on an HTTP server too, which Vite's HMR socket shares. The same function, as a plugin, takes `/ws` under Vite's base. In dev it leaves every other upgrade to Vite; preview has no other listener unless it proxies, so it refuses them, rather than leave them open:

```ts [vite.config.ts]
import type { Server } from 'node:http'
import { defineConfig, type Plugin } from 'vite'
import clarusjs from 'clarusjs/vite'
import { attachSockets } from './sockets.ts'

const under = (base: string) => base.replace(/\/$/, '') + '/ws' // '/docs/' → /docs/ws

// httpServer is typed http.Server | Http2SecureServer: this site's is http.Server
const sockets = (): Plugin => ({
  name: 'site-sockets',
  configureServer(server) { if (server.httpServer) attachSockets(server.httpServer as Server, { others: 'leave', path: under(server.config.base) }) },
  configurePreviewServer(server) {
    attachSockets(server.httpServer as Server, { others: server.config.preview.proxy ? 'leave' : 'refuse', path: under(server.config.base) })
  },
})

export default defineConfig({ plugins: [clarusjs(), sockets()] })
```

### Bun and Deno

Both upgrade a `Request` in the fetch handler, before it reaches the site. Under a base, compare with the base's path (`/docs/ws`), as the page opens it:

```ts [bun.ts]
Bun.serve({
  async fetch(request, server) {
    const { pathname } = new URL(request.url)
    if (pathname === '/ws') {
      if (!sameOrigin(request.headers.get('origin'), request.headers.get('host'))) return new Response(null, { status: 403 })
      return server.upgrade(request) ? undefined : new Response('Expected a WebSocket', { status: 426 })
    }
    if (site.isServerPath(pathname)) return site.fetch(request, { server })
    // …the site's files, as above
  },
  websocket: { message(ws, message) { ws.send(`echo: ${message}`) } },
})
```

```ts [deno.ts]
if (pathname === '/ws') {
  if (!sameOrigin(request.headers.get('origin'), request.headers.get('host'))) return new Response(null, { status: 403 })
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 })
  const { socket, response } = Deno.upgradeWebSocket(request)
  socket.onmessage = (event) => socket.send(`echo: ${event.data}`)
  return response
}
```

### In the page

Open the socket in a [`[use]`](/guide/events#on-an-element-use) function, so it closes when its element goes. Build the URL with `withBase()`, so it keeps the site's base, and switch to `wss:` on an https page:

```tscl [src/pages/socket.tscl]
<script lang="ts">
  import { withBase } from 'clarusjs/navigation'
  let messages = state<string[]>([])
  let draft = state('')
  let open = state(false)
  let socket: WebSocket | undefined
  function connect() {
    const url = new URL(withBase('/ws'), location.href)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (socket = new WebSocket(url))
    ws.onopen = () => { open = true }
    ws.onclose = () => { open = false }
    ws.onmessage = (event) => { messages = [...messages, String(event.data)] }
    return () => { ws.close(); socket = undefined }
  }
  function send() {
    // a closing socket drops what it's sent: keep the draft until one is open
    if (!draft || socket?.readyState !== WebSocket.OPEN) return
    socket.send(draft)
    draft = ''
  }
</script>

<section [use]="connect">
  <form (submit)="$event.preventDefault(); send()">
    <input aria-label="Message" [(value)]="draft" />
    <button type="submit" [disabled]="!open">Send</button>
  </form>
  <ul>
    @for (message of messages; track $index) {
      <li>{{ message }}</li>
    }
  </ul>
</section>
```

### Where sockets don't fit

- **Netlify and Vercel:** the adapters' functions answer a request and end. Vercel's functions can hold a socket when they're a Node server of their own, and Netlify's only through Netlify Server (in early access); neither is the adapter's. For updates from the server, use [server-sent events](/guide/streaming) (`eventStream()`), or a hosted socket service.
- **Cloudflare:** an endpoint returns the socket's upgrade itself, and a Durable Object keeps the sockets of a room across requests. See [a chat room on Cloudflare](/guide/deploy#a-chat-room) {since=0.46.0}.
- **One server's sockets:** each instance holds its own. With more than one, a message for everyone goes through a store they share (Redis, Postgres `LISTEN`/`NOTIFY`), or the room lives in one place (a Durable Object).
- Behind a proxy, pass the upgrade on, with the public `Host`: the origin check compares the page's origin with it. With nginx, that's `proxy_http_version 1.1`, the `Upgrade` and `Connection` headers, and `proxy_set_header Host $http_host` (nginx otherwise sends the upstream's address, and every browser socket is refused with 403).

## The host's objects as `platform`

`load()`, guards and endpoints get the host's request objects as [`platform`](/reference/server#platform). On Node, through `createMiddleware()`, `createListener()`, `clarusjs serve`, `vite dev` and `vite preview`, it is `{ req, res }`, with whatever your middleware put on them, such as Express's `req.user`. With a fetch handler, it is the second argument you pass to `fetch()`, for example Hono's `{ c }` above.

Type it by adding to `Platform`:

```ts [src/platform.d.ts]
import type { NodePlatform } from 'clarusjs/node'

declare module 'clarusjs/server' {
  interface Platform extends Partial<NodePlatform> {}
}
```

```ts [src/pages/admin/+guard.ts]
import type { GuardContext } from 'clarusjs/server'

export function guard({ platform }: GuardContext) {
  if (!(platform?.req as { user?: unknown } | undefined)?.user) return new Response(null, { status: 303, headers: { location: '/sign-in' } })
}
```

## Lower level: `toRequest()` and `sendResponse()`

The bridge the middleware is built on is exported too. `toRequest(req, { origin, limit, res })` makes a fetch `Request` from a Node request:

- It streams the body and counts it against `limit`.
- With `res`, `request.signal` aborts when the client leaves before the answer.
- It rebuilds a body a parser already read, as the middleware does.

`sendResponse(res, response)` writes a `Response` back. It streams the body, and adds `Set-Cookie`, `Vary` and `Link` to any your middleware set.

```ts
import { createServer } from 'node:http'
import { sendResponse, toRequest } from 'clarusjs/node'
import site from './dist/server/index.mjs'

createServer(async (req, res) => {
  try {
    await sendResponse(res, await site.fetch(toRequest(req, { res }), { req, res }))
  } catch (error) {
    // toRequest() throws for a request fetch can't carry (a TRACE, a body a parser already took):
    // answer it here, or Node stops the server on the unhandled rejection
    console.error(error)
    res.headersSent ? res.destroy() : res.writeHead(500).end()
  }
}).listen(3000)
```
