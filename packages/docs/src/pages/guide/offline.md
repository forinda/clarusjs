---
title: "Offline and installable"
group: "Build & deploy"
order: 6
description: "A service worker written in the build, after prerender: pages and fragments open offline, personal pages are never kept, a manifest makes it installable."
---

# Offline and installable

<p class="td-lead">A <strong>service worker</strong> keeps copies of your pages in the browser, so they open without a network. Written by a small plugin in the build's <code>pages</code> step, it knows every page clarusjs prerendered and their fragments, and it's in <code>dist/client</code> before an adapter copies it to the host.</p>

Try it: the [offline demo](/demos/offline/one) has two pages saved this way. Open it, turn the network off in your browser's developer tools, then follow its link and reload.

## The plugin

Save it as `src/offline.ts`. It's the one this site uses for the demo:

```ts
// src/offline.ts
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { definePlugin } from 'clarusjs/plugin'

/** A service worker for the pages under `scope` (a folder of the site, `''` for all of it): they open offline. */
export function offline({ scope = '' }: { scope?: string } = {}) {
  return definePlugin({
    name: 'offline',
    clarusjs: {
      setup(ctx) {
        ctx.hook('pages', (build) => {
          const at = build.base + scope // '/demos/offline/', or under a base: '/docs/demos/offline/'
          const dir = join(build.client, scope)
          const files = (readdirSync(dir, { recursive: true }) as string[]).map((f) => f.replaceAll('\\', '/'))
          // Each page as its links name it (/demos/offline/two), and its fragment (…/two/index.frag.html)
          const pages = files.filter((f) => f.endsWith('index.html')).map((f) => (at + f).replace(/\/?index\.html$/, '') || '/')
          const fragments = files.filter((f) => f.endsWith('index.frag.html')).map((f) => at + f)
          // The scripts, styles and islands those pages name. Others are cached the first time they load.
          const assets = new Set<string>()
          const hash = createHash('sha256')
          for (const f of files.filter((f) => f.endsWith('.html'))) {
            const html = readFileSync(join(dir, f), 'utf8')
            hash.update(html)
            for (const [, url] of html.matchAll(/(?:src|href)="([^"?#]+\.(?:js|css|woff2))"/g)) if (url.startsWith(build.base)) assets.add(url)
          }
          const precache = [...pages, ...fragments, ...assets]
          build.writeFile(`${scope}sw.js`, worker(cacheName(at, hash.digest('hex').slice(0, 12)), precache, at, `${build.base}assets/`))
        })
      },
    },
  })
}

// Named by where it is (two sites on one origin keep their own) and what it holds (a new build, a new copy). The folder
// is encoded, so no ':' in it can make one worker's name the start of another's.
export const cacheName = (folder: string, build: string) => `offline:${encodeURIComponent(folder)}:${build}`

// Pages and fragments under the scope come from the network when it answers, else from the cache; requests for other
// pages pass by. Hashed assets never change: cache first. Kept only: a 200 that isn't an event stream, marked neither
// private nor no-store (a signed-in page would outlive a sign-out); a write that fails never fails the answer. A new
// worker waits for the open tabs to close; a fragment from another build is refused by the navigator, which then loads
// the page.
const worker = (cache: string, precache: string[], scope: string, assets: string) => `const CACHE = ${JSON.stringify(cache)}
const PRECACHE = ${JSON.stringify(precache)}
const SCOPE = ${JSON.stringify(scope)}
const ASSETS = ${JSON.stringify(assets)}
self.addEventListener('install', (e) => e.waitUntil(Promise.all(PRECACHE.map(async (path) => {
  const response = await fetch(path)
  if (!response.ok) throw new Error(path + ': ' + response.status)
  await keep(path, response)
}))))
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const mine = CACHE.slice(0, CACHE.lastIndexOf(':') + 1)
  for (const key of await caches.keys()) if (key.startsWith(mine) && key !== CACHE) await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  if (url.pathname.startsWith(ASSETS)) e.respondWith(fromCache(e))
  else if (url.pathname.startsWith(SCOPE)) e.respondWith(fromNetwork(e, url))
})
// ignoreVary: a host's Vary: Origin would miss a module script (sent with Origin) saved by install (sent without)
const saved = (request) => caches.match(request, { ignoreVary: true })
// The answer goes to the page at once; its copy is written meanwhile (waitUntil keeps the worker alive for it)
async function fromCache(e) {
  const hit = await saved(e.request)
  if (hit) return hit
  const response = await fetch(e.request)
  e.waitUntil(keep(e.request, response.clone()))
  return response
}
async function fromNetwork(e, url) {
  const request = e.request
  let response
  try {
    response = await fetch(request)
  } catch (err) {
    // offline: the cached copy, by the page's URL with or without its trailing slash
    const hit = (await saved(request)) ?? (await saved(url.pathname.replace(/\\/$/, '')))
    if (hit) return hit
    throw err
  }
  e.waitUntil(keep(request, response.clone()))
  return response
}
// Cache-Control directive names, compared without case (RFC 9111)
const directives = (response) => (response.headers.get('cache-control') ?? '').toLowerCase().split(',').map((d) => d.split('=')[0].trim())
async function keep(request, response) {
  const personal = directives(response).some((d) => d === 'private' || d === 'no-store')
  const stream = (response.headers.get('content-type') ?? '').startsWith('text/event-stream')
  if (response.status !== 200 || personal || stream) return
  try {
    await (await caches.open(CACHE)).put(request, response)
  } catch {
    // full storage or a response the cache refuses: answered all the same, only not kept
  }
}
`
```

Add it to `plugins` with the folder its pages are in (`''` for the whole site):

```ts
// vite.config.ts
import { offline } from './src/offline.ts'

export default defineConfig({ plugins: [clarusjs(), offline({ scope: '' })] })
```

It writes `sw.js` in that folder with:

- **Every page and its fragment** (`/pricing` and `/pricing/index.frag.html`), so a link followed offline swaps in the saved page, as it does online.
- **The scripts, styles and islands those pages name.** Anything else (a font a stylesheet loads, a chunk an island imports later) is kept the first time it loads.
- **A cache name from its folder and the pages' content**, so a new build installs a new copy and drops its own old one, never another site's on the same origin.

Pages come from the network while it answers and from the saved copy when it doesn't; hashed assets never change, so they come from the copy first.

## Registering it

The worker controls the pages under the folder it's served from, loaded there. A page swapped in by a link from elsewhere on the site began outside it, so the worker takes it over from its next load (the demo reloads once). Register it from an island, once the page is in a browser:

```tscl
<script>
  import { browser } from 'clarusjs/runtime'
  import { withBase } from 'clarusjs/navigation'
  if (browser && 'serviceWorker' in navigator) navigator.serviceWorker.register(withBase('/sw.js'))
</script>
```

Put it in your layout to cover the whole site. `withBase()` keeps it right [under a path](/guide/deploy-under-a-path).

## What it never keeps

- **Server routes' pages.** clarusjs sends them with `Cache-Control: private, no-store` ([Rendering modes](/guide/rendering-modes)), and the worker keeps nothing marked `private` or `no-store`: a signed-in page never outlives a sign-out, and offline the visitor sees that the page needs the network. The demo has one: [your page](/demos/offline/me) reads a cookie, so the worker leaves it out.
- **Pages outside its folder.** A link from a saved page to one elsewhere on the site goes to the network as usual.
- **Event streams, and answers other than `200`.** An [event stream](/guide/streaming#server-sent-events) arrives as it's sent; a write the browser's storage refuses (full, for one) never fails the answer.
- **Requests to other sites, and anything but `GET`.** A form post offline fails as it would without a worker ([Form posts offline](#form-posts-offline) keeps them with Workbox).

## Updates

A new worker installs alongside the old one and takes over when the site's open tabs are closed, so a tab never mixes two builds. If a tab of the old build follows a link to a page that has changed, the [fragment navigator](/guide/fragment-navigation) sees the fragment is from another build and loads the whole page instead.

`sw.js` must not be cached for long, or updates wait for that cache. `clarusjs serve` sends it with `Cache-Control: no-cache`, and Netlify and Vercel revalidate such files on every load; on a host that caches `.js` files longer, add a [header rule](/guide/deploy#headers) for it.

## Installable

Browsers offer to install a site with a web app manifest and a service worker. Add the manifest to `public/` and link it from every page with the `head` option:

```ts
clarusjs({ head: { tags: [['link', { rel: 'manifest', href: '/manifest.webmanifest' }], ['meta', { name: 'theme-color', content: '#0b6e70' }]] } })
```

```json
{ "name": "My app", "short_name": "App", "start_url": "/", "display": "standalone", "icons": [{ "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }] }
```

## With vite-plugin-pwa or Workbox

They work too, with three changes from their quick starts. Their worker is written when Vite's client build ends, before clarusjs prerenders, so by default it saves no pages: generate it from a `pages` hook as above (Workbox's `generateSW` from `workbox-build`, with `globDirectory: build.client`), and include `**/index.frag.html` in its patterns. Workbox's `pageCache` recipe answers only full page loads (`mode: 'navigate'`). With fragments on, a link followed on the site is a `fetch()` of the next page's `index.frag.html`, and a client route fetches its `__data.json`, so the pages a visitor read are never kept, and offline even a page read a minute ago shows the offline page. Give them a route of their own, beside the recipe:

```js
import { registerRoute } from 'workbox-routing'
import { NetworkFirst } from 'workbox-strategies'

// fragments and client routes' data, kept as the pages are (notPersonal: below)
registerRoute(({ url }) => /\/(index\.frag\.html|__data\.json)$/.test(url.pathname),
  new NetworkFirst({ cacheName: 'pages', networkTimeoutSeconds: 3, plugins: [notPersonal] }))
```

The third: Workbox ignores `Cache-Control`, so a runtime route that caches page loads (`NetworkFirst`, the `pageCache` recipe) keeps server routes' signed-in pages too, and offline shows one to whoever opens the device after a sign-out. Give each route that caches pages, the page route and the fragment route alike, a plugin that keeps only plain `200` answers. With a `cacheWillUpdate` of its own, Workbox's check for `200` no longer runs, so this one checks the status too:

```js
const notPersonal = {
  cacheWillUpdate: async ({ response }) =>
    response.status === 200 && !/private|no-store/i.test(response.headers.get('cache-control') ?? '') ? response : null,
}
// new NetworkFirst({ cacheName: 'pages', plugins: [notPersonal] })
```

A worker that has already kept a personal page keeps it until its cache is cleared. At sign-out, delete the caches that route keeps (by its `cacheName`) before the full load (the [Auth guide](/guide/auth) signs out with one). A `Clear-Site-Data: "cache"` header isn't enough: it clears the browser's HTTP cache, and the specification doesn't say it clears a worker's caches.

### Form posts offline

Without a worker, a form post offline fails: a `fetch()` rejects, and a form posted without JavaScript loses what was typed. Workbox's Background Sync keeps the post and sends it again when the browser is back online. But the page still sees a failure, so it says the post failed and invites a second one, and the server then gets both. Answer the page instead, from the same route:

```js
import { registerRoute } from 'workbox-routing'
import { NetworkOnly } from 'workbox-strategies'
import { BackgroundSyncPlugin } from 'workbox-background-sync'

// When the network fails: the post is kept, and the page hears that it was
const queued = {
  handlerDidError: async ({ request }) => request.mode === 'navigate'
    ? new Response('<!doctype html><title>Saved</title><p>Saved. It will be sent when you are back online.', { status: 202, headers: { 'content-type': 'text/html' } })
    : Response.json({ queued: true }, { status: 202 }),
}
registerRoute(({ url }) => url.pathname.startsWith('/api/'),
  new NetworkOnly({ plugins: [new BackgroundSyncPlugin('posts', { maxRetentionTime: 24 * 60 }), queued] }), 'POST')
```

The route needs its `'POST'`: Workbox's routes match `GET` requests by default.

- **A `fetch()` post** resolves with the `202`. With [`request()`](/reference/fetch#request) from `clarusjs/fetch` it resolves to `{ queued: true }`, so a form's `submit` can say the post is saved, not failed: `const res = await request('/api/order', { method: 'POST', body: values }); if (res?.queued) …`.
- **A form posted without JavaScript** shows the page the worker answers with. The fragment navigator never takes a post, so the browser sends it and the worker sees it.
- **Each post is sent once more, later.** A visitor who posts again while offline queues a second copy, so give each submission a key the server can recognise. One way: a hidden field filled with `crypto.randomUUID()`, which the endpoint ignores when it has seen it already.
- **Answers to the replay reach no page.** Workbox sends the queued posts from the worker when the browser is back online: what the server answers, a validation error included, is not shown to the visitor. Keep this route to posts that can't fail once they arrive, or record the outcome where the visitor will see it next.
- Browsers without Background Sync (outside Chromium) send the queue again when the worker next starts, with a page of the site open.
