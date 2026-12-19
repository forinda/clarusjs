// Bun: Bun.serve with the built handler's fetch() for the site's server paths, Bun.file for its files.
// Run: bun hosts/bun.ts site  (prints the address)
import { resolve } from 'node:path'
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
    if (site.isServerPath(pathname)) return site.fetch(request, { server })
    for (const path of filesFor(client, pathname)) {
      const file = Bun.file(path) // its type from its extension
      if ((await file.exists()) && !(await file.stat()).isDirectory()) return new Response(file)
    }
    return new Response('Not Found', { status: 404 })
  },
})
console.log(server.url.href.replace(/\/$/, ''))
