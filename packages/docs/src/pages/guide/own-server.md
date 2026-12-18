---
title: "Your own server"
group: "Build & deploy"
order: 4
description: "Serve a built clarusjs site from Express, Fastify, Koa, Hono, h3, Bun or Deno, next to your own routes."
---

# Your own server {since=0.36.0}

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
