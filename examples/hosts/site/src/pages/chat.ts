// The gated socket's door (#2162): the host's upgrade listener asks this endpoint before it takes the socket
// (site/sockets.ts, `authorize`), so the site decides who may connect: its guards, its cookies, and the cross-site
// check (an upgrade is checked as a write is). It answers who the visitor is; the listener greets them.
import { defineHandler, error } from 'clarusjs/server'

export const GET = defineHandler(({ request, cookies }) => {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return error(426)
  const visitor = cookies.get('visitor')
  return visitor ? { visitor } : error(401)
})
