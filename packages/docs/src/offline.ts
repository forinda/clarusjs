// The Offline guide's recipe (#921, #923), used by this site for /demos/offline/. A clarusjs plugin that writes a
// service worker in the build's pages step: after prerender, so it knows every page, and before an adapter copies
// dist/client, so the deployed copy is the same.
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
