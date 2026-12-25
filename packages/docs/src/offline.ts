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
