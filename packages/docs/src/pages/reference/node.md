---
title: "clarusjs/node"
group: "APIs"
order: 10
description: "clarusjs/node: serve a built site on Node, or mount it in Express, Fastify or your own http server; Node requests and responses to and from fetch."
---

# clarusjs/node {since=0.17.0}

Serving a built site (`vite build`'s `dist/`) on Node. `clarusjs serve` is `serve()` from the command line. To put a site inside a server you already have, see [Your own server](/guide/own-server); to deploy one, [Deploying](/guide/deploy#node).

## serve() {since=0.17.0}

```ts
function serve(options?: ServeOptions): Promise<Server>
```

Serves a built site, and resolves once it listens: files from `dist/client` (a page at `<path>/index.html`), then server routes and endpoints, then `404.html`.

```ts
import { serve } from 'clarusjs/node'
const server = await serve({ root: '.', port: 8080 })
```

### ServeOptions

```ts
type ServeOptions = { root?: string; port?: number; host?: string; origin?: string; allowedHosts?: string[] | true }
```

- **`root`:** the project folder, the one holding `dist/`, or a build's own [`build.outDir`](/reference/vite-plugin#what-it-does) (the folder holding `client/`). Default: the current folder.
- **`port`:** default `$PORT`, else 3000. `0` picks a free port.
- **`host`:** default `$HOST`, else `0.0.0.0` (every interface, as a container needs).
- **`origin`:** the site's public address, the origin of request URLs. Default `$ORIGIN`, else `site.url`, else the `Host` header, which the client chooses.
- **`allowedHosts`:** with no origin, the `Host` names served besides localhost and IP addresses, with Vite's `server.allowedHosts` rules (`.example.com` allows its subdomains too; `true` allows any). Default `$ALLOWED_HOSTS`, comma-separated, `*` for any.

## createListener() {since=0.17.0}

```ts
function createListener(root?: string, options?: Pick<ServeOptions, 'origin' | 'allowedHosts'>): Promise<(req: IncomingMessage, res: ServerResponse) => Promise<void>>
```

The request listener `serve()` uses, for your own `http.createServer()` or a framework that takes one. It answers every request: a file, else a server route or endpoint, else the 404 page.

```ts
import { createServer } from 'node:http'
import { createListener } from 'clarusjs/node'

const site = await createListener('.')
createServer((req, res) => (req.url === '/healthz' ? res.end('ok') : site(req, res))).listen(3000)
```

## createMiddleware() {since=0.35.0}

```ts
function createMiddleware(root?: string, options?: MiddlewareOptions): Promise<(req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => Promise<void>>
type MiddlewareOptions = Pick<ServeOptions, 'origin' | 'allowedHosts'> & { static?: boolean; notFound?: boolean }
```

A `(req, res, next)` middleware for Express, Connect, or Fastify through `@fastify/middie`. It answers `dist/client`'s files and the site's server routes and endpoints, and calls `next()` for anything else, so the host's own routes after it run. Mounted under a path (`app.use('/docs', …)`), that path must be the build's `base`.

- **`static`:** answer `dist/client`'s files (default `true`); `false` leaves them to the host, a CDN or its own static middleware.
- **`notFound`:** answer what the site doesn't own with its 404 page (default `false`: `next()`).

```ts
import express from 'express'
import { createMiddleware } from 'clarusjs/node'

const app = express()
app.use(await createMiddleware('.'))
app.get('/healthz', (req, res) => res.send('ok'))
```

## toRequest() {since=0.35.0}

```ts
function toRequest(req: IncomingMessage, options?: ToRequestOptions): Request
type ToRequestOptions = { origin?: string; limit?: number; res?: ServerResponse }
```

The fetch `Request` for a Node request (`node:http`, Express, Fastify's raw request), for a handler's `fetch()`. Its body is streamed and counted against `limit`. A body a parser in front already read (`req.body`: a Buffer, a string, JSON, a flat form) is sent on from that, without its `Content-Length`. That body is the parsed one, not the bytes as sent, so a webhook that checks a signature over the raw body needs clarusjs mounted before the parser. A body it can't rebuild throws, saying to mount clarusjs first.

- **`origin`:** the site's public address, trusted over the `Host` header.
- **`limit`:** the most bytes a body may have (default `$BODY_LIMIT`, else 1 MB); past it, reading the body fails, which a [`defineHandler()`](/reference/server#definehandler) answers with 413.
- **`res`:** the response; with it, `request.signal` aborts when the client goes away before the answer is sent.

## sendResponse() {since=0.35.0}

```ts
function sendResponse(res: ServerResponse, response: Response): Promise<void>
```

Writes a fetch `Response` to a Node response: its status and headers (added to the `Vary`, `Link` and `Set-Cookie` an earlier middleware set), and its body streamed as it comes (an event stream, a long render), with backpressure. A client that goes away cancels the body.

```ts
import { createServer } from 'node:http'
import { sendResponse, toRequest } from 'clarusjs/node'
import handler from './dist/server/index.mjs' // the built server (vite build)

createServer(async (req, res) => {
  // toRequest() throws for a request fetch can't carry (TRACE): catch it, or Node stops on the unhandled rejection
  try { await sendResponse(res, await handler.fetch(toRequest(req, { res }))) }
  catch { res.headersSent ? res.destroy() : res.writeHead(500).end() }
}).listen(3000)
```

## NodePlatform {since=0.35.0}

```ts
type NodePlatform = { req: IncomingMessage; res: ServerResponse }
```

What `load()`, guards and endpoints get as `platform` when served on Node (`clarusjs serve`, `createListener()`, `createMiddleware()`, `vite dev` and `vite preview`): the host's request and response, with whatever its middleware put on them, such as Express's `req.user`. Type it by augmenting `Platform`:

```ts
import type { NodePlatform } from 'clarusjs/node'

declare module 'clarusjs/server' {
  interface Platform extends Partial<NodePlatform> {}
}
```
