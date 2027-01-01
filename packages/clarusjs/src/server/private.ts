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
  const own = response.headers.get('cache-control')
  let cc = personal && own === null ? 'private, no-store' : undefined
  const ds = own?.split(',').map((d) => d.trim()).filter(Boolean) ?? []
  if (cookie && own !== null && !ds.some((d) => /^(private|no-store)$/i.test(d))) cc = ['private', ...ds.filter((d) => !/^(public|s-maxage\s*=.*)$/i.test(d))].join(', ')
  const edge = cookie ? [...response.headers.keys()].filter((h) => /^((\w+-)?cdn-cache-control|surrogate-control)$/.test(h)) : []
  if (cc === undefined && !edge.length) return response
  const headers = new Headers(response.headers) // a redirect's headers are immutable: copy them
  if (cc !== undefined) headers.set('cache-control', cc)
  for (const h of edge) headers.delete(h)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}
