// h3 2 (Nitro's server): the built handler's fetch() for the site's server paths, h3's serveStatic for its files.
import { H3, serve, serveStatic } from 'h3'
import { readFile, stat } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { builtSite } from './site.ts'

export async function start(root: string) {
  const site = await builtSite(root)
  const client = resolve(root, 'dist/client')
  const app = new H3()
  app.get('/healthz', () => 'ok from the host')
  app.use((event) => (site.isServerPath(event.url.pathname) ? site.fetch(event.req, { event }) : undefined))
  app.use((event) => {
    // h3's ids are its path decoded with decodeURI (reserved escapes such as %23 kept: hash#.txt is asked for as
    // /hash%23.txt), then a suffix (/index.html…). Its own decoding is swapped for the path decoded once, so
    // 100%25.txt and hash%23.txt are both their files; never decoded twice. A path under dist/client only.
    const at = event.url.pathname.replace(/\/$/, '')
    let h3 = at, path = ''
    try { h3 = decodeURI(at) } catch {}
    // an escaped separator (%2F, %5C) isn't one: no file
    try { path = /%(2f|5c)/i.test(at) ? '' : decodeURIComponent(at) } catch {}
    const file = (id: string) => { const p = resolve(client, `.${id.startsWith(h3) ? path + id.slice(h3.length) : id}`); return path && p.startsWith(client + sep) ? p : '' }
    return serveStatic(event, {
      fallthrough: true, // a missing file goes on to the routes
      getContents: (id) => readFile(file(id)),
      getMeta: async (id) => { const s = await stat(file(id)).catch(() => undefined); return s?.isFile() ? { size: s.size, mtime: s.mtime } : undefined },
    })
  })
  const server = serve(app, { port: 0, hostname: '127.0.0.1', silent: true })
  await server.ready()
  return { url: server.url!.replace(/\/$/, ''), close: () => server.close() }
}
