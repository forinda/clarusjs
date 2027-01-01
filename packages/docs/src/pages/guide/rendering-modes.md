---
title: "Rendering modes"
group: "Introduction"
order: 6
description: "Choose per route whether a page is prerendered at build time or rendered on every request."
---

# Rendering modes

<p class="td-lead">Each route chooses when it renders. The default is at build time; routes that depend on the request render on the server instead.</p>

<div class="table-wrap" tabindex="0">
<table>
    <thead><tr><th>Mode</th><th>Renders</th><th><code>load()</code> runs</th><th>Good for</th></tr></thead>
    <tbody>
      <tr><td><code>static</code></td><td>once, at build, to an HTML file</td><td>once per page, at build</td><td>docs, blogs, marketing pages</td></tr>
      <tr><td><code>server</code></td><td>on every request, by the server</td><td>on every request, with the request</td><td>accounts, search, anything per visitor</td></tr>
      <tr><td><code>client</code></td><td>in the browser, by the router</td><td>once per page, at build (served as <code>__data.json</code>)</td><td>app-like sections where moving between pages shouldn't reload; see <a href="/guide/client-routes">Client routes</a></td></tr>
    </tbody>
  </table>
</div>

## Choosing a mode

List the routes that aren't static in the plugin options. A folder pattern such as `/account/*` covers the folder and everything under it; the most specific pattern wins.

```ts
// vite.config.ts
clarusjs({
  routes: {
    '/account/*': 'server',
    '/account/help': 'static',
  },
})
```

## Server routes

A server route is never prerendered, so a dynamic one needs no `entries()`. Its `load()` gets the visitor's `request`, for cookies, headers or query parameters.

```ts
// src/pages/account/[id].load.ts
export async function load({ params, request }) {
  const session = await getSession(request.headers.get('cookie'))
  return { account: await findAccount(params.id, session) }
}
```

A server route's answers are the visitor's, so they carry `Cache-Control: private, no-store`: its page, its fragment, and a redirect from its `load()`, a [guard](/guide/auth#guarding-a-folder) or `handle()`. A shared cache (a CDN, a service worker) then never serves one visitor's page to another. To let a CDN keep a page that's the same for everybody, call [`cache()`](/reference/server#cache) in its `load()`: `cache('public, max-age=60')` {since=0.46.0}. It applies to visitors without credentials only, so a signed-in visitor's page stays private. An [endpoint](/reference/server#endpoints)'s Response gets the same default only when the request carried a `Cookie` or `Authorization` header and the Response sets no `Cache-Control`, so public data stays cacheable. Any response that sets a cookie is private too.

`vite build` writes static routes to `dist/client` and leaves server routes to the handler in `dist/server/index.mjs`, a `fetch(Request)` function. `vite preview` serves both, and `clarusjs explain` shows each route's mode.

## Deploying server routes

On Netlify, add `netlify()` from [`@clarusjs/deploy`](/guide/deploy#adapters) to `plugins`. The build then writes a Netlify Function that runs the same handler for the server routes only; static routes stay files and are served first.

```ts [vite.config.ts]
import netlify from '@clarusjs/deploy/netlify'

plugins: [clarusjs({ routes: { '/account/*': 'server' } }), netlify()]
```

Anywhere else, serve `dist/client` as static files and send the server routes to `dist/server/index.mjs`: its default export has `fetch(request)`, and `isServerPath(pathname)` says which requests are its own.

::: tip
This site's [server demo](/server-demo) is a server route on a Netlify Function; every other page is a static file.
:::
