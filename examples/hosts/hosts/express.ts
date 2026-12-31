// Express 5: the middleware first, then the host's own routes, which get what the site doesn't own. The site's
// WebSocket on the same http server: Express doesn't see upgrades (#2118).
import express from 'express'
import { createMiddleware } from 'clarusjs/node'
import { attachSockets } from '../site/sockets.ts'
import { listening } from './listen.ts'

export async function start(root: string) {
  const app = express()
  app.use(await createMiddleware(root))
  app.get('/healthz', (_req, res) => { res.send('ok from the host') })
  const server = app.listen(0, '127.0.0.1')
  const stop = attachSockets(server)
  const running = await listening(server)
  return { ...running, close: () => (stop(), running.close()) }
}
