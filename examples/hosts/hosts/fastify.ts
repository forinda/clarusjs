// Fastify 5, through @fastify/middie (Express-style middleware, run before Fastify's routing and body parsing).
import Fastify from 'fastify'
import middie from '@fastify/middie'
import { createMiddleware } from 'clarusjs/node'

export async function start(root: string) {
  const app = Fastify()
  await app.register(middie)
  app.use(await createMiddleware(root))
  app.get('/healthz', async () => 'ok from the host')
  const url = await app.listen({ port: 0, host: '127.0.0.1' })
  return { url, close: () => app.close() }
}
