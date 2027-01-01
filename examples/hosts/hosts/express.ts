// Express 5: the middleware first, then the host's own routes, which get what the site doesn't own. The site's
// WebSocket on the same http server: Express doesn't see upgrades (#2118).
import express from 'express'
import { createMiddleware, toRequest } from 'clarusjs/node'
import { attachSockets } from '../site/sockets.ts'
import { listening } from './listen.ts'
import { builtSite } from './site.ts'

export async function start(root: string) {
  const app = express()
  app.use(await createMiddleware(root))
  app.get('/healthz', (_req, res) => { res.send('ok from the host') })
  const server = app.listen(0, '127.0.0.1')
  const stop = attachSockets(server)
  const running = await listening(server)
  return { ...running, close: () => (stop(), running.close()) }
}

/**
 * #2162: the same, with a socket on /chat that the site's own endpoint (src/pages/chat.ts) lets in: asked with the
 * upgrade request, it runs the guards, reads the visitor's cookie and refuses one from another site.
 */
export async function startGated(root: string) {
  const app = express()
  app.use(await createMiddleware(root))
  const site = await builtSite(root)
  const server = app.listen(0, '127.0.0.1')
  const stop = attachSockets(server, { path: '/chat', authorize: (req) => site.fetch(toRequest(req, { origin: process.env.ORIGIN }), { req }) }) // ORIGIN: the public address, behind a TLS proxy
  const running = await listening(server)
  return { ...running, close: () => (stop(), running.close()) }
}
