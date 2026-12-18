// Hono (on Node): the built handler's fetch() for the site's server paths, Hono's serveStatic for its files.
import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { resolve } from 'node:path'
import { builtSite } from './site.ts'
import { listening } from './listen.ts'

export async function start(root: string) {
  const site = await builtSite(root)
  const app = new Hono()
  app.get('/healthz', (c) => c.text('ok from the host'))
  app.all('*', (c, next) => (site.isServerPath(c.req.path) ? site.fetch(c.req.raw, { c }) : next()))
  // a file with % in its name (100%.txt as /100%25.txt) is refused unless allowed; only %25 is let through
  app.use('*', serveStatic({ root: resolve(root, 'dist/client'), allowPercentInPath: true }))
  return listening(serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }) as never)
}
