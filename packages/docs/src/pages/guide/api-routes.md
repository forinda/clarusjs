---
title: "API routes"
group: "Server & APIs"
order: 1
description: "Endpoints from file to deploy: a .ts file per route, defineHandler() with schemas, typed api() calls, testing, OpenAPI, and the server deploy it needs."
---

# API routes

<p class="td-lead">An API route is a <code>.ts</code> file beside your pages that exports a handler per HTTP method. It runs on the server, takes a <code>Request</code> and answers a <code>Response</code>, and your islands call it with <code>api()</code>, typed from the file.</p>

## A file per route

A `.ts` file under `src/pages` that exports `GET`, `POST`, `PUT`, `PATCH`, `DELETE` or `OPTIONS` is an endpoint, at its file's route, as for pages ([Routing](/guide/routing)): `src/pages/api/notes.ts` answers `/api/notes`, `src/pages/api/notes/[id].ts` answers `/api/notes/42`, and `[...path].ts` catches the rest.

A handler is written in either of two forms, and the examples in these docs show both: [`defineHandler()`](#checked-and-typed-definehandler), which returns data (sent as JSON) and can check its input with schemas, or a plain `RequestHandler`, a function from the request's context to a `Response`. They're interchangeable: `defineHandler()` makes a `RequestHandler`. Pick a tab and the examples on every page follow. An example that checks its input with schemas shows `defineHandler()` alone: by hand, that's reading the body within the size limit, parsing JSON and forms alike, and writing the 400 yourself.

::: code-group handler
```ts [defineHandler()]
// src/pages/api/notes.ts
import { defineHandler } from 'clarusjs/server'
import { listNotes, saveNote } from '../../server/notes.ts'

export const GET = defineHandler(({ locals }) => listNotes(locals.user)) // data: sent as JSON

export const POST = defineHandler(async ({ request, locals }) => {
  const note = await saveNote(locals.user, await request.json())
  return Response.json(note, { status: 201 })
})
```
```ts [RequestHandler]
// src/pages/api/notes.ts
import type { RequestHandler } from 'clarusjs/server'
import { listNotes, saveNote } from '../../server/notes.ts'

export const GET: RequestHandler = ({ locals }) => Response.json(listNotes(locals.user))

export const POST: RequestHandler = async ({ request, locals }) => {
  const note = await saveNote(locals.user, await request.json())
  return Response.json(note, { status: 201 })
}
```
:::

- **Methods:** `HEAD` runs `GET` without the body. A method the file doesn't export gets a 405, with an `Allow` header listing those it does.
- **The context** is a `load()`'s: `request`, `url`, `params`, [`cookies`](/reference/server#cookies), the [`locals`](/reference/server#locals) your `handle()` filled (the signed-in user, say) and [`platform`](/reference/server#platform) (the host's bindings, on Cloudflare). There is no `status()`: the status goes on the `Response`.
- **A page wins a shared path** (through a `[param]` or a catch-all too: `clarusjs check` and `vite build` warn on an endpoint a page answers for {since=0.43.1}), and a `.ts` file that exports no method is a helper module, not a route.
- **`.well-known`** {since=0.32.0}: `src/pages/.well-known/security.txt.ts` answers `/.well-known/security.txt`, as any folder does.
- **A 404 of your own is kept:** `Response.json({ error: 'not found' }, { status: 404 })` reaches the client as you wrote it, in `vite dev` and `vite preview` too {since=0.32.0}.
- **Endpoints in a folder of their own:** list it in [`api.dirs`](/reference/vite-plugin#apidirs) with a prefix (`{ dir: 'src/api', prefix: '/api' }`). It holds endpoints only.

## Checked and typed: defineHandler()

Wrap a handler in [`defineHandler()`](/reference/server#definehandler) to have its params, query and body checked by a [Standard Schema](https://standardschema.dev) (Zod, Valibot, ArkType) before it runs. It gets them parsed and typed, and returns data, sent as JSON. The example uses Zod, which a new project doesn't have:

::: code-group

```sh [pnpm]
pnpm add zod
```

```sh [npm]
npm install zod
```

:::

```ts [src/pages/api/greet.ts]
import { defineHandler } from 'clarusjs/server'
import { z } from 'zod'

export const POST = defineHandler({ body: z.object({ name: z.string().trim().min(1, 'Enter a name.') }) }, ({ body }) => ({
  greeting: `Hello, ${body.name}!`,
}))
```

A request its schemas refuse never reaches the handler: it gets a 400 with [problem details](https://www.rfc-editor.org/rfc/rfc9457) (`application/problem+json`), naming the part and its issues:

```json
{ "type": "about:blank", "title": "Invalid request", "status": 400, "part": "body", "issues": [{ "message": "Enter a name.", "path": ["name"] }] }
```

Params and query arrive as strings, so their schemas coerce (`z.coerce.number()`). Data the handler returns is sent with `Response.json()`, and nothing at all answers 204. Return a `Response` yourself for another status or headers.

## Typed params: ./$types {since=0.38.0}

`clarusjs check` and the dev server write each route folder a `./$types` with its routes' params, named by their files: `Context` types a `defineHandler()` handler's context, `RequestHandler` {since=0.41.0} an endpoint method, `LoadContext` {since=0.41.0} a `load()`'s, and `Params` the params alone. With `"rootDirs": [".", ".clarusjs/types"]` in `tsconfig.json` ([Getting started](/guide/getting-started#typescript-or-javascript)), it imports from beside the file:

::: code-group handler
```ts [defineHandler()]
// src/pages/api/notes/[id].ts
import { defineHandler } from 'clarusjs/server'
import type { Context } from './$types'

export const GET = defineHandler(({ params }: Context) => ({ id: params.id })) // params.slug: an error, the route has only id
```
```ts [RequestHandler]
// src/pages/api/notes/[id].ts
import type { RequestHandler } from './$types'

export const GET: RequestHandler = ({ params }) => Response.json({ id: params.id }) // params.slug: an error
```
:::

A page's `load()` takes `LoadContext` the same way:

```ts
// src/pages/notes/[id].load.ts
import type { LoadContext } from './$types'

export const load = ({ params }: LoadContext) => ({ id: params.id }) // params.slug: an error
```

- **One route in the folder:** `Params`, `Context`, `RequestHandler` and `LoadContext` are its. **Several** (`index.tscl` and `[item].ts`): name the one by its file, `Params<'[item]'>`, `LoadContext<'index'>`.
- **Without `./$types`,** `LoadContext`, `GuardContext` and `RequestHandler` from `clarusjs/server` take the params as a type argument: `GuardContext<{ id: string }>`.
- **A catch-all** `[...path]` is a string; an optional one, `[[...path]]`, may be missing (`path?: string`).
- **With a `params` schema,** the schema's output types them instead, and `./$types` isn't needed.

## Calling it: api()

An island calls an endpoint by its route with [`api()`](/reference/fetch#api) from `clarusjs/fetch`. `clarusjs check` and the dev server write `.clarusjs/endpoints.d.ts`, so a route or method that doesn't exist is a type error, and so is a body the schema doesn't take; the answer is typed as the handler's data (a `defineHandler()`'s: a plain `RequestHandler` returns a `Response`, so its answer is `unknown`; type it yourself, `as { greeting: string }`). Add the file to your tsconfig's `include` ([Getting started](/guide/getting-started)).

```ts
import { api } from 'clarusjs/fetch'

const { greeting } = await api('/api/greet', 'POST', { body: { name } })
```

A refusal throws, with the problem details as its `data`: `e.data.issues[0].message` is the first issue. This site's endpoint `/api/demo-greet` is the example above, with a hand-written schema; send an empty name to see the 400:

<greet-demo />

The visitor's cookies go along with `api()`, so `handle()` has resolved their session. A token for another API stays in the endpoint and never reaches the browser.

## What the server does for you

- **Writes from other sites are refused:** a `POST`, `PUT`, `PATCH` or `DELETE` from another origin gets a 403, which blocks cross-site request forgery. Behind a proxy that ends HTTPS, set the [site's address](/guide/deploy#node). Trust your other origins with [`csrf.trustedOrigins`](/reference/vite-plugin#csrf); a webhook endpoint exports `csrf = false`. The rules: [Endpoints](/reference/server#endpoints).
- **Private when signed in:** an answer to a request with a `Cookie` or `Authorization` header, and no `Cache-Control` of its own, gets `Cache-Control: private, no-store`, so a shared cache never serves it to someone else.
- **Bodies are limited:** 1 MB by default; over it, a 413 with problem details. Raise it for one endpoint with `export const config = { bodyLimit: 50_000_000 }` in its file (or `bodyLimit` in `defineHandler()`'s schemas), for a folder with a [`+config.ts`](/reference/server#folder-config), or for the site with [`api.bodyLimit`](/reference/vite-plugin#apibodylimit). See [Uploads](/guide/uploads).
- **`request.signal` aborts when the visitor leaves:** pass it to slow work (`fetch(url, { signal: request.signal })`) so it stops too.

## Testing

The handler `vite build` writes, `dist/server/index.mjs`, answers a `Request` as it does when deployed, endpoints included, with no server and no port:

```ts
import { expect, test } from 'vitest'

// after vite build; import() with a URL, so TypeScript doesn't look for the built file's types
const handler: { fetch(request: Request): Promise<Response> } = (await import(new URL('../dist/server/index.mjs', import.meta.url).href)).default

test('an empty name is refused', async () => {
  const res = await handler.fetch(new Request('http://localhost/api/greet', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost' },
    body: JSON.stringify({ name: '' }),
  }))
  expect(res.status).toBe(400)
})
```

Send `origin` as a browser does when the request carries a `Cookie`. More in [Testing](/guide/testing#test-pages-and-endpoints).

## OpenAPI and devtools

In development, `/__clarusjs/openapi.json` is an [OpenAPI 3.1](https://spec.openapis.org/oas/v3.1.0) document of your endpoints, made on each request: open it in Swagger UI or an API client. A `defineHandler()`'s schemas describe its params, query, body and answer ([OpenAPI in development](/reference/server#openapi-in-development)). Set [`api.openapi`](/reference/vite-plugin#apiopenapi) to publish it with the site.

A Vite plugin of your own (devtools, say) can read the same list from the clarusjs plugin while the dev server runs:

```ts
const clarus = server.config.plugins.find((p) => p.name === 'clarusjs')
const endpoints = await clarus.api.endpoints() // [{ route, file, methods: [{ method, params, schemas }] }]
```

Each method's `schemas` are its `defineHandler()` schemas as JSON Schema (`null` for one without a converter). It rejects outside the dev server.

[`@clarusjs/devtools`](https://www.npmjs.com/package/@clarusjs/devtools) uses it to run requests from its panel: pick an endpoint in the Routes tab, and its form is prefilled from these schemas (since 0.31.0).

### Who answered a request

In development, every response says which step answered it, and how long each step took (since 0.31.0):

```http
x-clarusjs-answered-by: guard src/pages/admin/+guard.ts
server-timing: guard;dur=1.2;desc="src/pages/admin/+guard.ts", handle;dur=1.6;desc="src/server.ts"
```

The steps are `handle()`, each folder's guard, the page's `load()`, the endpoint and the render, in the order they finish, and `csrf` for a write from another site, refused before the endpoint runs {since=0.45.0} (so `handle()`, which waits for the rest, comes last). A step that returns a `Response` answered; otherwise the render did. A redirect from a guard no longer looks like one from a `load()`. The browser's Network panel shows `Server-Timing` under Timing, and devtools' Requests tab lists the last 200 requests. A build sends neither header.

## Deploying

Endpoints are server routes: they need a host that runs code, through an [adapter](/guide/deploy) (Netlify, Vercel, Cloudflare) or [`clarusjs serve`](/guide/deploy#node) on Node. A static host (GitHub Pages, a bucket) serves the pages but not the endpoints.

## More

- [Uploads](/guide/uploads): files in a form, their size and progress.
- [Storage](/guide/storage): sending files straight to S3, R2 and the others with a signed URL.
- [Streaming](/guide/streaming): answers sent as they're made, server-sent events and NDJSON.
- [Authentication](/guide/auth): sessions in `handle()`, and guarding endpoints with `+guard.ts`.
