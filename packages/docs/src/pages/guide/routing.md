---
title: "Pages and routes"
group: "Introduction"
order: 5
description: "File-based routes in clarusjs, dynamic routes with [param] segments, catch-all routes, entries() to list their pages and load() for their data."
---

# Pages and routes

<p class="td-lead">Every <code>.tscl</code> file under <code>src/pages</code> is a route. The file's path is the URL.</p>

<div class="table-wrap" tabindex="0">
<table>
    <thead><tr><th>File</th><th>URL</th></tr></thead>
    <tbody>
      <tr><td><code>src/pages/index.tscl</code></td><td><code>/</code></td></tr>
      <tr><td><code>src/pages/about.tscl</code></td><td><code>/about</code></td></tr>
      <tr><td><code>src/pages/blog/index.tscl</code></td><td><code>/blog</code></td></tr>
      <tr><td><code>src/pages/users/[id].tscl</code></td><td><code>/users/ada</code>, <code>/users/42</code>, …</td></tr>
      <tr><td><code>src/pages/docs/[...slug].tscl</code></td><td><code>/docs/a</code>, <code>/docs/a/b/c</code>, …</td></tr>
    </tbody>
  </table>
</div>

Two kinds of file in a pages folder aren't routes. A file starting with `+` is part of its folder: `+layout.tscl`, `+guard.ts`, `+config.ts`. A file starting with `_` is private: a draft page or a helper that you keep next to the pages without serving it (since 0.31.0). To publish `_draft.tscl`, rename it.

A file name may hold any character a URL can: `src/pages/café.tscl` answers `/café`, which a browser sends as `/caf%C3%A9`, and `a b.tscl` answers `/a%20b`, on every host {since=0.43.1}.

## Dynamic routes

A segment in square brackets matches any one segment of the URL. Its value reaches the page as an input with the same name, always a string. The brackets take the whole file or folder name: `[id].task.create.ts` is one literal segment, not a param followed by two more, so write it as folders, `[id]/task/create.ts` (`clarusjs check` and the dev server warn about such a name).

```tscl
{{-- src/pages/users/[id].tscl --}}
<script lang="ts">
  const { id } = defProps<{ id: string }>()
</script>

<h1>User {{ id }}</h1>
```

A file without brackets wins over a dynamic one, so `src/pages/users/new.tscl` handles `/users/new`.

The value is decoded, so `/users/a%20b` gives `a b`. A value holding an escaped slash, backslash or NUL (`%2F`, `%5C`, `%00`) matches no route and answers 404 {since=0.35.0}: decoded, it would read as another path.

## Catch-all routes {since=0.28.0}

A last segment written `[...name]` matches the rest of the URL, one or more segments deep. Its value is the rest of the path, decoded, with its segments joined by `/`: `src/pages/docs/[...slug].tscl` gets `slug: 'guide/install'` at `/docs/guide/install`.

```tscl
{{-- src/pages/docs/[...slug].tscl --}}
<script lang="ts">
  const { slug } = defProps<{ slug: string }>()
</script>

<h1>{{ slug }}</h1>
```

`[[...name]]`, in double brackets, also matches the folder itself, with the value `''`: `src/pages/docs/[[...slug]].tscl` answers `/docs` too.

An endpoint can be a catch-all as well, to hand every path under a folder to a library that does its own routing, such as Auth.js or a sub-router:

::: code-group handler
```ts [defineHandler()]
// src/pages/api/auth/[...auth].ts: /api/auth/signin, /api/auth/callback/github, …
import { defineHandler } from 'clarusjs/server'
import { auth } from '../../../auth.ts'

export const GET = defineHandler(({ request }) => auth.handler(request))
export const POST = defineHandler(({ request }) => auth.handler(request))
```
```ts [RequestHandler]
// src/pages/api/auth/[...auth].ts: /api/auth/signin, /api/auth/callback/github, …
import type { RequestHandler } from 'clarusjs/server'
import { auth } from '../../../auth.ts'

export const GET: RequestHandler = ({ request }) => auth.handler(request)
export const POST: RequestHandler = ({ request }) => auth.handler(request)
```
:::

When more than one route matches, a literal segment wins over `[param]`, which wins over `[...name]`, which wins over `[[...name]]`. So `src/pages/docs/index.tscl` answers `/docs`, `src/pages/docs/[page].tscl` answers `/docs/intro`, and `src/pages/docs/[...slug].tscl` answers anything deeper. Every route without a catch-all is tried first; among catch-alls, the one with more segments before it goes first.

- A catch-all must be the last segment of its route, and a folder has at most one: `[...name]` and `[[...name]]` side by side fail the build, and `clarusjs check` reports both on the page.
- A catch-all route can have any [mode](/guide/rendering-modes), `'client'` too: [this folder browser](/demos/files) is one client route, `src/pages/demos/files/[[...path]].tscl`, rendered in the browser for every folder.
- [`href()`](/reference/navigation#href) fills it in segment by segment: `href('/docs/[...slug]', { slug: 'guide/install' })` is `/docs/guide/install`. It refuses an empty, `.` or `..` segment.
- The value is a path the visitor chose: check it before using it to read a file.

### A section's own not-found page

A catch-all is a page of its folder like any other: its folder's `+layout.tscl` (and that layout's `+layout.load.ts`), the layouts above it, config layouts that match the folder (`include: ['/dashboard/*']`) and the folder's `+guard.ts` all apply. So `src/pages/dashboard/[...rest].tscl` can be the dashboard's own not-found page: an unknown `/dashboard/…` URL stays inside the dashboard's layout instead of falling out to the site's 404 page, while the dashboard's other pages still win.

Its `load()` calls [`status(404)`](/reference/server#status) so it answers 404, not 200:

```ts
// src/pages/dashboard/[...rest].load.ts
import type { LoadContext } from 'clarusjs/server'

export function load({ status }: LoadContext) {
  status(404)
  return {}
}
```

Make the section `'server'` in `routes`: an unknown URL can't be built ahead, and a built file is served with 200.

On a host, the adapters send a server catch-all's paths to the server:

- **Netlify**: `/docs/:slug+` for `[...slug]`, `/docs/:slug*` for `[[...slug]]` (URLPattern).
- **Vercel**: one or more segments after `/docs` in the route's regular expression, or none for `[[...slug]]`.
- **Cloudflare**: `/docs/*`, and `/docs` too for `[[...slug]]`.
- **Node** (`clarusjs serve`): the router itself.

::: tip
This site has a catch-all endpoint: [/api/demo-rest/a/b](/api/demo-rest/a/b) answers `{"path":"a/b"}`, from `src/pages/api/demo-rest/[...path].ts`.
:::

## Route groups {since=0.38.0}

A folder named in parentheses is a route group: it organises pages, their [folder layouts](/guide/layouts) and guards without adding a URL segment. `src/pages/(marketing)/pricing.tscl` is `/pricing`, and `src/pages/(marketing)/+layout.tscl` wraps every page in that folder, not the rest of the site.

```txt
src/pages/
  index.tscl               →  /
  (marketing)/
    +layout.tscl           (wraps /pricing and /about only)
    pricing.tscl           →  /pricing
    about.tscl             →  /about
  (app)/
    +guard.ts              (guards /dashboard only)
    dashboard.tscl         →  /dashboard
```

- **Only the whole name:** `(marketing)` is a group; `(a)b` is an ordinary segment, `/(a)b`.
- **A clash is an error:** `pricing.tscl` next to `(marketing)/pricing.tscl` are both `/pricing`, and the build, the dev server and `clarusjs check` name both files.
- **Patterns don't see groups:** [`routes`](/reference/vite-plugin#routes) and [`layouts`](/reference/vite-plugin#layouts) patterns match the URL, so `/pricing`, not `/(marketing)/pricing`.

Before 0.38 a `(name)` folder was part of the URL (`/(marketing)/pricing`); from 0.35 the dev server, the build and `clarusjs check` warned at each one. To keep such a segment, rename the folder.

## Other page folders {since=0.30.0}

Pages can come from other folders than `src/pages`, each mounted at a path: the [`pages`](/reference/vite-plugin#pages) option lists them. A section kept apart from the rest of the site, say:

```ts
// vite.config.ts
clarusjs({ pages: [{ dir: 'src/pages' }, { dir: 'src/marketing', prefix: '/promo' }] })
```

Now `src/marketing/index.tscl` is `/promo` and `src/marketing/sale.tscl` is `/promo/sale`. Everything that works in `src/pages` works there: dynamic and catch-all routes, `.load.ts` files, `+layout.tscl` and `+guard.ts`, endpoints. To keep endpoints in a folder of their own, list it in [`api.dirs`](/reference/vite-plugin#apidirs) instead.

A folder can be in an installed package {since=0.44.2}: `{ dir: 'node_modules/acme-docs/pages', prefix: '/acme' }` builds the package's pages as your own, linked by pnpm or not. Their package imports are found from the package first, then from your app, so a Markdown page there gets the docs theme you installed. This site renders its [error codes](/errors) that way, from `node_modules/clarusjs/errors`.

A guard goes by URL, not by folder: `src/pages/+guard.ts` still guards the whole site, and `src/pages/promo/+guard.ts` guards `/promo/*`, including the pages from `src/marketing`. Both run, outer first, along with `src/marketing`'s own guards.

A layout goes by folder: `src/pages/+layout.tscl` wraps the pages in `src/pages` only, not those from `src/marketing`, which get `src/marketing/+layout.tscl` if it has one. A site split into folders would lose its header on the moved pages, so `vite build` and `clarusjs check` warn when one page folder has a root `+layout.tscl` and another has none. To wrap every page from every folder, name the layout in the [`layouts`](/reference/vite-plugin#layouts) option instead: `layouts: [{ layout: '/src/layouts/site.tscl' }]`.

This site does it too: [/demos/folder](/demos/folder) is `src/more-pages/index.tscl`, and the Streaming guide's NDJSON demo reads `/api/demo-rows` from `src/endpoints`, a folder of endpoints at `/api`.

## Listing the pages to build

A static build has to know which pages a dynamic route has. Export `entries()` from a `.load.ts` file next to the page; it returns one object per page, and may be async.

```ts
// src/pages/users/[id].load.ts
import { users } from '../../data/users.ts'

export function entries() {
  return users.map((user) => ({ id: user.slug }))
}
```

A dynamic route without `entries()` fails the build and names the file to add. Each value must be a non-empty string without `/`, and not `.` or `..`, so a page can never be written outside its folder. Other characters are fine: `{ id: 'grace hopper' }` becomes `/users/grace%20hopper`. A catch-all's value is a path: `{ slug: 'guide/install' }` is two segments, each checked the same way, and `{ slug: '' }` is the folder of a `[[...slug]]` route.

## Loading data

The same `.load.ts` file can export `load()`. It gets the route's `params` and the `request`, and what it returns becomes the page's inputs, next to the params.

```tscl
// src/pages/users/[id].load.ts
import { findUser } from '../../data/users.ts'
import type { LoadContext } from './$types'

export async function load({ params }: LoadContext) {
  return { user: await findUser(params.id) } // params.id: a string, the route's own param
}

{{-- src/pages/users/[id].tscl --}}
<script lang="ts">
  import type { User } from '../../data/users.ts'
  const { user } = defProps<{ user: User }>()
</script>

<h1>{{ user.name }}</h1>
```

- **Server only.** `load()` runs at build time for static pages (once per page), never in the browser, so it can read files, query a database or use secrets. Only what the page renders reaches the browser, and that includes props passed to an island: they are written into the page and public, so never pass secrets to islands.
- **Typed.** `LoadContext` from `./$types` {since=0.41.0} types `params` with the route's own (see [Typed params](/guide/api-routes#typed-params-types)), and `clarusjs check` checks what `load()` returns against a `.tscl` page's inputs (Markdown pages aren't checked yet, [#142](https://github.com/forinda/clarusjs/issues/142)).
- **Failures are safe.** If `load()` throws, the build fails naming the loader; a page rendered on request answers 500 with no internal details, and the error goes to the server log.

`clarusjs explain` shows which pages ran a loader.

::: tip
This site's [release notes](/releases) are a dynamic route: `src/pages/releases/[version].tscl`, with one page per version in the package changelog, each loaded by `load()`.
:::

## Redirects

A page that moved gets a redirect in `vite.config.ts`. The old path keeps working, and old links pass the build's link check:

```ts
clarusjs({ redirects: { '/docs': '/guide/getting-started' } })
```

The build writes a small page at each old path that sends visitors on, and a `_redirects` file, which Netlify and Cloudflare Pages answer with a real `301`. The dev server answers `301` too.

A server page's `load()` can redirect on each request instead, for example to a login page:

```ts
// src/pages/account.load.ts
import { redirect } from 'clarusjs/server'
import type { LoadContext } from './$types'
import { userFrom } from '../lib/session.ts' // yours: the signed-in user, from the request's cookie

export async function load({ request }: LoadContext) {
  const user = await userFrom(request)
  if (!user) return redirect('/login')  // 302; or 301, 303, 307, 308
  return { user }
}
```

`load()` can return any `Response` this way, or throw it (`throw redirect('/login')`, as other frameworks write it): a thrown `Response` is the answer too, from a `load()`, a guard or an endpoint {since=0.43.1}. Fragment navigation and the client router follow it: the page loads normally, and the address bar shows where it landed.

## Error pages

`src/pages/404.tscl` is shown for any unknown address, with status 404. `src/pages/500.tscl` is shown, with status 500, when a page rendered on request fails: its `load()` throws or it can't render. It gets a `status` input; the error itself only goes to the server log, so nothing internal reaches visitors. On the server, either one renders as part of the visitor's request: [`handle()`](/reference/server#handle) has already run, and the page's `load()` sees the same `locals` and cookies (a signed-in visitor's 404 page can show their name). Both are also written as `404.html` and `500.html` for hosts that serve them, with links resolved from the site root.

In development a failing page shows the error itself instead, with its stack and source location, from the dev server.

Without `src/pages/404.tscl`, the build writes no `404.html`, and an unknown address gets the host's own page: Netlify's "Page not found", GitHub Pages' or a bare `404` from nginx. Add one even to a fully static site; since 0.31.0 the build warns when there is none. A `404.tscl` rendered on the server counts {since=0.44.4}: the server answers unknown addresses with it, and so does an adapter's function. One that is a client route doesn't, and the build says so: the router can't load a page for an address nothing serves. [Unknown addresses on a host](/guide/deploy#unknown-addresses) covers the rest.
