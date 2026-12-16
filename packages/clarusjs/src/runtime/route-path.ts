// A route's path with its params put in, for href() (clarusjs/navigation) and api() (clarusjs/fetch): its own module so
// api() doesn't bring the router along.

/** `route` (`/users/[id]`, `/docs/[...slug]`, `/blog/[[...path]]`) with `values` put in, each segment encoded. @internal */
export function fillRoute(route: string, values: Record<string, unknown>): string {
  // A catch-all's value is a path: each of its segments encoded; an empty [[...rest]] is its folder (#1347). An empty,
  // '.' or '..' segment (a [param]'s value is one segment) is refused, as the build refuses it in entries(): the URL
  // stays inside its route.
  return route.replace(/\/\[(\[?)(\.{3})?([^\]]+)\]\]?/g, (_, optional: string, rest: string, key: string) => {
    const value = String(values[key] ?? '')
    if (optional && !value) return ''
    const parts = rest ? value.split('/') : [value]
    if (parts.some((p) => p == '' || p == '.' || p == '..')) throw new Error(`route '${route}': "${value}" for ${key}: segments are non-empty and not "." or ".."`)
    return `/${parts.map(encodeURIComponent).join('/')}`
  }) || '/'
}

/**
 * The path a site's own URLs start with, from Vite's base: `/docs/` gives `/docs`; `/` and a full-URL (CDN) base give
 * '' (a CDN serves the assets; pages, and so links and navigations, stay on the site). @internal
 */
export function sitePrefix(base: string): string {
  return /^https?:\/\//i.test(base) ? '' : base.replace(/\/$/, '')
}
