// Koa 3: Koa's next() is a promise, the middleware's a callback; once the site answers, Koa leaves the response alone.
import Koa from 'koa'
import { createMiddleware } from 'clarusjs/node'
import { listening } from './listen.ts'

export async function start(root: string) {
  const site = await createMiddleware(root)
  const app = new Koa()
  app.use(async (ctx, next) => {
    let passed = false
    await site(ctx.req, ctx.res, (err) => { if (err) throw err; passed = true })
    if (passed) return next()
    ctx.respond = false
  })
  app.use((ctx) => { if (ctx.path === '/healthz') ctx.body = 'ok from the host' })
  return listening(app.listen(0, '127.0.0.1'))
}
