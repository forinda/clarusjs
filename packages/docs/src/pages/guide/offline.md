---
title: "Offline and installable"
group: "Build & deploy"
order: 6
description: "A service worker written in the build, after prerender: pages and their fragments open offline, personal pages are never kept, and a manifest makes the site installable."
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
          build.writeFile(`${scope}sw.js`, worker(`offline-${hash.digest('hex').slice(0, 12)}`, precache, `${build.base}assets/`))
        })
      },
    },
  })
}

// Pages and fragments come from the network when it answers, else from the cache. Hashed assets never change: cache
// first. Nothing marked private or no-store is kept (a signed-in page would outlive a sign-out). A new worker waits
// for the open tabs to close; a fragment from another build is refused by the navigator, which then loads the page.
const worker = (cache: string, precache: string[], assets: string) => `const CACHE = ${JSON.stringify(cache)}
const PRECACHE = ${JSON.stringify(precache)}
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE))))
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('offline-') && key !== CACHE) await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  e.respondWith(url.pathname.startsWith(${JSON.stringify(assets)}) ? fromCache(e.request) : fromNetwork(e.request, url))
})
// ignoreVary: a host's Vary: Origin would miss a module script (sent with Origin) saved by install (sent without)
const saved = (request) => caches.match(request, { ignoreVary: true })
async function fromCache(request) {
  return (await saved(request)) ?? keep(request, await fetch(request))
}
async function fromNetwork(request, url) {
  try {
    return await keep(request, await fetch(request))
  } catch (err) {
    // offline: the cached copy, by the page's URL with or without its trailing slash
    const hit = (await saved(request)) ?? (await saved(url.pathname.replace(/\\/$/, '')))
    if (hit) return hit
    throw err
  }
}
async function keep(request, response) {
  const personal = /private|no-store/.test(response.headers.get('cache-control') ?? '')
  if (response.ok && !personal) await (await caches.open(CACHE)).put(request, response.clone())
  return response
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
- **A cache name from the pages' content**, so a new build installs a new copy and drops the old one.

Pages come from the network while it answers and from the saved copy when it doesn't; hashed assets never change, so they come from the copy first.

## Registering it

The worker controls the pages under the folder it's served from. Register it from an island, once the page is in a browser:

```tscl
<script>
  import { browser } from 'clarusjs/runtime'
  import { withBase } from 'clarusjs/navigation'
  if (browser && 'serviceWorker' in navigator) navigator.serviceWorker.register(withBase('/sw.js'))
</script>
```

Put it in your layout to cover the whole site. `withBase()` keeps it right [under a path](/guide/deploy-under-a-path).

## What it never keeps

- **Server routes' pages.** clarusjs sends them with `Cache-Control: private, no-store` ([Rendering modes](/guide/rendering-modes)), and the worker keeps nothing marked `private` or `no-store`: a signed-in page never outlives a sign-out, and offline the visitor sees that the page needs the network.
- **Requests to other sites, and anything but `GET`.** A form post offline fails as it would without a worker.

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

They work too, with two changes from their quick starts. Their worker is written when Vite's client build ends, before clarusjs prerenders, so by default it saves no pages: generate it from a `pages` hook as above (Workbox's `generateSW` from `workbox-build`, with `globDirectory: build.client`), and include `**/index.frag.html` in its patterns. Workbox's `pageCache` recipe answers only full page loads (`mode: 'navigate'`): fragments need a route of their own, or a link followed offline fails.
