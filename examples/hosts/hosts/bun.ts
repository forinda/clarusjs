// Bun: Bun.serve with the built handler's fetch() for the site's server paths, Bun.file for its files.
// Run: bun hosts/bun.ts site  (prints the address)
import { resolve } from 'node:path'
import { PATH, sameOrigin } from '../site/origin.ts'
import { builtSite, filesFor } from './site.ts'

const root = process.argv[2] ?? 'site'
const site = await builtSite(root)
const client = resolve(root, 'dist/client')

const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request, server) {
    const { pathname } = new URL(request.url)
    if (pathname === '/healthz') return new Response('ok from the host')
    // the site's WebSocket (#2118): Bun upgrades it, and the socket's events go to websocket below
    if (pathname === PATH) {
      if (!sameOrigin(request.headers.get('origin'), request.headers.get('host'))) return new Response(null, { status: 403 })
      return server.upgrade(request) ? undefined : new Response('Expected a WebSocket', { status: 426 })
    }
    if (site.isServerPath(pathname)) return site.fetch(request, { server })
    for (const path of filesFor(client, pathname)) {
      const file = Bun.file(path) // its type from its extension
      if ((await file.exists()) && !(await file.stat()).isDirectory()) return new Response(file)
    }
    return new Response('Not Found', { status: 404 })
  },
  websocket: {
    message(ws, message) { ws.send(`echo: ${message}`) },
  },
})
console.log(server.url.href.replace(/\/$/, ''))
