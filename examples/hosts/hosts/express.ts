// Express 5: the middleware first, then the host's own routes, which get what the site doesn't own.
import express from 'express'
import { createMiddleware } from 'clarusjs/node'
import { listening } from './listen.ts'

export async function start(root: string) {
  const app = express()
  app.use(await createMiddleware(root))
  app.get('/healthz', (_req, res) => { res.send('ok from the host') })
  return listening(app.listen(0, '127.0.0.1'))
}
