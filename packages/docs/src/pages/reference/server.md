---
title: "Server"
group: "APIs"
order: 3
description: "Server code: load()'s context (cookies, locals), handle(), handleError(), redirect(), error(), render() a view to HTML, readManifest(), the handler."
---

# Server

<p class="td-lead">Server code: a server route's <code>load()</code>, and the handler <code>vite build</code> writes. For when a route renders on each request, see <a href="/guide/rendering-modes">Rendering modes</a>.</p>

## LoadContext

```ts
type LoadContext = { params: Record<string, string>; request: Request; cookies: Cookies; locals: Locals; url: URL; status(code: number): void; cache(value: string): void; platform?: Platform; fetch: typeof fetch; posted?: Posted }
```

What a page's `load()` gets: the route's params, the request, the request's [cookies](#cookies), the [locals](#locals) that [`handle()`](#handle) filled, `url` {since=0.25.0}, `status()` {since=0.28.0}, [`cache()`](#cache) {since=0.46.0}, [`platform`](#platform) {since=0.29.0}, [`fetch`](#fetch) {since=0.41.0} and `posted` {since=0.38.0}: on a server page whose form post failed, what was sent and the errors (see [fail()](#fail)).

`url` is the page's URL, with its query. When [fragment navigation](/guide/fragment-navigation) or the [client router](/guide/client-routes) fetches the page as `/index.frag.html` or `/__data.json`, `url` (and `request.url`) are still the page's, so `url.pathname` is the same either way. A route built once (static, or a client route's data) can read `url.pathname` but not its query: it is built without one, for everyone, so reading `url.search` or `url.searchParams` there is an error naming the route, as cookies and headers are; its `request.url` has no query either, and `request.clone()` is guarded the same way {since=0.43.1}. Make the route `'server'` to read the query. Prerendering asks for each page at the site's address (`site.url`, else `http://localhost`), so `url.origin` there is the site's {since=0.43.1}.

```ts
// src/pages/stores/[slug].load.ts (a server route)
export function load({ params, url }: LoadContext) {
  return { slug: params.slug, tab: url.searchParams.get('tab') ?? 'overview' }
}
```

```ts
// src/pages/account.load.ts (a server route)
import type { LoadContext } from 'clarusjs/server'

export function load({ params, cookies, locals }: LoadContext) {
  return { id: params.id, user: locals.user, theme: cookies.get('theme') ?? 'light' }
}
```

### fetch() {since=0.41.0}

```ts
// src/pages/account.load.ts (a server route)
export async function load({ fetch }: LoadContext) {
  const orders = await (await fetch('/api/orders')).json()
  return { orders }
}
```

`fetch` on a `load()`, guard or endpoint context answers this site's own URLs in process, with no HTTP: the request runs through `handle()`, the guards and the endpoint as a visitor's would, with the visitor's `Cookie` and `Authorization` headers. A relative URL is this site's; under a [base](/guide/deploy-under-a-path) it may carry the base or not (`/docs/api/me` and `/api/me` are the same endpoint) {since=0.43.1}. Any other origin goes to the global `fetch`. When the request it runs for came from this site, a write through it passes the cross-site check, since it comes from the site itself. When that request came from another site, the inner request carries that request's `Origin` and `Referer` and is marked cross-site, so it can't be used to launder a write. So a loader or a tool can reuse an endpoint without repeating its checks or bypassing them.

- **`Set-Cookie` stays on the inner answer:** a cookie the endpoint sets doesn't reach the visitor. Set it on the outer `cookies` too, if it should.
- **A page built once fetches without credentials:** on a static page, `fetch` sends no `Cookie` or `Authorization`, in `vite dev` too, as at build time.
- **As fetch does:** `credentials: 'omit'` sends none of the visitor's; redirects are followed (`redirect: 'manual'` returns them, `'error'` rejects), and one to another origin goes there without the visitor's credentials; an aborted `signal` rejects at once. The visitor leaving aborts it too: the inner request's `request.signal` fires, so its endpoint can stop.
- **Ten requests deep, it fails:** an endpoint that fetches itself is stopped, rather than looping.
- **Build a URL from input with care:** `` fetch(`/api/${input}`) `` with a visitor's input can name any of the site's routes, with that visitor's cookies, as a write from the site itself.

### cache() {since=0.46.0}

`cache(value)` sets the page's `Cache-Control`, for a server route that's the same for everybody: `/terms`, or a public page under a layout that reads the session. Without it, every server route's page is `private, no-store`.

```ts
// src/pages/terms.load.ts
import type { LoadContext } from 'clarusjs/server'

export async function load({ locals, cache }: LoadContext) {
  // the same page for everyone who isn't signed in: a CDN may keep it a minute
  if (!locals.user) cache('public, max-age=60, stale-while-revalidate=600')
  return { terms: await readTerms() }
}
```

- **Without credentials only.** A request with a `Cookie` or an `Authorization` header stays `private, no-store`, so a signed-in visitor's page never lands in a shared cache, even when the same `load()` says public. A value that's private itself (`private` or `no-store` as a directive of its own, such as `private, max-age=30`) applies to every request; `private="Set-Cookie"`, which covers one field, doesn't count.
- **Varies by credentials.** A public answer gets `Vary: Cookie, Authorization`, so a cache keeps the page for a visitor without credentials apart from any other.
- **Never with a cookie set.** An answer that sets a cookie is made `private`, as any answer is (see [handle()](#handle)).
- **Its page, fragment and data.** The page asked for as a [fragment](/guide/fragment-navigation) carries the same value, and so does a [guarded client route](/guide/client-routes)'s `__data.json`, whose `load()` runs per request.
- **Check what's personal.** Who the visitor is comes from their cookies or an `Authorization` header here. If your `handle()` reads them from anything else (a query token, a client certificate), don't call `cache()` with a public value for such requests.
- **The page's own `load()`, on a server route** (or a guarded client route's data). On a static or client route, which is built once, it's an error: their headers come from the [`headers`](/reference/vite-plugin#headers) option. A layout's or a component's loader can't call it.

### status()

`status(code)` serves the page's own HTML with that status: `200`, or an error status from `400` to `599`. Use it for a page that exists but has nothing to show, such as a record that's not there (404) or content that was removed (410). The page renders as usual, in its layouts; only the status changes. To answer with a *different* page, the site's page for a status, return [`error()`](#error) instead.

```ts
// src/pages/users/[id].load.ts (a server route)
import type { LoadContext } from 'clarusjs/server'

export async function load({ params, status }: LoadContext) {
  const user = await db.user(params.id)
  if (!user) status(404)
  return { user }
}
```

- **Server routes only.** A static or client route is built once and served as a file, with 200: calling `status()` there fails the build (and the dev server), naming the route.
- **The page's own `load()` only.** A layout's `+layout.load.ts` or a component's loader can't set it: calling it there is an error.
- **[Fragment navigation](/guide/fragment-navigation)** gets the page's fragment with the status too, and loads the page normally instead of swapping it in.
- [Guards](#guard) and [endpoints](#endpoints) don't get `status()`: a guard returns [`error()`](#error), an endpoint its own `Response`.

## platform {since=0.29.0}

What the host passes with the request, to a `load()`, a [guard](#guard) and an [endpoint](#endpoints): on [Cloudflare](/guide/deploy#cloudflare), the Worker's `env` (its bindings: variables, secrets, R2 buckets, KV, D1) and `ctx` (`waitUntil()`); on [Netlify](/guide/deploy#netlify), the function's `context` (`geo`, `site`, `waitUntil()`) {since=0.46.0}; on Node (`clarusjs serve`, your own server), its request and response (`req`, `res`). Elsewhere it's undefined: `process.env` holds the variables, and services are reached by their SDKs.

::: code-group handler
```ts [defineHandler()]
// src/pages/api/files/[key].ts
import { defineHandler } from 'clarusjs/server'

export const PUT = defineHandler(async ({ params, request, platform }) => {
  await platform!.env.FILES.put(params.key, request.body)
}) // nothing returned: a 204
```
```ts [RequestHandler]
// src/pages/api/files/[key].ts
import type { RequestHandler } from 'clarusjs/server'

export const PUT: RequestHandler = async ({ params, request, platform }) => {
  await platform!.env.FILES.put(params.key, request.body)
  return new Response(null, { status: 204 })
}
```
:::

Type it for your app by adding to the `Platform` interface, with the types Wrangler generates (`wrangler types`):

```ts
// src/env.d.ts
import 'clarusjs/server' // a module, so this adds to clarusjs/server's types instead of replacing them

declare module 'clarusjs/server' {
  interface Platform { env: Env; ctx: ExecutionContext }
}
```

## cookies

```ts
cookies.get(name: string, options?: { signed?: boolean }): string | undefined
cookies.getAll(): Record<string, string>
cookies.set(name: string, value: string, options?: CookieOptions): void
cookies.delete(name: string, options?: Omit<CookieOptions, 'maxAge' | 'expires' | 'signed'>): void
```

The request's cookies, read from its `Cookie` header. What `set()` and `delete()` change is sent on the answer as `Set-Cookie`, whatever the answer is: the page, its data or fragment, or a `redirect()`. `get()` sees this request's own changes. Browsers drop a cookie whose name and value (encoded, with its signature when signed) pass 4096 bytes, so `set()` throws for one {since=0.43.1}: keep a key in the cookie and the data on the server.

### Options

`CookieOptions`: `path`, `domain`, `maxAge` (seconds), `expires`, `httpOnly`, `secure`, `sameSite` (`'lax'`, `'strict'` or `'none'`), `partitioned`, `priority` and `signed`.

`delete()` takes the same options but `maxAge` and `expires`: a browser removes a cookie only for a removal with the attributes it was set with. A cookie `set()` earlier in the same request, with the same name, `path` and `domain`, is removed with the attributes `set()` gave it; those you pass to `delete()` win.

### Partitioned and priority {since=0.41.0}

- `partitioned: true` adds `Partitioned` (CHIPS): the browser keeps the cookie per top-level site, for a page embedded in other sites (with `sameSite: 'none'`). It is always `secure`, in the dev server too; `secure: false` with it is an error. Delete it with `partitioned: true` as well.
- `priority: 'low' | 'medium' | 'high'` adds `Priority`: which cookies Chromium keeps longest when a site has too many.

### Signed {since=0.41.0}

```ts
cookies.set('session', user.id, { signed: true })
const id = cookies.get('session', { signed: true }) // undefined if it was changed, or never signed
```

`signed: true` writes the value with an HMAC-SHA256 signature after it (`value.signature`), keyed by the [`COOKIE_SECRET`](/guide/environment-variables) environment variable. `get(name, { signed: true })` gives the value back only if the signature verifies: a value the visitor changed, one copied from another cookie (the signature covers the name too) or one signed with a secret no longer listed is `undefined`.

- **The value is readable,** only not changeable: don't sign what the visitor mustn't see. Keep a session's data on the server and sign its id.
- **It doesn't expire by itself:** `maxAge` tells the browser when to drop it, but a visitor who kept an old signed value can send it again, and it still verifies. When that matters (a session ended on the server), check the id against your store, or put an expiry time in the value.
- **Rotation:** `COOKIE_SECRET` takes several secrets separated by commas. The first signs, and every one verifies. Put a new secret first, and drop the old one once the cookies it signed have expired.
- **Each secret has at least 32 characters** (`openssl rand -base64 32` makes one). Reading or setting a signed cookie without `COOKIE_SECRET`, or with a shorter secret, is an error naming the variable; a site that never signs doesn't need it.
- Signatures are checked once per request, before `handle()` runs, with Web Crypto (`crypto.subtle`), on every host.

### Caveats

- **Secure by default:** `path: '/'`, `httpOnly: true` (scripts can't read it), `sameSite: 'lax'`, and `secure: true`, so the cookie is only sent over HTTPS. The exception is the Vite dev server, so development over plain http works; browsers also accept secure cookies from `http://localhost`, so `vite preview` works. It's never guessed from the request's address: behind a proxy, production can see `http://localhost` too. Pass an option to change one.
- **Set before the response goes:** its `Set-Cookie` headers go with the response. Setting or deleting a cookie after it was sent (while a stream's body is written, in an [eventStream()](#eventstream) source) throws {since=0.43.1}.
- **Only on the server:** a static page's `load()` runs once at build, for everyone, so it has no visitor's cookies or headers to read. Using `cookies` or `request.headers` there fails the build: `"/account reads cookies, but static routes are built once for everyone: make it 'server'"`. The same goes for a client route's data. `handle()` still runs for static pages, with no cookies; in development it runs with them, so `clarusjs dev` warns once per static or client route that `handle()` answers, or sets `locals` for when the route has a `load()` to read them. `clarusjs explain` shows which server routes read cookies.
- **Names** must be cookie tokens: no spaces or separators. Values are URL-encoded on the way out and decoded on the way in.
- **Prefixed names** are checked as browsers check them: a `__Secure-` or `__Host-` cookie is always `secure` (in the dev server too), and a `__Host-` one keeps `path: '/'` and no `domain`. Setting one otherwise is an error, rather than a cookie the browser silently drops.

## locals

```ts
interface Locals {}
```

Data one request carries from [`handle()`](#handle) to every `load()`, such as the signed-in user. Declare what it holds once, and every loader is checked against it:

```ts
// src/server.ts
declare module 'clarusjs/server' {
  interface Locals { user?: { id: string; name: string; role: string } }
}
```

## useLocals() {since=0.34.0}

```ts
function useLocals(): Locals
```

This request's [locals](#locals), anywhere on the server while it runs: a helper module, a component's script while it renders. The same object `load()`, guards and `handle()` get, with the values [plugins provide](/reference/plugins#provide). Outside a request it throws.

```ts
import { useLocals } from 'clarusjs/server'
export const currentUser = () => useLocals().user
```

## app {since=0.34.0}

```ts
const app: App
```

The values [plugins provide](/reference/plugins#provide) to the whole server, each made on first read and kept for the process. A plugin types what it adds by augmenting `App` in `clarusjs/server`.

## handle()

```ts
type Handle = (context: { request: Request; cookies: Cookies; locals: Locals; resolve(): Promise<Response> }) => void | Response | Promise<void | Response>
```

An optional `handle` export in `src/server.ts` runs once per request, before any page loads. It turns the request (usually a session cookie) into `locals`, so pages never parse cookies themselves. Returning a `Response`, such as `redirect('/login')`, answers the request instead of the page.

```ts
// src/server.ts
import type { Handle } from 'clarusjs/server'

export const handle: Handle = async ({ cookies, locals }) => {
  const session = cookies.get('session')
  if (session) locals.user = await sessions.find(session)
}
```

`handle()` sees every request as it came, so a page reached by [fragment navigation](/guide/fragment-navigation) arrives as `/account/index.frag.html`, and a [client route](/guide/client-routes)'s data as `/account/__data.json`. A check on the page's own path (`url.pathname === '/account'`) misses those two. To guard a page, use its [`+guard.ts`](/guide/auth#guarding-a-folder), which runs for the page, its fragment and its data alike; in `handle()`, match the path with what may follow it (`/^\/account(\/|$)/`).

If `handle()` throws, the request gets a 500, and the error goes to the server's log.

### Changing the answer

`resolve()` {since=0.26.0} gives the answer the request gets without `handle()`: the page, the endpoint's `Response`, a redirect or the error page. Return it with headers added (a per-request `Content-Security-Policy`, `Cache-Control`), or return another `Response` instead.

```ts
// src/server.ts
export const handle: Handle = async ({ cookies, locals, resolve }) => {
  locals.user = await sessions.find(cookies.get('session'))
  const response = await resolve()
  response.headers.set('x-frame-options', 'DENY')
  return response
}
```

- **It answers once:** calling `resolve()` again gives the same `Response`. If `handle()` calls it and returns nothing, that `Response` is the answer.
- **Set `locals` before calling it:** pages and endpoints run inside `resolve()`. Cookies set after it still reach the answer.
- **A `Response` from `fetch()` or `Response.redirect()` has read-only headers,** also when an endpoint or `load()` returns one: copy it (`new Response(r.body, r)`) to change them. Pages, `redirect()` and error pages can be changed as they are.
- **Caching:** the `Response` `resolve()` gave, returned itself (headers changed on it or not), is cached as it would be without `handle()`, so a public page stays public. Any other `Response`, a copy of it included, is `private, no-store` unless it sets `Cache-Control`: it may hold the visitor's data.

## handleError() {since=0.26.0}

```ts
type HandleError = (context: { error: unknown; request: Request; locals: Locals }) => void | Promise<void>
```

An optional `handleError` export in `src/server.ts` hears every unexpected server error: a `load()`, render, guard, endpoint or `handle()` that throws, and a streamed response (an endpoint's, or one a `load()` or `handle()` returns {since=0.43.1}) whose source fails after its headers were sent (the answer then ends early; it is logged too). A client that leaves mid-stream is not an error. It gets the error, the request and its [locals](#locals), and is where you report it to an error tracker.

```ts
// src/server.ts
import type { HandleError } from 'clarusjs/server'

export const handleError: HandleError = ({ error, request, locals }) => {
  Sentry.captureException(error, { extra: { url: request.url, user: locals.user?.id } })
}
```

### Caveats

- **It can't change the answer:** the visitor gets the [500 page](/guide/routing) (or plain text), with nothing of the error in it, whatever `handleError()` does. The error is still logged.
- **It is awaited** before the 500 is sent. If it throws, that is logged too, and the answer is the same.
- **Not for a 404,** nor for a request whose visitor went away before the answer.
- **In development it runs too,** before the dev server shows the error.


## handleTrace() {since=0.38.0}

```ts
type HandleTrace = (trace: {
  request: Request
  status: number
  ms: number
  steps: { step: 'handle' | 'guard' | 'around' | 'csrf' | 'load' | 'endpoint' | 'render'; file: string; ms: number }[]
  error?: unknown
}) => void | Promise<void>
```

An `around` step {since=0.45.0} is a folder's [`+around.ts`](#around), timed with what it wraps. A `csrf` step {since=0.45.0} is a write from another site refused (403) before the endpoint or page `POST` ran: its file is the endpoint's, and no `endpoint` step follows.

An optional `handleTrace` export in `src/server.ts` hears each request once it is answered: its status, its time in ms, and every step that ran, with its file and time, in the order the steps finished. `error` is there when the request met an unexpected error (the one [`handleError()`](#handleerror) heard). Forward it to your logs or OpenTelemetry.

```ts
// src/server.ts
import type { HandleTrace } from 'clarusjs/server'

export const handleTrace: HandleTrace = ({ request, status, ms, steps }) => {
  if (ms > 500) console.warn(`slow ${request.method} ${new URL(request.url).pathname} ${status} ${ms}ms`, steps)
}
```

### Caveats

- **It isn't awaited:** the response is sent without waiting for it, so keep it to a quick call (an exporter that batches). If it throws, that is logged.
- **Without it, nothing is timed.** It works in every host and deploy adapter, as `handle()` does.
- **No `Server-Timing` header:** it is added only in `vite dev`, where [devtools](/guide/devtools) shows the same steps. File names show your project's layout, so a production response never carries them.
- **`handle()` first:** a `handle()` that returns without calling `resolve()` finishes before the page's steps; one that calls `resolve()` finishes after them.

## Endpoints

```ts
type RequestHandler = (context: Omit<LoadContext, 'status' | 'cache'>) => Response | Promise<Response>
```

A `.ts` file under `src/pages` (not a `.load.ts`) that exports `GET`, `POST`, `PUT`, `PATCH`, `DELETE` or `OPTIONS` is an endpoint, at its file's route: `src/pages/api/items.ts` answers `/api/items`, and `src/pages/api/items/[id].ts` answers `/api/items/42` with `params.id`. Each handler gets the same context as a `load()` (the request, its `url`, params, [cookies](#cookies) and [locals](#locals)), without `status()`: it sets its status on the `Response` it returns.

::: code-group handler
```ts [defineHandler()]
// src/pages/api/items.ts
import { defineHandler } from 'clarusjs/server'

export const GET = defineHandler(({ locals }) => listFor(locals.user)) // data: sent as JSON

export const POST = defineHandler(async ({ request, locals }) => {
  const item = await save(locals.user, await request.json())
  return Response.json(item, { status: 201 })
})
```
```ts [RequestHandler]
// src/pages/api/items.ts
import type { RequestHandler } from 'clarusjs/server'

export const GET: RequestHandler = ({ locals }) => Response.json(listFor(locals.user))

export const POST: RequestHandler = async ({ request, locals }) => {
  const item = await save(locals.user, await request.json())
  return Response.json(item, { status: 201 })
}
```
:::

An island calls it with `fetch('/api/items')`, and the visitor's cookies go along, so `handle()` has resolved the session. A token for a third-party API stays in the endpoint and never reaches the browser.

To have the params, query and body checked and typed by a schema first, wrap the handler in [`defineHandler()`](#definehandler). From file to deploy, with an island calling one: [API routes](/guide/api-routes).

### Caveats

- **Endpoints are server routes:** they need a server deploy (an adapter, or `dist/server/index.mjs` in your own server), unless they are [prerendered](#prerender).
- **Writes from other sites are refused:** a request with any method but `GET`, `HEAD` and `OPTIONS` (`POST`, `PUT`, `PATCH`, `DELETE`, and any other a `fallback` takes) whose `Origin` is neither the request's own nor your `site.url` gets a 403, as does one the browser marks cross-site (`Sec-Fetch-Site`). This blocks cross-site request forgery. Without an `Origin`, the `Referer`'s origin is checked instead. A request with neither, from a server or a script, is allowed when it carries no `Cookie`: then it isn't a browser acting for a visitor. With a `Cookie` and neither header, it's refused. In `vite dev`, each refusal is logged with its method, path, file and why, and the dev trace names `csrf` as what answered {since=0.45.0}. An `Origin` of `null` (an opaque origin, such as a sandboxed frame) is refused, unless the browser marks the request `Sec-Fetch-Site: same-origin`, as it does for a page of this site sent with `Referrer-Policy: no-referrer` {since=0.43.1}. Behind a proxy that ends HTTPS, set the [site's address](/guide/deploy#node), or the request's own origin is `http://…` and every browser's write is refused. In tests, send `Origin` with a request that carries a `Cookie`, as a browser does (see [Testing](/guide/testing#test-pages-and-endpoints)). Other origins of yours that write here (an app on another subdomain) go in the plugin's [`csrf.trustedOrigins`](/reference/vite-plugin#csrf). An endpoint that takes writes from anywhere, such as a webhook (which checks its own signature), exports `csrf = false`:

```ts
// src/pages/api/webhooks/payments.ts
export const csrf = false
export const POST: RequestHandler = async ({ request }) => { /* verify the signature first */ }
```
- **Methods:** `HEAD` uses `GET`'s handler without the body. Any other method a file doesn't export gets 405, with an `Allow` header listing those it does, unless it exports `fallback` (below). `OPTIONS` without a handler of its own gets 204 with the same `Allow` {since=0.43.1}. CORS isn't built in: answer a preflight with an `OPTIONS` export, or in a hook.
- **A WebSocket upgrade is sent as it is** {since=0.46.0}: a `101` answer (`Deno.upgradeWebSocket()`), or one carrying its socket (Cloudflare's `WebSocketPair`), is never copied on its way out, so it keeps its socket. Cookies set while answering, and the site's [headers](/reference/vite-plugin#headers) on Cloudflare, are written on its own headers; when those can't change, the cookies are reported to [`handleError()`](#handleerror) instead. An upgrade is checked as a write is: a browser opens a WebSocket from any page, with the visitor's cookies and no CORS check, so one from another site gets a 403 (`csrf.trustedOrigins` and `export const csrf = false` apply as for writes).

### prerender {since=0.41.0}

```ts
// src/pages/llms.txt.ts
export const prerender = true
export const GET = () => new Response(`# My site\n\n- [Guide](/guide): how it works\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
```

With `export const prerender = true`, `vite build` calls the endpoint's `GET` once and writes its body into `dist/client` at the route's own path: `src/pages/llms.txt.ts` becomes `llms.txt`, and `src/pages/api/registry.json.ts` becomes `api/registry.json`. A static host serves that file, so the endpoint is no longer a server route. Use it for text made from the site's content: `llms.txt`, a feed, registry JSON.

- **Name the file with its extension** (`feed.xml.ts`): a static host picks the content type by the file's name, not by the `Content-Type` the endpoint set.
- **Only routes without params**, and only `GET`: a prerendered endpoint with a `[param]` or without a `GET` fails the build, naming its file. So does one under a `+guard.ts`, since its file is public and the guard would never run. It answers `200`, or the build fails, as for a page.
- **In `vite dev`** it runs per request, as any endpoint does.

### fallback {since=0.41.0}

```ts
// src/pages/api/items.ts
import type { RequestHandler } from 'clarusjs/server'

export const GET: RequestHandler = () => Response.json(list())
export const fallback: RequestHandler = ({ request }) => Response.json({ title: `${request.method} isn't supported yet` }, { status: 501 })
```

`fallback` answers every method the file doesn't export, instead of 405: an answer of your own, a proxy, or an endpoint that takes any method. `HEAD` still goes to `GET` first when there is one. A request through it with any method but `GET`, `HEAD` and `OPTIONS` is a write, and is checked for another site. `api()` types each method the file doesn't export as `fallback`'s handler. OpenAPI lists only the methods the file exports, with a note on the path.

- **Private by default with credentials:** when the request carries a `Cookie` or `Authorization` header and the Response sets no `Cache-Control`, it gets `Cache-Control: private, no-store`, so a shared cache never serves it to someone else. Set `Cache-Control` yourself to cache it. An answer that sets a cookie is never cached for others {since=0.43.1}, since a shared cache would hand the cookie to other visitors: its `Cache-Control` becomes `private` (`public` and `s-maxage` dropped, the rest kept) unless it says `private` or `no-store`, and a CDN's own cache header (`CDN-Cache-Control`, `Surrogate-Control`, `Cloudflare-CDN-Cache-Control` and the like) is removed.
- **`request.signal` aborts when the visitor goes away** before the answer is sent (on `clarusjs serve`, the dev server and `vite preview`; on Cloudflare with the `enable_request_signal` flag, see [Deploying](/guide/deploy#cloudflare)). Pass it to slow work you start, `fetch(url, { signal: request.signal })` or a model SDK's call, so it stops too. A page stops on its own between its steps: once the visitor has gone, its guards, `load()`, component loaders and render that haven't started yet never do. Try it: [a slow report](/demos/slow-report?run=mine) has a guard that waits a second; leave before it answers and [its record](/api/demo-report-run?run=mine) shows the guard but no `load()`. Do costly work in a `POST`, which the cross-site check covers, not a `GET` any page can trigger.
- **A page wins a shared path** (through a `[param]` or a catch-all too: `clarusjs check` and `vite build` warn on an endpoint a page answers for {since=0.43.1}), and a `.ts` file that exports no method isn't an endpoint (it's a 404).
- **Body size:** a body over the site's limit ([`api.bodyLimit`](/reference/vite-plugin#apibodylimit), `BODY_LIMIT`, 1 MB by default) gets `413`, with [problem details](https://www.rfc-editor.org/rfc/rfc9457) (`application/problem+json`: `{ type, title, status }`), as `defineHandler()`'s refusals are. An endpoint that takes more sets its own, which may be above the site's: `export const config = { bodyLimit: 50_000_000 }` in its file, or `bodyLimit` in [`defineHandler()`](#definehandler)'s schemas; a whole folder of them, with a [`+config.ts`](#folder-config). A host's own request limit still applies.

## defineHandler() {since=0.29.0}

```ts
function defineHandler(schemas: EndpointSchemas, handler: (context: EndpointContext) => Data | Response | Promise<Data | Response>): RequestHandler
function defineHandler(handler: (context: EndpointContext) => Data | Response | Promise<Data | Response>): RequestHandler
type EndpointSchemas = { params?: StandardSchemaV1; query?: StandardSchemaV1; body?: StandardSchemaV1; response?: StandardSchemaV1; bodyLimit?: number; files?: FileHandlers }
```

An [endpoint](#endpoints) whose params, query and body are checked and parsed by [Standard Schemas](https://standardschema.dev) (Zod, Valibot, ArkType…) before its handler runs. The handler gets them typed, with the rest of an endpoint's context (the request, `url`, cookies and locals), and returns a `Response` or data to send as JSON. Without schemas (`defineHandler(handler)`), nothing is checked: the handler gets the params and query as strings, and its data is typed for [`api()`](/reference/fetch#api) all the same.

```ts
// src/pages/api/users/[id].ts
import { defineHandler } from 'clarusjs/server'
import { z } from 'zod'

export const PATCH = defineHandler({
  params: z.object({ id: z.coerce.number() }),
  query: z.object({ notify: z.stringbool().optional() }),
  body: z.object({ name: z.string().min(1) }),
}, async ({ params, query, body }) => {
  const user = await rename(params.id, body.name) // params.id: number, body.name: string
  if (query.notify) await tell(user)
  return { user }
})
```

### Forms

Each form is typed from what it's given: pass only what the endpoint checks.

| Call | When | The handler's context |
|---|---|---|
| `defineHandler(handler)` | nothing to check: a plain `GET`, a `DELETE` by id | `params`: the route's params as `Record<string, string>`; `query`: its values as strings (an array for a repeated key); no `body` |
| `defineHandler({ params, query, body }, handler)` | some parts checked (each schema optional) | each part with a schema: its schema's output; the others as above |
| `defineHandler({ …, response }, handler)` | the answer's shape fixed too | as above, and the handler must return what `response` describes (or a `Response`) |

```ts
// src/pages/api/tasks/[id].ts: three endpoints in one file, each its own form
import { defineHandler } from 'clarusjs/server'
import { z } from 'zod'

export const GET = defineHandler(({ params }) => findTask(params.id)) // params.id: string
export const PATCH = defineHandler({ body: z.object({ done: z.boolean() }) }, ({ params, body }) => update(params.id, body.done))
export const DELETE = defineHandler(({ params }) => void remove(params.id)) // no data: 204
```

There is no need for an empty schemas object: `defineHandler({}, handler)` is the same as `defineHandler(handler)`.

### Parameters

- **`params`:** the route's params (`[id]` in the file name), as strings.
- **`query`:** the query string's values, as strings; a key that appears more than once gives an array.
- **A field the schema declares an array, sent once,** is a one-item array, in the query string and in form data (JSON is taken as sent) {since=0.45.0}: a list of checkboxes with one box ticked gives `['a']`, as two ticked give `['a', 'b']`. None ticked sends nothing: give the array a `.default([])`. Read from the schema's JSON Schema (`~standard.jsonSchema`); a schema without one, or a union of a string and an array, gets the value as sent.

  ```ts
  defineHandler({ body: z.object({ alerts: z.array(z.string()).default([]) }) }, ({ body }) => save(body.alerts))
  ```
- **`body`:** the request's body, read by its `Content-Type`: JSON (`application/json` or `…+json`), or form data (`application/x-www-form-urlencoded`, `multipart/form-data`), where a repeated key gives an array, a file a `File`, and dotted names nested data (`rows.0.name=x` as `{ rows: [{ name: 'x' }] }`: keys `0` to `n-1` make an array, the whole body's too) {since=0.38.0}. A dotted name stays as sent when it collides with another (`a` and `a.b`, or `a.b` and `a.b.c`: both, sent in either order), has an empty part, a `__proto__`, `constructor` or `prototype` part, or more than 32 parts. A `GET` or `HEAD` has no body: its schema sees `undefined`. A body of another type (`text/plain`, which `fetch()` sends for a string body without a `Content-Type`, or none given) answers 415 problem details listing the types it reads in `accept` {since=0.43.1}; a request with no body at all reaches the schema as `undefined`.
- **`response`:** what the handler returns. Not checked when the endpoint runs: it types the handler's data, so returning something else is a type error.
- **`bodyLimit`:** the most bytes a body may have, which may be above the site's limit (the server lets this route's body through); by default the site's limit (`BODY_LIMIT`, else [`api.bodyLimit`](/reference/vite-plugin#apibodylimit), else 1 MB). It applies to a page's own `POST` in its `.load.ts` too, so a form can post a large file to its page.
- **`files`:** a handler per file field, reading a `multipart/form-data` body's files as they arrive; see [files](#files).

### files {since=0.38.0}

```ts
type FilePart = { field: string; filename: string; type: string; stream: ReadableStream<Uint8Array> }
type FileHandlers = Record<string, (file: FilePart) => unknown>
```

Without `files`, a form's body is read whole, files included, before the schema sees it. With it, each file of a `multipart/form-data` body goes to its field's handler as it arrives, before the rest is read, so a large upload never sits in memory: send `stream` to disk or object storage.

```ts
// src/pages/api/talks.ts
import { defineHandler, fail } from 'clarusjs/server'
import { z } from 'zod'
import { Writable } from 'node:stream'
import { createWriteStream } from 'node:fs'

export const POST = defineHandler({
  body: z.object({ title: z.string(), video: z.object({ path: z.string(), name: z.string() }) }),
  bodyLimit: 2 * 1024 ** 3, // 2 GB
  files: {
    async video({ filename, type, stream }) {
      if (!type.startsWith('video/')) return fail(415, { errors: { video: 'Upload a video' } })
      const path = `/uploads/${crypto.randomUUID()}`
      await stream.pipeTo(Writable.toWeb(createWriteStream(path)))
      return { path, name: filename }
    },
  },
}, async ({ body }) => {
  await talks.add(body) // body.video is what files.video returned
  return Response.redirect(new URL('/talks', 'http://localhost'), 303)
})
```

- **What a handler returns** is its field's value in the body the schema checks (`undefined` leaves it out); several files in one field give an array, as other repeated fields do.
- **A `Response`** (such as [`fail()`](#fail)) answers the request at once; the rest of the body is never read.
- **The text fields** are read as before, and checked with the files' values by `body`.
- **Only a handler fills a file field:** the client can't write its value. A text field at or under a file field's name (`video`, `video.path`) or a file for a field without a handler answers 400, and a body that isn't `multipart/form-data` answers 415.
- **Unread:** a file its handler doesn't read is skipped. A file input left empty never reaches it.
- **Limits:** `bodyLimit` counts every byte as it streams past (413 past it), so raise it for large files. Text fields have their own cap of 1 MB in all, and a body at most 1,000 parts (413 past either). An error a handler throws answers 500, through [`handleError()`](#handleerror).

### Returns

A `RequestHandler`, so methods, `HEAD`, 405 and the cross-site check work as for any endpoint. The handler's data is sent with `Response.json()`; no data (`undefined`) answers 204.

### Caveats

- **A request that fails answers 400** with `application/problem+json`, naming the part that failed first (`params`, then `query`, then `body`) and its issues: `{ "type": "about:blank", "title": "Invalid request", "status": 400, "part": "body", "issues": [{ "message": "…", "path": ["name"] }] }`. A body that isn't valid JSON fails the same way, with the issue `Invalid JSON`.
- **A body over the limit answers 413** (`Payload too large`), by its `Content-Length` or, without one, as it arrives.
- **Query and params schemas must accept strings,** as that's what arrives: `z.coerce.number()` or `z.stringbool()`, not `z.number()`, which is a type error here.
- **The body is read only with a `body` schema.** Without one, the handler reads `request` itself, as in any endpoint.
- **A schema that throws** (rather than returning issues) is an error: the request answers 500, through [`handleError()`](#handleerror).

## Folder config {since=0.30.0}

```ts
type EndpointConfig = { bodyLimit?: number }
```

A `+config.ts` in a folder of endpoints sets options for every endpoint below it, as `+guard.ts` guards them:

```ts
// src/pages/api/uploads/+config.ts
import type { EndpointConfig } from 'clarusjs/server'

export const config: EndpointConfig = { bodyLimit: 50_000_000 } // 50 MB, for everything under /api/uploads
```

The limit an endpoint gets is the first one set, in this order:

1. its own: `bodyLimit` in [`defineHandler()`](#definehandler)'s schemas, else its file's `export const config = { bodyLimit }`;
2. the nearest folder's `+config.ts`, then the folders above it (`uploads.ts` counts as inside `uploads/`, as for guards);
3. its folder's entry in [`api.dirs`](/reference/vite-plugin#apidirs);
4. the site's: [`BODY_LIMIT`](/guide/environment-variables), else [`api.bodyLimit`](/reference/vite-plugin#apibodylimit), else 1 MB.

### Caveats

- **Read when the server starts,** with the rest of the build, so a route's limit is known before its body is read. A value that isn't a whole number of bytes above 0, or an option other than `bodyLimit`, stops the build (and the dev server), naming the file.
- **By URL, across folders:** with several [page folders](/reference/vite-plugin#pages) or [`api.dirs`](/reference/vite-plugin#apidirs), a folder's `+config.ts` (and `+guard.ts`) covers its URL whichever folder serves it: `src/pages/api/+guard.ts` guards `/api/*`, the endpoints in an `api.dirs` folder mounted at `/api` too.

### OpenAPI in development {since=0.29.0}

The dev server serves an [OpenAPI 3.1](https://spec.openapis.org/oas/v3.1.0) document of your endpoints at `/__clarusjs/openapi.json`, made on each request, so an edited schema shows at once: open it in Swagger UI, or import it into an API client. Every endpoint is there with its methods and path params; a `defineHandler()`'s are described by its schemas (params and query as parameters, the body as the request body (as JSON, and as form data too when it's a flat object of strings, numbers and booleans, which a form can send), `response` as the 200 answer, and the 400 and 413 problem details).

- **Schemas become JSON Schema** through [Standard JSON Schema](https://standardschema.dev/json-schema): Zod 4 and ArkType have it built in; for Valibot, wrap a schema with `toStandardJsonSchema()` from `@valibot/to-json-schema`. A schema without it is `{}` in the document, with the reason in `x-clarusjs-note`.
- **Plain endpoints are read, not run:** their methods come from their source. Only `defineHandler()` modules are loaded, to read their schemas, and modules that re-export (`export * from`), whose methods their source doesn't show.
- **It is served where the dev server is:** with `vite --host`, anyone on your network can read it, as they can your pages.
- **A `.ts` file under `src/pages` that exports no method** (a helper module) is no endpoint and no server route.

To publish it with the site, set the plugin's [`api.openapi`](/reference/vite-plugin#apiopenapi) option: the build writes it to `dist/client`.

This site's [optimistic feed](/guide/fetching-recipes#a-feed-posts-and-likes-optimistic) posts to a `defineHandler()` with a hand-written schema (`src/pages/api/demo-posts.ts`): a body of the wrong shape gets the 400 above.

## eventStream() {since=0.29.0}

```ts
function eventStream(source: (stream: { send(event: ServerEvent): void; signal: AbortSignal }) => void | Promise<void>, options?: { keepAlive?: number; headers?: HeadersInit }): Response
type ServerEvent = { data: unknown; event?: string; id?: string; retry?: number }
```

A `Response` of [server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events), for an endpoint to return. The browser reads it with `new EventSource(url)`.

::: code-group handler
```ts [defineHandler()]
// src/pages/api/clock.ts
import { defineHandler, eventStream } from 'clarusjs/server'

export const GET = defineHandler(() =>
  eventStream(async ({ send, signal }) => {
    while (!signal.aborted) {
      send({ event: 'tick', data: { now: Date.now() } })
      await new Promise((next) => setTimeout(next, 1000))
    }
  }))
```
```ts [RequestHandler]
// src/pages/api/clock.ts
import { eventStream, type RequestHandler } from 'clarusjs/server'

export const GET: RequestHandler = () =>
  eventStream(async ({ send, signal }) => {
    while (!signal.aborted) {
      send({ event: 'tick', data: { now: Date.now() } })
      await new Promise((next) => setTimeout(next, 1000))
    }
  })
```
:::

### Parameters

- **`source`:** sends events with `send()` until it returns (the stream ends) or throws (the stream fails, and it's reported as an endpoint's failed response is, to [`handleError()`](#handleerror)).
- **`send(event)`:** `data` goes as is when it's a string, otherwise as JSON; each of its lines is a `data:` line. `event`, `id` and `retry` are optional; a line break in `event` or `id` is removed. `data: undefined` is an empty `data:` line, and a `retry` that isn't a finite number is left out {since=0.43.1}.
- **`signal`:** aborts when the reader goes away (the tab closes, `EventSource.close()`). Stop there, and pass it to work you start. `send()` does nothing after it.
- **`options.keepAlive`:** a comment line every so many milliseconds while nothing is sent, 15 s by default, so a proxy doesn't close a quiet connection. The stream also opens with one {since=0.32.0}, so the response's headers reach the client at once, before the first event.
- **`options.headers`:** more headers for the answer.

### Caveats

- **Nothing holds events back:** the answer is `Cache-Control: no-cache, no-transform` (a CDN or proxy neither caches nor compresses it) and `X-Accel-Buffering: no` (nginx sends each event as it comes).
- **Serverless hosts limit how long a function runs.** A stream that should last longer than that ends there; `EventSource` reconnects on its own, with `Last-Event-ID` set to the last `id` you sent.

## waitUntil() {since=0.46.0}

```ts
function waitUntil(promise: Promise<unknown>): void
```

Keeps `promise` going after the answer is sent, instead of holding the answer for it. See [Background work](/guide/background-work).

```ts
// src/pages/api/signup.ts
import { defineHandler, redirect, waitUntil } from 'clarusjs/server'

export const POST = defineHandler(async ({ request }) => {
  const user = await createUser(await request.formData())
  waitUntil(sendWelcome(user))
  return redirect('/welcome')
})
```

### Caveats

- **Stable** {since=0.48.0}, under semver as the rest of `clarusjs/server`.
- **Each host keeps it its own way:** Cloudflare's `ctx.waitUntil()`, Netlify's `context.waitUntil()`, Vercel's request context. On Node the process keeps it, and `clarusjs serve` waits for it on `SIGTERM` before it exits.
- **A failure goes to [`handleError()`](#handleerror)** and the log; the answer has gone out.
- **Best effort:** a crash, a deploy or the host's time limit can cut it off. Work that must happen belongs in a queue.
- **Not a Promise:** a `TypeError`.

## fail() {since=0.38.0}

```ts
fail(status: number, posted: { values?: unknown; errors?: Record<string, string> }): Response
type Posted<Values = unknown> = { values: Values; errors: Record<string, string> }
```

A form post that didn't go through. A server page takes a form's `POST` when its `.load.ts` exports one (`export const POST = defineHandler(…)`, or any `RequestHandler`); when that returns `fail()`, the page renders again at `status` (an error status, 400 to 599: another throws a `RangeError` {since=0.43.1}), and its `load()` gets `posted`: the `values` and the `errors` by dotted path. A [`defineHandler()`](#definehandler) body that fails its schema does the same at 400 when it came from a form (urlencoded or multipart), with the body as sent as `values` and the schema's first message per path as `errors`. Anything else `POST` returns is the answer, such as `redirect('/done', 303)`. From an endpoint, `fail()` is a `400`-style `application/problem+json` answer with `errors` (not `values`), for a `fetch()`.

```ts
// src/pages/signup.load.ts (a server route)
import { defineHandler, fail, redirect, type LoadContext, type Posted } from 'clarusjs/server'

export const POST = defineHandler({ body: signupSchema }, async ({ body }) => {
  if (await users.has(body.email)) return fail(409, { values: body, errors: { email: 'That email already has an account.' } })
  return redirect('/welcome', 303)
})
export const load = ({ posted }: LoadContext) => ({ posted: posted as Posted<Partial<Signup>> | undefined })
```

### Caveats

- **Only server routes take a POST.** A static or client route answers 405: it's built once, as files a host serves. Pages without a `POST` export answer 405 with `Allow: GET, HEAD`.
- **The page's guards run before `POST`,** and a post from another site is refused (403) as an endpoint's write is; `export const csrf = false` in the `.load.ts` turns that off.
- **`values` is what the visitor sent,** secrets included: don't put a password back in its field. It's `unknown` until you say what you expect, `Posted<Partial<Signup>>` {since=0.39.0}, so a page typing its `posted` input passes `clarusjs check`.
- See [Errors on the page](/guide/forms-without-js#errors-on-the-page).

## redirect()

```ts
redirect(to: string, status?: 301 | 302 | 303 | 307 | 308): Response
```

A redirect for a server page's `load()` to return.

### Parameters

- **`to`**: where to send the visitor: a path or a full URL, sent as written. Under a [base](/guide/deploy-under-a-path) (`base: '/docs/'`) a path from the site root needs the base too: `redirect('/docs/login')`, or `redirect(import.meta.env.BASE_URL + 'login')`.
- **`status`** (default `302`):
  - **`301`** or **`308`**: the page moved for good;
  - **`303`**: after a form is posted, so the next request is a GET;
  - **`307`**: a temporary move that keeps the method.

### Returns

A `Response` with that status and a `location` header. `load()` can return any `Response`: the handler sends it as it is.

### Caveats

- **Only server routes** run `load()` on each request. A static page's `load()` runs at build time, where a redirect would end the build.
- **Fragment navigation and the client router follow it:** the target page loads normally, and the address bar shows where it landed.

### Usage

```ts
// src/pages/account.load.ts (a server route)
import { redirect } from 'clarusjs/server'

export async function load({ request }) {
  const user = await userFrom(request)
  if (!user) return redirect('/login')
  return { user }
}
```

## error() {since=0.28.0}

```ts
error(status: number): Response
```

An answer at an error status, for a [guard](/guide/auth#guarding-a-folder), [`handle()`](#handle) or a server page's `load()` to return: `return error(403)`.

### Parameters

- **`status`**: a whole number from `400` to `599`. Anything else throws.

### Returns

A plain-text `Response` at that status, such as `Forbidden` for 403. When a page was asked for, the handler answers instead with the site's page for that status, `src/pages/<status>.tscl` (`403.tscl`, `410.tscl`…), at that status.

### Caveats

- **The status page is rendered for this visitor,** as the 404 and 500 pages are: with the request's cookies and the `locals` that `handle()` and the guards set, inside the site's layouts, without running folder guards, and never cached (`private, no-store`). It can say who is signed in.
- **Without `src/pages/<status>.tscl`, the plain text is the answer.** So are data requests, fragments and [endpoints](#endpoints): a navigator then loads the page normally, and an endpoint's caller gets the status.
- **Only server routes** answer per request. A static page's `load()` runs at build time, where `error()` ends the build, naming the load file.
- **To serve the page's own HTML at a status,** call [`status()`](#status) in its `load()` instead.

### Usage

```ts
// src/pages/admin/+guard.ts ('/admin/*': 'server' in vite.config.ts)
import { error, redirect, type Guard } from 'clarusjs/server'

export const guard: Guard = ({ locals, url }) => {
  if (!locals.user) return redirect('/sign-in?next=' + encodeURIComponent(url.pathname))
  if (locals.user.role !== 'admin') return error(403)
}
```

## Guard {since=0.28.0}

```ts
type Guard = (context: GuardContext) => Response | void | Promise<Response | void>
type GuardContext = Omit<LoadContext, 'status' | 'cache'>
```

The type of a folder's `+guard.ts` `guard` export: `export const guard: Guard = …` checks what it returns. See [Guarding a folder](/guide/auth#guarding-a-folder).

## Around {since=0.45.0}

```ts
type Around = (context: AroundContext, next: () => Promise<Response>) => Response | Promise<Response>
type AroundContext = GuardContext
```

The type of a folder's `+around.ts` `around` export: it runs around every page (`GET` and `POST`), client route data and endpoint under the folder, once its guards allowed the request, outer folders first. `next()` gives the route's answer (called twice, the same one); return it, changed or not, or a `Response` of your own without calling it. In the [trace](#handletrace), its step is `around`. See [Around a folder's routes](/guide/auth#around-a-folders-routes).

## render()

```ts
render(name: string, props?: object): Promise<string>
```

Its `props` are typed per view, by `ViewArgs<N>` {since=0.48.0}: optional when the view requires none.

From `clarusjs/views`. Renders a view (any `.tscl` under `src/`) to an HTML string, in server code: a `load()`, an endpoint, or a script importing the built server.

### Parameters

- **`name`**: the view's path under `src/`, without the extension: `'components/pill'`.
- **`props`**: its inputs.

### Returns

A promise of the HTML.

### Caveats

- **Server code only,** after the server entry has loaded: that's where the views are registered.
- **Each built server its own:** two built servers loaded in one process each render their own views in their requests; outside a request, `render()` can't tell whose and says so {since=0.48.0}.
- **Typed once `clarusjs check` has run:** it writes `.clarusjs/views.d.ts`, and an unknown name or a wrong prop becomes a type error. The props are the view's inputs and what its root takes besides (`id`, `class`, `role`, `data-*`, `aria-*`); a view that requires none can be rendered with none, `render('emails/doc')` {since=0.48.0}. Add that file to your `tsconfig.json`'s `include` to get the same types in your editor.
- **The built server, `dist/server/index.mjs`, exports `render` too.**

### Usage

```ts
import { render } from 'clarusjs/views'

const html = await render('components/pill', { text: 'new' })
```

## renderDocument() {since=0.45.0}

```ts
function renderDocument<N extends ViewName>(name: N, props?: ViewProps<N>, options?: DocumentOptions): Promise<string>
type DocumentOptions = { transform?(html: string): string | Promise<string> }
```

From `clarusjs/views`. Renders a view, as [`render()`](#render) does, as a whole HTML document: for an email, or a file to save. Typed by the same registry.

- **A doctype and a document.** A view that is a document already (`<html>…`) keeps its own; one that isn't is wrapped in `<html><head><meta charset="utf-8"></head><body>…</body></html>`.
- **Its `<cl-head>` tags** move into the head, as a page's do.
- **One `<style>` in the head:** its imported stylesheets, then the view's and its components' `<style>`s, in the order a page links them, as Vite builds them. A template engine's view has none.
- **`transform`** gets the whole document last, and what it returns is what `renderDocument()` gives: a CSS inliner, such as juice.

```ts
import { renderDocument } from 'clarusjs/views'
const html = await renderDocument('emails/receipt', { name, total })
```

Guide: [Emails](/guide/emails).

### Caveats

- **A view that renders an island is refused** (an error naming it): a document such as an email runs no JavaScript.
- **`<style scoped>` is `@scope` CSS,** which most email clients ignore and juice doesn't inline: in an email, use a plain `<style>` and class names of your own.
- **Server code only,** like `render()`.

## renderText() {since=0.45.0}

```ts
function renderText<N extends ViewName>(name: N, props?: ViewProps<N>): Promise<string> // props required when the view requires some
```

From `clarusjs/views`. Renders a view, as [`render()`](#render) does, as plain text: the text part of an email beside [`renderDocument()`](#renderdocument)'s HTML.

- **Blocks** (`<p>`, `<div>`, headings, tables…) are paragraphs, separated by a blank line; a `<br>` breaks the line.
- **`<h1>` and `<h2>`** are underlined with `=` and `-`.
- **List items** start with `- `, or `1. `, `2. ` in an `<ol>`; a nested list is indented two spaces a level {since=0.48.0}. A `<summary>` and each `<option>` are a line.
- **A table row** is a line, its cells separated by a tab.
- **A link** shows its address in brackets after its text, unless the text is the address (or a `#` link). A relative one is made absolute against [`site.url`](/reference/vite-plugin#site), when it's set {since=0.48.0}.
- **An image** gives its `alt`, and nothing without one.
- **Text** has its entities decoded (Latin-1's named ones and common symbols among them) and its whitespace collapsed, except in a `<pre>`, which is kept as written.
- **Left out:** the head, `<style>`, `<script>`, `<template>`, comments and `<cl-head>`.

```ts
import { renderText } from 'clarusjs/views'
const text = await renderText('emails/receipt', { name, total })
```

Guide: [Emails](/guide/emails#a-plain-text-version).

### Caveats

- **Lines aren't wrapped,** and a nested list isn't indented.
- **A view that renders an island** renders as text anyway, without its script: an email shows no island.

## Template engines {since=0.45.0}

```ts
type EngineRender = (template: string, data: Record<string, unknown>, context: EngineContext) => string | Promise<string>
type EngineContext = { file: string; load(path: string, from?: string): string | undefined }
```

From `clarusjs/views`. An engine module's default export: it renders a template in another language (EJS, Handlebars) for [`render()`](#render). The [`engines`](/reference/vite-plugin#template-engines) option names the module and its extension. Recipes: [Template engines](/guide/template-engines).

- **`template`**: the template's text. **`data`**: what `render(name, data)` was given.
- **`context.file`**: the template's path from the app root (`/src/emails/welcome.ejs`).
- **`context.load(path, from?)`**: another of the engine's templates (an include, a partial), by a path from the root, or relative to `from` (another template's file) or this one, with or without the extension; `undefined` when there's none. It reads only the engine's templates, which come with the build.

### Caveats

- **Escaping is the engine's:** what it returns is inserted as it is.
- **Server code only,** in the built server: never render a template or a name taken from request data.

## h()

```ts
h(name: string, props?: object, children?: Children | Record<string, Children>): Promise<Html>
```

From `clarusjs/views`, in server code. Builds HTML from elements and views: for components picked at runtime, wrappers, generated layouts and tests. Put the result in a page through `load()`. A template's `{{ }}` inserts it as HTML.

### Parameters

- **`name`**: an element's tag (`'p'`, `'section'`), or a view's name, which has a `/` (`'components/card'`).
- **`props`**: a view's inputs, or an element's attributes. They're escaped and URL-checked, as in templates.
- **`children`**: what goes inside. Text is escaped; `h()` results nest; numbers are text; `null`, `undefined` and booleans are nothing; lists are flattened. For a view, an object fills its slots by name (`{ default: …, title: … }`).

### Returns

A promise of `Html`: HTML that `h()` built from escaped parts.

### Caveats

- **Only `h()` makes `Html`.** A template inserts it as HTML and escapes every other value as before. Data can't pass for it: JSON has no way to carry its mark.
- **For server-rendered pages and components.** An island's props and a client route's data are sent to the browser as data; `h()` output there is an error naming it.
- **Take view and tag names from your own list,** never from request data or a database: a name picks what renders.
- **In an attribute** (`title="{{ x }}"`), `Html` is text like anything else.
- **Refused from code:** `on*` attributes, `srcdoc`, tags that load or run things (`script`, `style`, `iframe`, `object`, `embed`, `base`, `link`, `meta`, `template`) and clarusjs's own `cl-*` tags. Write those in a `.tscl` view, where the compiler checks them. Children of a void element (`img`), and named slots on an element, are errors too.
- **Server only:** island scripts keep their templates.

### Usage

**Components picked at runtime:**

```ts
// src/pages/dashboard.load.ts
import { h } from 'clarusjs/views'

export async function load() {
  const widgets = await getWidgets() // [{ view: 'components/chart', props: { … } }, …]
  return { grid: await h('div', { class: 'grid' }, widgets.map((w) => h(w.view, w.props))) }
}
```

```tscl
{{-- src/pages/dashboard.tscl --}}
<script lang="ts">
  const { grid } = defProps<{ grid: any }>()
</script>
<main>{{ grid }}</main>
```

**A view with named slots:**

```ts
await h('components/card', { title: 'Hi' }, { default: [h('p', {}, ['Body'])], footer: 'Read more' })
```

## readManifest()

```ts
readManifest(): Manifest | null
```

From `clarusjs/manifest`. The built site's route manifest: for each route, its mode, its islands, and the JavaScript and CSS it ships.

### Returns

The manifest during `vite build`. `null` in development, and on the first prerender pass.

### Caveats

- **Node only, while prerendering.** A page that calls it during `vite build` is rendered again once the manifest is written, so it can show what the built site ships.
- **The same data is in `dist/clarusjs-manifest.json`** after the build.

### Usage

```ts
// src/pages/size.load.ts
import { readManifest } from 'clarusjs/manifest'

export function load() {
  const home = readManifest()?.routes['/']
  return { js: home?.js.gzip ?? 0 }
}
```

## The built handler

`vite build` writes `dist/server/index.mjs`. Its default export is the handler: `fetch(request)` returns a `Response`, for any server built on the Fetch API (Node with an adapter, Deno, Bun, a Netlify or Cloudflare function).

```ts
import handler from './dist/server/index.mjs'

export default { fetch: (request: Request) => handler.fetch(request) }
```

Pages answer `GET` and `HEAD`, and `POST` a server page whose `.load.ts` exports it (see [fail()](#fail)). Any other method gets 405 with an `Allow` header listing those (`GET, HEAD`, or `GET, HEAD, POST`), and `OPTIONS` gets 204 with the same header {since=0.43.1}. A path no page or endpoint has is a 404 whatever the method.

With `netlify()` from `@clarusjs/deploy` in `plugins`, the build writes that function for you (see [Deploy](/guide/deploy#netlify)).

## Types

Types these entry points export for your own code to use, beside the ones above. Your editor shows each one's full shape.

| Type | From | What it is |
|---|---|---|
| `Endpoint` | `clarusjs/server` | A handler made by `defineHandler()`: a `RequestHandler` whose type also carries its schemas and what it returns, for the client's typed `api()`. |
| `EventStream` | `clarusjs/server` | What an event stream's source gets: `send()` writes one event; `signal` aborts when the reader goes away. |
| `InferInput` | `clarusjs/server` | What a schema accepts. |
| `InferOutput` | `clarusjs/server` | What a schema gives back once valid. |
| `ViewName` | `clarusjs/server` | Without the generated registry any name is accepted; with it, only real views. |
| `ViewProps` | `clarusjs/server` | A view's props: its inputs, from the generated registry. |
| `Views` | `clarusjs/server` | View name → inputs. Filled in by the generated .clarusjs/views.d.ts (declaration merging). |
| `IslandInfo` | `clarusjs/manifest` | An island on a page, in the manifest: its component, chunk, attach mode, how many, and its gzip size. |
| `RouteInfo` | `clarusjs/manifest` | A route in the manifest: its mode, islands, JavaScript and CSS. |
| `Cookies` | `clarusjs/server` | A request's cookies, as `load()`, guards and endpoints get them: `get()` and `getAll()` read them; `set()` and `delete()` add `Set-Cookie` headers to the response. |
| `EndpointContext` | `clarusjs/server` | What a `defineHandler()` handler gets: the request's context with `params`, `query` and `body` parsed by their schemas (without one: the route's params as strings, the query's values as strings or arrays of them, no body). Its second parameter types the params without a schema, as a route's [`./$types`](/guide/api-routes#typed-params-types) `Context` does {since=0.38.0}. |
| `RouteParams` {since=0.38.0} | `clarusjs/server` | A route's params: `Record<string, string \| undefined>` (an optional catch-all may be missing). |
| `StandardSchemaV1` | `clarusjs/server` | A [Standard Schema](https://standardschema.dev) (Zod, Valibot, ArkType…) with its input and output types, and Standard JSON Schema's converters where the library has them (for OpenAPI). Declared by clarusjs, so there's no dependency. |
| `Children` | `clarusjs/views` | What `h()` takes as children: text (escaped), `h()` results, numbers, nothing (`null`, `false`), and lists of these. |
| `Manifest` | `clarusjs/manifest` | The built site's route manifest (`dist/clarusjs-manifest.json`). |
