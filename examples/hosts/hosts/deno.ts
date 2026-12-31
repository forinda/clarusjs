// Deno: Deno.serve with the built handler's fetch() for the site's server paths, Deno.readFile for its files.
// Run: deno run --allow-net --allow-read --allow-env hosts/deno.ts site  (prints the address)
import { resolve } from 'node:path'
import process from 'node:process'
import { PATH, sameOrigin } from '../site/origin.ts'
import { builtSite, filesFor, typeOf } from './site.ts'

const root = process.argv[2] ?? 'site'
const site = await builtSite(root)
const client = resolve(root, 'dist/client')

Deno.serve({ port: 0, hostname: '127.0.0.1', onListen: ({ port }) => console.log(`http://127.0.0.1:${port}`) }, async (request, info) => {
  const { pathname } = new URL(request.url)
  if (pathname === '/healthz') return new Response('ok from the host')
  // the site's WebSocket (#2118): Deno upgrades the request and answers with the response it gives
  if (pathname === PATH) {
    if (!sameOrigin(request.headers.get('origin'), request.headers.get('host'))) return new Response(null, { status: 403 })
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 })
    const { socket, response } = Deno.upgradeWebSocket(request)
    socket.onmessage = (event) => socket.send(`echo: ${event.data}`)
    return response
  }
  if (site.isServerPath(pathname)) return site.fetch(request, { info })
  for (const path of filesFor(client, pathname)) {
    const bytes = await Deno.readFile(path).catch(() => undefined) // a folder, or nothing there
    if (bytes) return new Response(bytes, { headers: { 'content-type': typeOf(path) } })
  }
  return new Response('Not Found', { status: 404 })
})
