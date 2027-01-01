// The site's WebSocket, for Node: one `ws` server taking the upgrades for /ws on an http server, used by the
// Express host (hosts/express.ts) and, in dev and preview, by the Vite plugin below. The handler is
// fetch(Request) → Response and can't take an upgrade, so the host does, beside it.
import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import type { Plugin } from 'vite'
import { WebSocketServer } from 'ws'
import { PATH, sameOrigin } from './origin.ts'

// a reset while it's answered mustn't throw out of the process
const refuse = (socket: Duplex, status: string) => { socket.on('error', () => socket.destroy()).end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`) }

// The path an upgrade asks for, without parsing it as a URL (`//` isn't one: new URL() would throw here, where
// nothing catches it)
const pathOf = (url = '/') => url.split('?', 1)[0]

/**
 * Takes `server`'s upgrades for `path` (/ws; under a base, the base's: what the page's withBase('/ws') opens): each
 * socket echoes what it gets. With `others: 'leave'` an upgrade on another path is left to another listener (Vite's
 * HMR); by default it's refused. With `authorize` (#2162), the site's own endpoint at the path is asked first, with
 * the upgrade request: a socket is taken only when it answers 2xx, and greets the visitor it names; any other answer
 * refuses it with that status.
 */
export function attachSockets(server: Server, { others = 'refuse', path = PATH, authorize }: { others?: 'refuse' | 'leave'; path?: string; authorize?: (request: IncomingMessage) => Promise<Response> } = {}) {
  // maxPayload: a message past 64 KiB closes its socket. What a client sends can't take the server down: a socket
  // with no 'error' listener would throw its protocol errors (a malformed frame) out of the process (#2118 review)
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  sockets.on('connection', (ws, _request, visitor?: string) => {
    ws.on('error', () => ws.terminate())
    ws.on('message', (data) => ws.send(`echo: ${data}`))
    if (visitor) ws.send(`welcome, ${visitor}`)
  })
  const upgrade = async (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (pathOf(request.url) !== path) return void (others === 'refuse' && refuse(socket, '404 Not Found'))
    socket.on('error', () => socket.destroy()) // the raw socket, until ws takes it: a reset mustn't throw either
    if (!sameOrigin(request.headers.origin, request.headers.host)) return refuse(socket, '403 Forbidden')
    let visitor: string | undefined
    if (authorize) {
      // An upgrade is a GET; anything else isn't asked about (toRequest() refuses a TRACE, for one)
      if (request.method !== 'GET') return refuse(socket, '405 Method Not Allowed')
      // What the site says, or a 500 when asking it fails, thrown at once included (toRequest() throws for a request
      // fetch can't carry, a bad Host): this listener is async, and a rejection here would end the process
      const answer = await Promise.resolve().then(() => authorize(request)).catch(() => new Response(null, { status: 500 }))
      if (!answer.ok) return refuse(socket, `${answer.status} ${answer.statusText || 'Refused'}`)
      visitor = ((await answer.json().catch(() => ({}))) as { visitor?: string }).visitor
    }
    sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit('connection', ws, request, visitor))
  }
  server.on('upgrade', upgrade)
  return () => {
    server.off('upgrade', upgrade)
    for (const ws of sockets.clients) ws.terminate()
    sockets.close()
  }
}

// The socket's path under Vite's base ('/docs/' → /docs/ws)
const under = (base: string) => base.replace(/\/$/, '') + PATH

/**
 * The same socket under `vite dev` and `vite preview`. Dev leaves other upgrades to Vite's HMR socket; preview has no
 * other listener unless it proxies, so it refuses them (#2119 review: left unanswered, they'd stay open).
 */
export const sockets = (): Plugin => ({
  name: 'site-sockets',
  configureServer(server) { if (server.httpServer) attachSockets(server.httpServer as Server, { others: 'leave', path: under(server.config.base) }) },
  configurePreviewServer(server) {
    attachSockets(server.httpServer as Server, { others: server.config.preview.proxy ? 'leave' : 'refuse', path: under(server.config.base) })
  },
})
