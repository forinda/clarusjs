// h3 2 (Nitro's server): the built handler's fetch() for the site's server paths, h3's serveStatic for its files.
import { H3, serve, serveStatic } from 'h3'
import { readFile, stat } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { builtSite } from './site.ts'

export async function start(root: string) {
  const site = await builtSite(root)
  const client = resolve(root, 'dist/client')
  // A path under dist/client only: ../ can't leave it. h3 passes the id decoded already: not decoded again (a
  // file named 100%.txt would throw)
  const file = (id: string) => { const p = resolve(client, `.${id.replace(/\/$/, '/index.html')}`); return p.startsWith(client + sep) ? p : '' }
  const app = new H3()
  app.get('/healthz', () => 'ok from the host')
  app.use((event) => (site.isServerPath(event.url.pathname) ? site.fetch(event.req, { event }) : undefined))
  app.use((event) => serveStatic(event, {
    fallthrough: true, // a missing file goes on to the routes
    getContents: (id) => readFile(file(id)),
    getMeta: async (id) => { const s = await stat(file(id)).catch(() => undefined); return s?.isFile() ? { size: s.size, mtime: s.mtime } : undefined },
  }))
  const server = serve(app, { port: 0, hostname: '127.0.0.1', silent: true })
  await server.ready()
  return { url: server.url!.replace(/\/$/, ''), close: () => server.close() }
}
