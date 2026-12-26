// handle(): runs once per request on the server, before any page or endpoint (see the Auth and cookies guide). It
// turns the demo's session cookie into locals.user, so loaders and endpoints never read cookies themselves. The cookie
// is signed (COOKIE_SECRET, set on the host): one a visitor edits reads as signed out.
import type { Handle } from 'clarusjs/server'

declare module 'clarusjs/server' {
  interface Locals {
    /** The demo's signed-in visitor (a name in a cookie: a demo, not real authentication). */
    user?: { name: string }
  }
}

export const handle: Handle = async ({ cookies, locals, resolve }) => {
  const name = cookies.get('demo-user', { signed: true })
  if (name) locals.user = { name }
  // What a server route answers depends on that cookie: say so, for caches in between.
  const response = await resolve()
  response.headers.append('vary', 'Cookie')
  return response
}
