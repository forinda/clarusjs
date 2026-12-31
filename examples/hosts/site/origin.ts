// The site's WebSocket path and its origin check, with no dependencies: Node (sockets.ts), Bun and Deno share them.

export const PATH = '/ws'

/**
 * A browser sends the page's origin with an upgrade, and no CORS check applies to sockets: a page on another site
 * could open one with the user's cookies. Only the site's own origin (or none, a client that isn't a browser) may.
 */
export const sameOrigin = (origin: string | null | undefined, host: string | null | undefined) => {
  if (!origin) return true
  try { return new URL(origin).host === host } catch { return false }
}
