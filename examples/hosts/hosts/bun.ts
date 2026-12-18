// Bun: Bun.serve with the built handler's fetch() for the site's server paths, Bun.file for its files.
// Run: bun hosts/bun.ts site  (prints the address)
import { resolve, sep } from 'node:path'
import { builtSite } from './site.ts'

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
    const path = resolve(client, `.${decodeURIComponent(pathname).replace(/\/$/, '/index.html')}`)
    const file = path.startsWith(client + sep) ? Bun.file(path) : undefined
    return file && (await file.exists()) ? new Response(file) : new Response('Not Found', { status: 404 })
  },
})
console.log(server.url.href.replace(/\/$/, ''))
