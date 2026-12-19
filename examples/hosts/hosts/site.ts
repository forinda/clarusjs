// The built site's server handler (dist/server/index.mjs), for a host that takes fetch handlers.
import type { NodePlatform } from 'clarusjs/node'
import { resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export type Site = {
  fetch(request: Request, platform?: unknown): Promise<Response>
  isServerPath(pathname: string): boolean
}
export type { NodePlatform }

export const builtSite = async (root: string): Promise<Site> => (await import(pathToFileURL(resolve(root, 'dist/server/index.mjs')).href)).default

/**
 * For a host without a static helper (Bun, Deno): the files a path may be, in order (`/about` is about, then
 * about/index.html), each inside dist/client (`..` can't leave it). A malformed escape is no file, and neither is an
 * escaped separator (%2F, %5C): it isn't one.
 */
export function filesFor(client: string, pathname: string): string[] {
  let path: string
  if (/%(2f|5c)/i.test(pathname)) return []
  try { path = decodeURIComponent(pathname) } catch { return [] }
  return [path, `${path.replace(/\/?$/, '/')}index.html`].map((p) => resolve(client, `.${p}`)).filter((f) => f.startsWith(client + sep))
}

// ponytail: the types a built site has; a host's own static helper knows the rest
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', txt: 'text/plain; charset=utf-8', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', ico: 'image/x-icon' }
/** A file's Content-Type by its extension (module scripts are refused without one). */
export const typeOf = (file: string) => TYPES[file.slice(file.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream'
