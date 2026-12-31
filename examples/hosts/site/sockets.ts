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
 * Takes `server`'s upgrades for /ws: each socket echoes what it gets. With `others: 'leave'` an upgrade on another
 * path is left to another listener (Vite's HMR); by default it's refused.
 */
export function attachSockets(server: Server, { others = 'refuse' }: { others?: 'refuse' | 'leave' } = {}) {
  // maxPayload: a message past 64 KiB closes its socket. What a client sends can't take the server down: a socket
  // with no 'error' listener would throw its protocol errors (a malformed frame) out of the process (#2118 review)
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  sockets.on('connection', (ws) => {
    ws.on('error', () => ws.terminate())
    ws.on('message', (data) => ws.send(`echo: ${data}`))
  })
  const upgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (pathOf(request.url) !== PATH) return void (others === 'refuse' && refuse(socket, '404 Not Found'))
    socket.on('error', () => socket.destroy()) // the raw socket, until ws takes it: a reset mustn't throw either
    if (!sameOrigin(request.headers.origin, request.headers.host)) return refuse(socket, '403 Forbidden')
    sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit('connection', ws, request))
  }
  server.on('upgrade', upgrade)
  return () => {
    server.off('upgrade', upgrade)
    for (const ws of sockets.clients) ws.terminate()
    sockets.close()
  }
}

/** The same socket under `vite dev` and `vite preview`, beside Vite's own HMR socket. */
export const sockets = (): Plugin => ({
  name: 'site-sockets',
  configureServer(server) { if (server.httpServer) attachSockets(server.httpServer as Server, { others: 'leave' }) },
  configurePreviewServer(server) { attachSockets(server.httpServer as Server, { others: 'leave' }) },
})
