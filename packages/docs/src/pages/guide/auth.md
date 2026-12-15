---
title: "Auth and cookies"
group: "Build & deploy"
order: 6
description: "Where cookies, user data and tokens live in a clarusjs app, how to sign in with handle() and an endpoint, and how islands talk to the server."
---

# Auth and cookies

<p class="lead">A signed-in visitor is a cookie the server reads on each request. clarusjs gives every server route and endpoint the request's <code>cookies</code>, and an optional <code>handle()</code> that turns the cookie into <code>locals.user</code> once, before anything loads.</p>

## Where things live

| What | Static route | Server route | Island |
|---|---|---|---|
| **Runs** | once, at build, for everyone | on every request | in the browser |
| **Cookies** | none (reading them fails the build) | `cookies` in `load()` | sent along with its `fetch()` calls, never readable when HttpOnly |
| **The user** | none | `locals.user`, from `handle()` | what an endpoint answers |
| **Tokens for other APIs** | build-time secrets only | in server code | never: keep them in an endpoint |

Island props and state are written into the page's HTML, so anything you pass to an island is public. Pass the user's name to an island if you like, but never a token.

## Signing in

The pieces, each a few lines:

1. **`src/server.ts`** resolves the session on every request:

   ```ts
   import type { Handle } from 'clarusjs/server'

   declare module 'clarusjs/server' {
     interface Locals { user?: { id: string; name: string; role: string } }
   }

   export const handle: Handle = async ({ cookies, locals }) => {
     const session = cookies.get('session')
     if (session) locals.user = await sessions.find(session)
   }
   ```

2. **An endpoint** signs in: it checks the credentials, then sets an HttpOnly cookie holding a random session id (not the user's data):

   ```ts
   // src/pages/api/session.ts
   import type { RequestHandler } from 'clarusjs/server'

   export const POST: RequestHandler = async ({ request, cookies }) => {
     const { email, password } = await request.json()
     const user = await users.verify(email, password)
     if (!user) return Response.json({ error: 'Wrong email or password' }, { status: 401 })
     cookies.set('session', await sessions.create(user), { maxAge: 60 * 60 * 24 * 7 })
     return Response.json({ name: user.name })
   }

   export const DELETE: RequestHandler = async ({ cookies }) => {
     await sessions.end(cookies.get('session'))
     cookies.delete('session')
     return Response.json({ ok: true })
   }
   ```

3. **A server route** uses `locals.user`, and sends visitors who aren't signed in to the sign-in page:

   ```ts
   // src/pages/account.load.ts ('/account': 'server' in vite.config.ts)
   import { redirect, type LoadContext } from 'clarusjs/server'

   export function load({ locals }: LoadContext) {
     if (!locals.user) return redirect('/sign-in')
     return { name: locals.user.name }
   }
   ```

   To protect a whole folder at once, use a [guard](#guarding-a-folder).

Cookies are secure by default: `HttpOnly` (scripts can't read them), `SameSite=Lax`, `Secure`, and `Path=/`. See [cookies](/reference/server#cookies) in the server reference.

### Changing the answer {since=0.26.0}

`handle()` can also change the answer: `resolve()` runs the page (or endpoint) and gives its `Response`. Set `locals.user` before calling it, since the page's `load()` runs inside it:

```ts
export const handle: Handle = async ({ cookies, locals, resolve }) => {
  const session = cookies.get('session')
  if (session) locals.user = await sessions.find(session)
  const response = await resolve()
  response.headers.append('Vary', 'Cookie')
  return response
}
```

The `Response` `resolve()` gave keeps the page's caching: a [server route](/guide/rendering-modes)'s page is already `private, no-store`. Any other `Response`, even a copy of it, is `private, no-store` unless it sets its own `Cache-Control`. So a page that shows the visitor's data should be a server route, or set a private `Cache-Control` itself. (An endpoint that returns a `fetch()` response gives read-only headers: copy it before changing them.) See [Changing the answer](/reference/server#changing-the-answer) in the server reference.

## Guarding a folder

A `+guard.ts` in a folder of `src/pages` runs before every page and endpoint under it, and before their `load()`. Return a `Response`, such as `redirect()`, to answer instead; return nothing to go on.

```ts
// src/pages/members/+guard.ts ('/members/*': 'server' in vite.config.ts)
import { redirect, type GuardContext } from 'clarusjs/server'

export function guard({ locals, url }: GuardContext) {
  if (!locals.user) return redirect('/sign-in?next=' + encodeURIComponent(url.pathname))
}
```

A signed-in visitor without the right role shouldn't be sent to sign in (sign-in would send them straight back). Answer with [`error(403)`](/reference/server#error) instead: the visitor gets your `src/pages/403.tscl` at status 403, in the site's layout and still signed in, or plain `Forbidden` without one. `Guard` types the function:

```ts
// src/pages/admin/+guard.ts ('/admin/*': 'server' in vite.config.ts)
import { error, redirect, type Guard } from 'clarusjs/server'

export const guard: Guard = ({ locals, url }) => {
  if (!locals.user) return redirect('/sign-in?next=' + encodeURIComponent(url.pathname))
  if (locals.user.role !== 'admin') return error(403)
}
```

- **Outer folders' guards run first:** `src/pages/+guard.ts`, then `members/+guard.ts`, and so on. The first `Response` is the answer.
- **It gets what `load()` gets** (`params`, `locals`, `request`, `cookies`, `url`), but not `status()`. It can set `locals` for the `load()` after it.
- **Guards cover [server routes](/guide/rendering-modes) and the data of [client routes](/guide/client-routes).** A static route is built once and served as a file, so no guard could run for it in production: a guard over one fails the build (and the dev server, so it doesn't pass there and leak later). Mark the guarded folder `'server'` or `'client'`.
- **A guarded client route protects its data, not its markup.** Its shell and page module stay public files; its `__data.json` isn't written by the build but answered per request, after the guards, by a `load()` that gets the request and cookies, and is never cached. The shell's head has the site's tags only (the page's own need its data). A visitor the guard redirects, opening the page or navigating to it, goes where the redirect leads. On a host, the [adapters](/guide/deploy) and `clarusjs serve` send those data requests to the server.
- **Error pages without a `load()` are rendered without folder guards.** When a request ends in the 404 or 500 page, or the page for an `error()` status, that page is rendered without running any `+guard.ts`, so a root guard that redirects signed-out visitors doesn't stop them seeing it. It still gets the `locals` that `handle()` and the guards that already ran set, and it is never cached. An error page with its own `load()` (`500.load.ts`) runs its folders' guards first, since that `load()` may count on them; if a guard answers (a redirect, or `error(403)` for the 403 page itself), the visitor gets the plain-text error instead.
- **`members.tscl` is inside `members/`:** `members/+guard.ts` covers `/members` too, as its URL suggests.
- **Guards fail closed.** A `+guard.ts` (or `.js`) that exports no `guard` function, or a `guard()` that returns anything but a `Response` or nothing (`false`, say), is an error, so the page answers 500 rather than showing.
- **Files in `public/` are served before any route,** so a guard never sees them: one under a guarded folder fails the build (and the dev server). Serve private files from an endpoint under the guard.
- **Only `+guard.ts` protects.** A check in a layout's or page's `load()` doesn't run for a page with `@layout none` or an endpoint, and an unguarded client route's data is a public file.
- **`+` files are never routes**, so `+guard.ts` is never an endpoint itself.

This site's [/members](/members) page is guarded this way: sign in with the demo below, then open it. Signed out, it sends you back here.

## Islands and endpoints

An island can't read an HttpOnly cookie, and shouldn't hold a token. It calls an endpoint with `fetch()`, the browser sends the cookie along, and the endpoint answers with what the island may see. Try it: sign in, reload the page, and you're still signed in. The cookie is the session.

<signInDemo />

The demo's endpoint is the one above, and `handle()` turns the cookie into `locals.user`, so the endpoint just reads `locals.user`. (In the demo, the "session" is your name itself, which is not something to copy: a real session cookie holds a random id.)

Endpoints refuse writes from other sites: a `POST` whose `Origin` isn't your site gets a 403. This blocks cross-site request forgery, where another page makes the visitor's browser send its cookie for you. See [endpoints](/reference/server#endpoints).
