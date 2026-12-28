// The theme's localStorage keys, one set per site (#914): two docs sites on one origin (user.github.io/a and /b) keep
// their own tab picks and learning progress. A site at the root keeps the key it always had; under a base the key
// carries the base, and a value saved before under the shared key is read until the site saves its own.

// Written out as import.meta.env.BASE_URL, which Vite replaces (its dev module runner refuses a cast), as search.js does
// @ts-ignore import.meta.env is Vite's
const base = (): string => import.meta.env?.BASE_URL ?? '/'

/** The site's home page: `/`, or the base (with or without its slash), as the browser router passes it under one (#1844). */
export const isHome = (url: string): boolean => url === '/' || url.replace(/\/?$/, '/') === base()

/** This site's name for a key: the key itself at the root, `key:/base/` under a base. */
export const siteKey = (key: string): string => (base() === '/' ? key : `${key}:${base()}`)

/** The value under this site's key, else under the shared one it had before. Throws as `getItem` does (storage blocked). */
export function readKey(storage: Pick<Storage, 'getItem'>, key: string): string | null {
  const own = siteKey(key)
  return storage.getItem(own) ?? (own === key ? null : storage.getItem(key))
}

/**
 * A page's address on the site, for structured data: `siteUrl`, the base, then the path (a path already under the base
 * keeps it once). The home page at the root is `siteUrl` itself, as the TechArticle always wrote it.
 */
export function siteAddress(siteUrl: string, path: string): string {
  // An http(s) base moves the assets only: pages stay at the site's root (as the server's canonical URLs do)
  const b = /^https?:/i.test(base()) ? '' : base().replace(/\/$/, '')
  const within = b && (path === b || path.startsWith(`${b}/`)) ? path : `${b}${path}`
  return `${siteUrl.replace(/\/$/, '')}${within === '/' ? '' : within}`
}
