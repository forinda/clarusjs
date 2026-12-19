// Hono (on Node): the built handler's fetch() for the site's server paths, Hono's serveStatic for its files.
import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { resolve } from 'node:path'
import { stat } from 'node:fs/promises'
import { builtSite, filesFor } from './site.ts'
import { listening } from './listen.ts'

export async function start(root: string) {
  const site = await builtSite(root)
  const app = new Hono()
  app.get('/healthz', (c) => c.text('ok from the host'))
  app.all('*', (c, next) => (site.isServerPath(c.req.path) ? site.fetch(c.req.raw, { c }) : next()))
  // Hono's own decoding keeps reserved escapes (hash#.txt, asked for as /hash%23.txt, would be missing): the file is
  // found as Bun's and Deno's are (filesFor: decoded once, inside dist/client), and handed over by its path
  const client = resolve(root, 'dist/client')
  app.use('*', async (c, next) => {
    const file = (await Promise.all(filesFor(client, new URL(c.req.url).pathname).map(async (f) => (await stat(f).catch(() => undefined))?.isFile() && f))).find(Boolean)
    return file ? serveStatic({ path: file })(c, next) : next()
  })
  return listening(serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }) as never)
}
