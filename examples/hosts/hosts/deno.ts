// Deno: Deno.serve with the built handler's fetch() for the site's server paths, Deno.readFile for its files.
// Run: deno run --allow-net --allow-read --allow-env hosts/deno.ts site  (prints the address)
import { resolve, sep } from 'node:path'
import process from 'node:process'
import { builtSite } from './site.ts'

const root = process.argv[2] ?? 'site'
const site = await builtSite(root)
const client = resolve(root, 'dist/client')

Deno.serve({ port: 0, hostname: '127.0.0.1', onListen: ({ port }) => console.log(`http://127.0.0.1:${port}`) }, async (request, info) => {
  const { pathname } = new URL(request.url)
  if (pathname === '/healthz') return new Response('ok from the host')
  if (site.isServerPath(pathname)) return site.fetch(request, { info })
  const path = resolve(client, `.${decodeURIComponent(pathname).replace(/\/$/, '/index.html')}`)
  if (!path.startsWith(client + sep)) return new Response('Not Found', { status: 404 })
  return Deno.readFile(path).then((bytes) => new Response(bytes), () => new Response('Not Found', { status: 404 }))
})
