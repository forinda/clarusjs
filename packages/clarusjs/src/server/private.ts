// What makes an answer private: shared by the handler and clarusjs serve (#1947, #2154).

/**
 * `response` with Cache-Control: private, no-store when `personal` and it sets no Cache-Control of its own. One that
 * sets a cookie is never cached for others (#1947): a shared cache would hand the cookie to other visitors, so its own
 * Cache-Control becomes `private` (`public` and `s-maxage` dropped, the rest kept) unless it says private or no-store,
 * and a CDN's own cache header (CDN-Cache-Control, Surrogate-Control, a vendor's …-CDN-Cache-Control), which overrides
 * Cache-Control there, is removed. `cookie`: whether a cookie goes out with it, set on the Node response by a middleware
 * in front included (clarusjs serve, #2154).
 * @internal
 */
export function privately(response: Response, personal: boolean, cookie = response.headers.has('set-cookie')): Response {
  if (isUpgrade(response)) return response // no cache keeps a socket, and a copy loses it (#2162)
  const cc = privateCache(response.headers.get('cache-control'), personal, cookie)
  const edge = cookie ? [...response.headers.keys()].filter((h) => EDGE.test(h)) : []
  if (cc === undefined && !edge.length) return response
  const headers = new Headers(response.headers) // a redirect's headers are immutable: copy them
  if (cc !== undefined) headers.set('cache-control', cc)
  for (const h of edge) headers.delete(h)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

/**
 * Whether `response` is a WebSocket upgrade (#2162): a 101 (Deno.upgradeWebSocket()), or a Response carrying its socket
 * (Cloudflare's WebSocketPair). It's never copied: a copy loses the socket, and Node can't make a 101.
 * @internal
 */
export const isUpgrade = (response: Response): boolean => response.status === 101 || (response as { webSocket?: unknown }).webSocket != null

/** A CDN's own cache header, which overrides Cache-Control there. @internal */
export const EDGE = /^((\w+-)?cdn-cache-control|surrogate-control)$/i

/** The Cache-Control privately() gives for `own` (undefined: leave it). @internal */
export function privateCache(own: string | null, personal: boolean, cookie: boolean): string | undefined {
  if (own === null) return personal ? 'private, no-store' : undefined
  const ds = own.split(',').map((d) => d.trim()).filter(Boolean)
  return cookie && !ds.some((d) => /^(private|no-store)$/i.test(d)) ? ['private', ...ds.filter((d) => !/^(public|s-maxage\s*=.*)$/i.test(d))].join(', ') : undefined
}
