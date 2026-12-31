---
title: "Auth and cookies"
group: "Server & APIs"
order: 2
description: "Where cookies, user data and tokens live in a clarusjs app, how to sign in with handle() and an endpoint, and how islands talk to the server."
---

# Auth and cookies

<p class="td-lead">A signed-in visitor is a cookie the server reads on each request. clarusjs gives every server route and endpoint the request's <code>cookies</code>, and an optional <code>handle()</code> that turns the cookie into <code>locals.user</code> once, before anything loads.</p>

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

   ::: code-group handler
   ```ts [defineHandler()]
   // src/pages/api/session.ts
   import { defineHandler } from 'clarusjs/server'

   export const POST = defineHandler(async ({ request, cookies }) => {
     const { email, password } = await request.json()
     const user = await users.verify(email, password)
     if (!user) return Response.json({ error: 'Wrong email or password' }, { status: 401 })
     cookies.set('session', await sessions.create(user), { maxAge: 60 * 60 * 24 * 7 })
     return { name: user.name }
   })

   export const DELETE = defineHandler(async ({ cookies }) => {
     await sessions.end(cookies.get('session'))
     cookies.delete('session')
     return { ok: true }
   })

   // Who is signed in, for the page's islands (see the session store below).
   export const GET = defineHandler(({ locals }) =>
     Response.json({ user: locals.user ? { name: locals.user.name } : null }, { headers: { 'cache-control': 'private, no-store' } }))
   ```
   ```ts [RequestHandler]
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

   // Who is signed in, for the page's islands (see the session store below).
   export const GET: RequestHandler = ({ locals }) =>
     Response.json({ user: locals.user ? { name: locals.user.name } : null }, { headers: { 'cache-control': 'private, no-store' } })
   ```
   :::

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

The sign-in page sends the visitor back to `next` once they're in: check that it's a path on your site first, as [Security](/guide/security#links-and-redirects-to-other-sites) shows, or a link to your sign-in could end on another site.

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
- **`url` is the address as requested, trailing slash included.** `/admin/` reaches the `/admin` page, but its `url.pathname` is `/admin/`, so `next` carries the slash and a comparison misses it: an exemption written `url.pathname === '/admin/sign-in'` redirects `/admin/sign-in/` back to itself, in a loop. Compare the path without it: `url.pathname.replace(/\/+$/, '') || '/'`.
- **Guards fail closed.** A `+guard.ts` (or `.js`) that exports no `guard` function, or a `guard()` that returns anything but a `Response` or nothing (`false`, say), is an error, so the page answers 500 rather than showing.
- **Files in `public/` are served before any route,** so a guard never sees them: one under a guarded folder fails the build (and the dev server). Serve private files from an endpoint under the guard.
- **Only `+guard.ts` protects.** A check in a layout's or page's `load()` doesn't run for a page with `@layout none` or an endpoint, and an unguarded client route's data is a public file.
- **`+` files are never routes**, so `+guard.ts` (or `+around.ts`) is never an endpoint itself.

This site's [/members](/members) page is guarded this way: sign in with the demo below, then open it. Signed out, it sends you back here.

### Around a folder's routes {since=0.45.0}

A guard allows or refuses. Work that every route of a folder does besides, and that needs the answer, goes in a `+around.ts`: a header on every personal response, an allowance that answers with a redirect, a counter. `around(context, next)` runs once the guards allowed the request; `next()` gives what the route answers:

```ts
// src/pages/account/+around.ts ('/account/*': 'server' in vite.config.ts)
import type { AroundContext } from 'clarusjs/server'

export async function around(context: AroundContext, next: () => Promise<Response>) {
  const response = await next()
  response.headers.set('cache-control', 'private, no-store')
  return response
}
```

Return a `Response` without calling `next()` to answer instead, with the route never running:

```ts
// src/pages/account/codes/+around.ts
import { redirect, type AroundContext } from 'clarusjs/server'

export function around({ locals }: AroundContext, next: () => Promise<Response>) {
  if (tooManyCodeRequests(locals.user.id)) return redirect('/account/password?too-many=1', 303)
  return next()
}
```

- **After the guards, outer folders first:** `account/+around.ts` wraps `account/codes/+around.ts`, which wraps the route. A request a guard refused never reaches them, nor does a write from another site ([refused first](/reference/server#endpoints)), so it never counts or spends for one.
- **An answer that isn't the route's own** (a hook's, whether it called `next()` or not) is the visitor's, sent `private, no-store` unless it sets its own `Cache-Control`.
- **Every route under the folder:** its pages (`GET`, and a [form's `POST`](/guide/forms)), a client route's `__data.json`, and its endpoints.
- **It gets what a guard gets**, after the guards set `locals`.
- **Per request, as guards are:** one over a static route fails the build. Over a client route it wraps the data, not the public shell.
- **It returns a `Response`,** the one `next()` gave or its own. Anything else, or a `+around.ts` that exports no `around`, is an error: the build names the file.

## Islands and endpoints

An island can't read an HttpOnly cookie, and shouldn't hold a token. It calls an endpoint with `fetch()`, the browser sends the cookie along, and the endpoint answers with what the island may see. Try it: sign in, reload the page, and you're still signed in. The cookie is the session.

<sign-in-demo />

The demo's endpoint is the one above, and `handle()` turns the cookie into `locals.user`, so the endpoint just reads `locals.user`. (In the demo, the "session" is your name itself, which is not something to copy: a real session cookie holds a random id.) The cookie is [signed](/reference/server#signed), `cookies.set('demo-user', name, { signed: true })` and `cookies.get('demo-user', { signed: true })`, so a visitor who edits it to another name is signed out rather than signed in as that name.

Endpoints refuse writes from other sites: a `POST` whose `Origin` isn't your site gets a 403. This blocks cross-site request forgery, where another page makes the visitor's browser send its cookie for you. See [endpoints](/reference/server#endpoints).

## Client routes and open pages

A static page or a [client route](/guide/client-routes) is a file everyone gets, so nothing in the browser can keep a secret there: a check in the browser only decides what to show. Protect the data instead. An endpoint answers from `locals.user` (a `401` when there is none), and a client route under a [guard](#guarding-a-folder) gets its data per request, after the guard: [this one](/demos/client-members) renders in your browser, from data only a signed-in visitor gets. The page then asks the server who is signed in.

### A session store

One [store](/guide/stores) says who is signed in, for every island on the page: `undefined` until the server has said, `null` when signed out. The demo above runs on this one:

```ts
// src/stores/session.ts
import { browser, state } from 'clarusjs/runtime'

export type User = { name: string }
export const session = state<User | null | undefined>(undefined)

const channel = browser && 'BroadcastChannel' in globalThis ? new BroadcastChannel('session') : undefined
// Bumped by every change: a check that answers after a newer change (another tab signed out meanwhile) is dropped.
let revision = 0

/** Sets who is signed in here and in the visitor's other tabs (after signing in or out). */
export function setSession(user: User | null) {
  revision++
  session.set(user)
  channel?.postMessage(user)
}

/** Asks the server who is signed in. */
export async function refresh() {
  const asked = ++revision
  const response = await fetch('/api/session')
  if (!response.ok) return
  const { user } = await response.json()
  if (asked === revision) session.set(user) // checked once the body is in: a sign-out may arrive meanwhile
}

if (browser) {
  channel?.addEventListener('message', (event) => {
    revision++
    session.set(event.data)
  })
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh())
  refresh()
}
```

- **When the check fails** (offline, a server error), the session is still unknown, not signed out: keep the sign-in form available and offer a retry, as the demo does.
- **Keep it current:** on load, when the tab comes back (the session may have ended meanwhile), after any `401` from an endpoint (call `refresh()`), and from the visitor's other tabs. Sign in here and open this page in another tab: both demos follow.
- **On a server route the page already knows.** Pass `locals.user` from `load()` as a prop and render it, so the first paint is right; the store takes over in the browser.
- **Leave a protected page when the session ends,** from an island on it:

  ```tscl
  <script lang="ts">
    import { browser } from 'clarusjs/runtime'
    import { session } from '../stores/session.ts'
    let user = shared(session)
    effect(() => {
      if (browser && user === null) location.assign('/sign-in?next=' + encodeURIComponent(location.pathname))
    })
  </script>
  ```

- **Sign out with a full load** (`location.assign('/')`), or key what stays across pages by the user: a store, and a [`data-cl-persist`](/guide/fragment-navigation) island, keep their values across navigations, so they would show the old user's data to the next one. With a service worker that caches pages, such as a Workbox setup, delete the caches it keeps pages in first ([Offline](/guide/offline#with-vite-plugin-pwa-or-workbox)), by the names your worker gives them: `await caches.delete('pages')`. Not every cache of `caches.keys()`: another app on the same origin may own some. clarusjs's own worker never keeps a signed-in page.

### Auth SDKs

A provider's SDK (Firebase, Supabase, Clerk, Auth.js) already keeps the session in the browser and tells you when it changes. Make that a signal with [`from()`](/guide/external-stores):

```ts
// src/stores/session.ts, with Firebase
import { from } from 'clarusjs/interop'
import { getAuth, onAuthStateChanged } from 'firebase/auth'

const auth = getAuth(app)
export const session = from<{ name: string } | null | undefined>((set) => onAuthStateChanged(auth, (user) => set(user && { name: user.displayName ?? '' })), { initial: undefined })
```

```ts
// with Supabase
export const session = from<{ name: string } | null | undefined>((set) => supabase.auth.onAuthStateChange((_, s) => set(s && { name: s.user.email ?? '' })).data.subscription, { initial: undefined })
```

The server's user, from `locals`, paints first as a prop; the SDK takes over in the browser. A module's store is one object for every request on the server, so never write a visitor's user into it there.

### Pending UI without a flash

While a page is on its way, show that something is coming only once the wait is long enough to notice, and in CSS alone:

```css
/* Shown after 200 ms (a faster page never flashes it); once shown, it stays 300 ms after the page is in, so it never blinks. */
.pending { opacity: 0; transition: opacity 0s 200ms }
html[data-cl-navigating] .pending { opacity: 1; transition-delay: 200ms }
html:not([data-cl-navigating]) .pending { transition-delay: 300ms }
/* Not in a view transition's snapshot. */
html[data-cl-navigating="swapping"] .pending { visibility: hidden }
/* An island that hasn't attached yet (a lazy one), and a client route's first load (the shell's body is its <noscript>). */
cl-island:not([data-cl-ready]) { cursor: progress }
body:has(> noscript:only-child)::before { content: "Loading…" }
```

### Caveats

- **`beforeNavigate` needs the Navigation API.** Where the browser has none, navigations are normal page loads and hooks don't run: only the server's guards apply. See [cancelling](/guide/navigation#cancelling).
- **`handle()` runs for every page in development, but in production only on server routes and endpoints.** A static page or client route is a file the host serves: anything `handle()` adds to it in dev isn't there once built.
- **A guard at the root covers every page,** so every page under it must be `'server'` or `'client'`; a static page under it fails the build. Put guards in the folders they protect.
